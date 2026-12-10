#!/usr/bin/env node
// tools/rules-purity.mjs - keeps rules code free of the wall clock, unseeded randoms and storage.
// Scopes, names and adapters: tools/rules-purity.json. Baseline: a shrink-only JSON.
//
//   node tools/rules-purity.mjs           list the files with hits
//   node tools/rules-purity.mjs --check   exit 1 when a file has more hits than it is allowed
//   node tools/rules-purity.mjs --write   lower the baseline to today's hits; a raise or a
//                                         new file is refused unless --allow-raise
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IsExcluded, RatchetMax } from './ratchet-max.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_FILE = 'tools/rules-purity.json';
const FLAGS = Object.freeze({
    check: '--check',
    write: '--write',
    allowRaise: '--allow-raise',
});
const NOTE_KEY = '$note';
const JSON_INDENT = 2;
const LINE_BREAK = '\n';
const SINGLE_HIT = 1;
const WORD_EDGE = '[A-Za-z0-9_$]';
const CODE_PARTS = /(["'])(?:\\.|(?!\1)[^\\\n])*\1|`(?:\\.|[^\\`])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const COMMENT_STARTS = [
    '/*',
    '//',
];

function readJson(relativePath, root)
{
    return JSON.parse(readFileSync(resolve(root, relativePath), 'utf8'));
}

function escapeRegex(text)
{
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function walk(folder, root)
{
    const absolute = resolve(root, folder);
    if (!existsSync(absolute))
    {
        return [];
    }
    return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) =>
    {
        const child = posix.join(folder, entry.name);
        return entry.isDirectory()
            ? walk(child, root)
            : [child];
    });
}

function scopeFiles(
    scope,
    config,
    root,
)
{
    return scope.roots
        .flatMap((folder) => walk(folder, root))
        .filter((path) => config.extensions.some((extension) => path.endsWith(extension)))
        .filter((path) => !config.skip.some((part) => `/${path}`.includes(part)))
        .filter((path) => !IsExcluded(path, config.adapters.paths));
}

function patternEntries(config)
{
    return Object.entries(config.patterns).filter(([key]) => key !== NOTE_KEY);
}

/**
 * The source with its comments removed; strings stay, so a name inside one still counts.
 * @param {string} text A file's source.
 * @returns {string} The code without comments.
 */
export function StripComments(text)
{
    return text.replace(CODE_PARTS, (part) =>
        COMMENT_STARTS.some((start) => part.startsWith(start))
            ? ''
            : part);
}

/**
 * One whole-name matcher per forbidden name, keyed as in the baseline.
 * @param {object} config The rules-purity config.
 * @returns {Array<[string, RegExp]>} The keys and their matchers.
 */
export function BuildMatchers(config)
{
    return patternEntries(config).map(([key, name]) => [
        key,
        new RegExp(`(?<!${WORD_EDGE})${escapeRegex(name)}(?!${WORD_EDGE})`, 'g'),
    ]);
}

/**
 * Hits per name in one file's source; names with no hit are left out.
 * @param {string} text A file's source.
 * @param {Array<[string, RegExp]>} matchers From BuildMatchers.
 * @returns {Record<string, number>} The hits per name key.
 */
export function CountHits(text, matchers)
{
    const code = StripComments(text);
    const counts = matchers.map(([key, pattern]) => [
        key,
        (code.match(pattern) ?? []).length,
    ]);
    return Object.fromEntries(counts.filter(([, count]) => count > 0));
}

/**
 * Hits for every file in every scope, keyed by repo-relative path; clean files are left out.
 * @param {object} config The rules-purity config.
 * @param {string} [root] The repo root.
 * @returns {Record<string, {scope: string, counts: Record<string, number>}>} The hits per file.
 */
export function MeasureHits(config, root = ROOT)
{
    const matchers = BuildMatchers(config);
    const measured = {};
    for (const scope of config.scopes)
    {
        for (
            const path of scopeFiles(
                scope,
                config,
                root,
            )
        )
        {
            const counts = CountHits(readFileSync(resolve(root, path), 'utf8'), matchers);
            if (Object.keys(counts).length)
            {
                measured[path] = {
                    scope: scope.id,
                    counts,
                };
            }
        }
    }
    return measured;
}

function describe(
    path,
    key,
    found,
    allowed,
)
{
    const noun = found === SINGLE_HIT
        ? 'hit'
        : 'hits';
    return `${path}: ${found} ${key} ${noun} (allowed ${allowed})`;
}

function zeroScopes(config)
{
    return new Set(
        config.scopes
            .filter((scope) => scope.start === config.starts.zero)
            .map((scope) => scope.id),
    );
}

function allowance(
    path,
    entry,
    baseline,
    zeros,
)
{
    return zeros.has(entry.scope)
        ? {}
        : baseline.files[path] ?? {};
}

