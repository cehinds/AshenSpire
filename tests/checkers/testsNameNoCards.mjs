// tests/checkers/testsNameNoCards.mjs — no test file names a real card by its id.
// Cards change in Score Studio; a test that names one breaks on the next save. Old files are
// listed in the allowlist, which may only shrink: a stale id fails, and its size must equal the
// suite's ceiling.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { SingleData } from './load.mjs';

const ALLOWLIST_CONFIG = 'allowlist';
const TEXT_ENCODING = 'utf8';
const GIT_LIST_BUFFER = 64 * 1024 * 1024;
const NAME_SEPARATOR = ' › ';
const ID_JOINER = ', ';
const QUOTED_WORD = /(['"`])([\w.:-]+)\1/g;
const QUOTED_ID_GROUP = 2;
const OBJECT_KEY = /([A-Za-z_$][\w$]*)\s*:(?!:)/g;
const KEY_ID_GROUP = 1;
const NAME_PATTERNS = [
    {
        pattern: QUOTED_WORD,
        group: QUOTED_ID_GROUP,
    },
    {
        pattern: OBJECT_KEY,
        group: KEY_ID_GROUP,
    },
];
const SIZE_NAME = 'allowlist size';

// A card file is a list, an object with `cards`, or an object of lists keyed by owner.
function cardRows(data)
{
    if (Array.isArray(data))
    {
        return data;
    }
    if (Array.isArray(data?.cards))
    {
        return data.cards;
    }
    return Object.values(data ?? {})
        .filter(Array.isArray)
        .flat();
}

// A pack row may wrap its card in `definition`.
function cardsOf(entry)
{
    return cardRows(entry.data).map(row => row.definition ?? row);
}

// Every card id the named card configs hold.
function cardIds(configs, cardConfigs)
{
    const ids = new Set();
    for (const name of cardConfigs)
    {
        const entries = configs[name] ?? [];
        entries.flatMap(cardsOf).forEach(card => ids.add(card.id));
    }
    return ids;
}

function trackedFiles(root, folders)
{
    return execFileSync(
        'git',
        [
            'ls-files',
            '-z',
            '--',
            ...folders,
        ],
        {
            cwd: root,
            encoding: TEXT_ENCODING,
            maxBuffer: GIT_LIST_BUFFER,
        },
    )
        .split('\0')
        .filter(Boolean);
}

function scannedFiles(root, criteria)
{
    const files = criteria.trackedFiles ?? trackedFiles(root, criteria.scanFolders);
    const extensions = new Set(criteria.extensions);
    const skipped = new Set(criteria.skipFiles ?? []);
    return files.filter(file => extensions.has(extname(file)) && !skipped.has(file));
}

// The card ids a file's text holds as whole quoted strings or object keys, sorted.
function namedIds(text, ids)
{
    const named = new Set();
    for (const { pattern, group } of NAME_PATTERNS)
    {
        for (const match of text.matchAll(pattern))
        {
            const word = match[group];
            if (ids.has(word))
            {
                named.add(word);
            }
        }
    }
    return [...named].sort();
}

function result(
    name,
    ok,
    detail,
)
{
    return {
        name,
        ok,
        detail,
    };
}

function fileResult(file, named, allowed)
{
    const unlisted = named.filter(id => !allowed.has(id));
    return result(
        file,
        unlisted.length === 0,
        `${file} names real cards: ${unlisted.join(ID_JOINER)}; use a fixture card from test JSON`,
    );
}

function staleResult(
    allowlistPath,
    file,
    listed,
    named,
)
{
    const stillNamed = new Set(named ?? []);
    const stale = listed.filter(id => !stillNamed.has(id));
    return result(
        `${ALLOWLIST_CONFIG}${NAME_SEPARATOR}${file}`,
        stale.length === 0,
        `${file} no longer names ${stale.join(ID_JOINER)}; remove them from ${allowlistPath}`,
    );
}

// The allowlist size must equal the suite's ceiling: growth fails, and so does room left by a
// removal until the ceiling is lowered to match.
function sizeResult(allowlist, ceiling)
{
    const lists = Object.values(allowlist);
    const files = lists.length;
    const ids = lists.flat().length;
    return result(
        SIZE_NAME,
        files === ceiling.files && ids === ceiling.ids,
        `allowlist holds ${files} files and ${ids} ids; allowlistCeiling is ${ceiling.files} and `
            + `${ceiling.ids}. Lower the ceiling after a removal; never list a new real card`,
    );
}

export function Check({
    configs,
    criteria,
    root,
})
{
    const [allowlistEntry] = configs[ALLOWLIST_CONFIG] ?? [];
    const allowlist = SingleData(configs, ALLOWLIST_CONFIG).files;
    const ids = cardIds(configs, criteria.cardConfigs);
    const namedByFile = new Map();
    for (const file of scannedFiles(root, criteria))
    {
        const text = readFileSync(resolve(root, file), TEXT_ENCODING);
        const named = namedIds(text, ids);
        if (named.length)
        {
            namedByFile.set(file, named);
        }
    }
    const fileResults = [...namedByFile].map(([file, named]) =>
        fileResult(file, named, new Set(allowlist[file] ?? []))
    );
    const staleResults = Object.entries(allowlist).map(([file, listed]) =>
        staleResult(allowlistEntry.path, file, listed, namedByFile.get(file))
    );
    return [
        ...fileResults,
        ...staleResults,
        sizeResult(allowlist, criteria.allowlistCeiling),
    ];
}