function compareFile(
    path,
    found,
    allowed,
)
{
    return Object.keys(found)
        .filter((key) => found[key] > (allowed[key] ?? 0))
        .map((key) =>
            describe(
                path,
                key,
                found[key],
                allowed[key] ?? 0,
            )
        );
}

/**
 * Hits beyond each file's allowance; a zero scope allows none. A hit that went away never fails.
 * @param {object} measured From MeasureHits.
 * @param {object} baseline The recorded baseline.
 * @param {object} config The rules-purity config.
 * @returns {{grown: string[]}} One line per name that grew.
 */
export function CompareToBaseline(
    measured,
    baseline,
    config,
)
{
    const zeros = zeroScopes(config);
    const grown = Object.keys(measured).sort().flatMap((path) =>
        compareFile(
            path,
            measured[path].counts,
            allowance(
                path,
                measured[path],
                baseline,
                zeros,
            ),
        )
    );
    return { grown };
}

function ratchetFile(
    path,
    found,
    previous,
    allowRaise,
)
{
    const next = {};
    const refused = [];
    const keys = [...new Set([...Object.keys(found), ...Object.keys(previous)])].sort();
    for (const key of keys)
    {
        const hits = found[key] ?? 0;
        const result = RatchetMax(
            previous[key] ?? 0,
            hits,
            allowRaise,
        );
        if (result.refused)
        {
            refused.push(describe(
                path,
                key,
                hits,
                previous[key] ?? 0,
            ));
        }
        if (result.next > 0)
        {
            next[key] = result.next;
        }
    }
    return {
        next,
        refused,
    };
}

function baselineCounts(measured, zeros)
{
    const entries = Object.entries(measured)
        .filter(([, entry]) => !zeros.has(entry.scope))
        .map(([path, entry]) => [
            path,
            entry.counts,
        ]);
    return Object.fromEntries(entries);
}

/**
 * The baseline after a register run: it only lowers, a file with no hit left is dropped, and a
 * zero scope is never recorded. A raise or a new file is refused unless allowRaise.
 * @param {object} baseline The recorded baseline.
 * @param {object} measured From MeasureHits.
 * @param {object} config The rules-purity config.
 * @param {boolean} allowRaise Whether a raise is accepted.
 * @returns {{files: object, refused: string[]}} The new files map and the refused raises.
 */
export function RegisterBaseline(
    baseline,
    measured,
    config,
    allowRaise,
)
{
    const counts = baselineCounts(measured, zeroScopes(config));
    const paths = [...new Set([...Object.keys(counts), ...Object.keys(baseline.files)])].sort();
    const files = {};
    const refused = [];
    for (const path of paths)
    {
        const result = ratchetFile(
            path,
            counts[path] ?? {},
            baseline.files[path] ?? {},
            allowRaise,
        );
        refused.push(...result.refused);
        if (Object.keys(result.next).length)
        {
            files[path] = result.next;
        }
    }
    return {
        files,
        refused,
    };
}

/**
 * The rules-purity config.
 * @param {string} [root] The repo root.
 * @returns {object} The parsed tools/rules-purity.json.
 */
export function LoadConfig(root = ROOT)
{
    return readJson(CONFIG_FILE, root);
}

/**
 * The recorded baseline named by the config.
 * @param {object} config The rules-purity config.
 * @param {string} [root] The repo root.
 * @returns {object} The parsed baseline.
 */
export function LoadBaseline(config, root = ROOT)
{
    return readJson(config.baseline, root);
}

function writeBaseline(
    config,
    measured,
    allowRaise,
)
{
    const previous = LoadBaseline(config);
    const { files, refused } = RegisterBaseline(
        previous,
        measured,
        config,
        allowRaise,
    );
    refused.forEach((line) => console.log(`refused: ${line}`));
    const updated = {
        [NOTE_KEY]: previous[NOTE_KEY],
        files,
    };
    writeFileSync(
        join(ROOT, config.baseline),
        JSON.stringify(
            updated,
            null,
            JSON_INDENT,
        ) + LINE_BREAK,
    );
    console.log(`wrote ${config.baseline}: ${Object.keys(files).length} files`);
}

function main()
{
    const config = LoadConfig();
    const measured = MeasureHits(config);
    if (process.argv.includes(FLAGS.write))
    {
        writeBaseline(
            config,
            measured,
            process.argv.includes(FLAGS.allowRaise),
        );
        return;
    }
    const { grown } = CompareToBaseline(
        measured,
        LoadBaseline(config),
        config,
    );
    grown.forEach((line) => console.error(`FAIL new hits: ${line}`));
    console.log(`rules-purity: ${Object.keys(measured).length} files with hits`);
    const failed = process.argv.includes(FLAGS.check) && grown.length;
    process.exit(
        failed
            ? 1
            : 0,
    );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    main();
}
