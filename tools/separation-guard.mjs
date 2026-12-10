#!/usr/bin/env node
// tools/separation-guard.mjs - keeps Studio code and engine core free of the game package.
// Rules and the allowed adapters: tools/separation-guard.json. Baseline: a shrink-only JSON.
//
//   node tools/separation-guard.mjs           list the hits per file
//   node tools/separation-guard.mjs --check   exit 1 when a file has more hits than its baseline
//   node tools/separation-guard.mjs --write   lower the baseline to today's hits; a raise or a
//                                             new file is refused unless --allow-raise
//   --allow-raise is refused when the CI environment variable is set: CI may only lower.
import {
    existsSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import {
    dirname,
    join,
    posix,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { IsExcluded, RatchetMax } from './ratchet-max.mjs';
import { TextAtOldPaths } from './lib/gamePaths.mjs';
import { SplitSourceOf } from './lib/splitFrom.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_FILE = 'tools/separation-guard.json';
const FLAGS = Object.freeze({
    check: '--check',
    write: '--write',
    allowRaise: '--allow-raise',
});
const HIT_TYPES = Object.freeze({
    word: 'word',
    kind: 'kind',
    id: 'id',
    import: 'import',
});
const FAILED_EXIT = 1;
const PASSED_EXIT = 0;
const JSON_INDENT = 2;
const LINE_BREAK = '\n';
const RELATIVE_PREFIX = '.';
const FOLDER_SUFFIX = '/**';
const GLOB_TAIL = '**';
const SINGLE_HIT = 1;
const QUOTES = [
    '\'',
    '"',
    '`',
];
const WORD_EDGE = '[A-Za-z0-9_$]';
const IMPORT_PATTERN = new RegExp(
    '(?:\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\brequire\\s*\\(\\s*)([\'"`])([^\'"`\\n]+)\\1',
    'g',
);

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

function scopeFiles(scope, root, excluded)
{
    return scope.roots
        .flatMap((folder) => walk(folder, root))
        .filter((path) => scope.extensions.some((extension) => path.endsWith(extension)))
        .filter((path) => !scope.skip.some((part) => `/${path}`.includes(part)))
        .filter((path) => !IsExcluded(path, excluded));
}

function idsFromSource(source, root)
{
    const records = readJson(source.file, root);
    return records.map((record) => record[source.idKey]).filter(Boolean);
}

// Ids come from the game package now, so a renamed card is still caught; names lists ids no
// package file holds, such as an armour id that shares a class name.
export function CollectIds(config, root = ROOT)
{
    const { minLength, ignore, sources } = config.forbiddenIds;
    const named = config.forbiddenIds.names ?? [];
    const ids = sources
        .filter((source) => existsSync(resolve(root, source.file)))
        .flatMap((source) => idsFromSource(source, root))
        .concat(named);
    return [...new Set(ids)]
        .filter((id) => id.length >= minLength && !ignore.includes(id))
        .sort();
}

function kindPattern(name)
{
    return new RegExp(`(?<!${WORD_EDGE})${escapeRegex(name)}(?!${WORD_EDGE})`, 'g');
}

function idPattern(ids)
{
    if (!ids.length)
    {
        return null;
    }
    const quotes = QUOTES.map(escapeRegex).join('');
    const names = ids.map(escapeRegex).join('|');
    return new RegExp(`[${quotes}](?:${names})[${quotes}]`, 'g');
}

export function BuildMatchers(config, root = ROOT)
{
    const words = config.forbiddenWords.words.map((word) => new RegExp(escapeRegex(word), 'gi'));
    return {
        words,
        kinds: config.forbiddenKinds.names.map(kindPattern),
        ids: idPattern(CollectIds(config, root)),
    };
}

function countMatches(text, patterns)
{
    return patterns
        .filter(Boolean)
        .reduce((total, pattern) => total + (text.match(pattern) ?? []).length, 0);
}

function isAllowedAdapter(path, adapters)
{
    return adapters.some((entry) => entry.endsWith(FOLDER_SUFFIX)
        ? path.startsWith(entry.slice(0, -GLOB_TAIL.length))
        : path === entry);
}

function importTargets(text, path)
{
    return [...text.matchAll(IMPORT_PATTERN)]
        .map((match) => match[2])
        .filter((specifier) => specifier.startsWith(RELATIVE_PREFIX))
        .map((specifier) => posix.join(posix.dirname(path), specifier));
}

function importHitTargets(text, path, imports)
{
    if (isAllowedAdapter(path, imports.allowedAdapters))
    {
        return [];
    }
    return importTargets(text, path)
        .filter((target) => imports.roots.some((folder) => target.startsWith(folder)));
}

function textCounts(text, matchers)
{
    return {
        [HIT_TYPES.word]: countMatches(text, matchers.words),
        [HIT_TYPES.kind]: countMatches(text, matchers.kinds),
        [HIT_TYPES.id]: countMatches(text, [matchers.ids]),
    };
}

function withoutZeros(counts)
{
    return Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0));
}

// Hits per type for one file's text; types with no hit are left out. Each module counts once.
export function CountHits(text, path, matchers, imports)
{
    const targets = new Set(importHitTargets(text, path, imports));
    return withoutZeros({
        ...textCounts(text, matchers),
        [HIT_TYPES.import]: targets.size,
    });
}

// A scope inside the game tree names its own import roots; the others use the shared ones.
function scopeImports(scope, imports)
{
    if (!scope.importRoots)
    {
        return imports;
    }
    return {
        ...imports,
        roots: scope.importRoots,
    };
}

// Files are read at their old paths while the path aliases last, so a move adds no hits.
function readText(path, root, pathAliases)
{
    const text = readFileSync(resolve(root, path), 'utf8');
    return pathAliases?.readOldPaths
        ? TextAtOldPaths(text)
        : text;
}

function addFileHits(group, file)
{
    const counts = textCounts(file.text, file.matchers);
    const previous = group ?? {
        counts: {},
        targets: [],
    };
    for (const [type, found] of Object.entries(previous.counts))
    {
        counts[type] += found;
    }
    return {
        counts,
        targets: [
            ...previous.targets,
            ...importHitTargets(file.text, file.path, file.imports),
        ],
    };
}

function groupHits(group)
{
    return withoutZeros({
        ...group.counts,
        [HIT_TYPES.import]: new Set(group.targets).size,
    });
}

// Hits for every file in every scope, keyed by repo-relative path; clean files are left out.
// A split file's parts (config splitFrom) count as their source: hits summed, modules once.
export function MeasureHits(config, root = ROOT)
{
    const matchers = BuildMatchers(config, root);
    const groups = {};
    for (const scope of config.scopes)
    {
        const imports = scopeImports(
            scope,
            config.forbiddenImports,
        );
        for (const path of scopeFiles(scope, root, config.exclude?.paths))
        {
            const source = SplitSourceOf(path, config.splitFrom);
            groups[source] = addFileHits(groups[source], {
                text: readText(path, root, config.pathAliases),
                path,
                matchers,
                imports,
            });
        }
    }
    const measured = Object.entries(groups)
        .map(([source, group]) => [source, groupHits(group)])
        .filter(([, counts]) => Object.keys(counts).length);
    return Object.fromEntries(measured);
}

function describe(path, type, found, allowed)
{
    const noun = found === SINGLE_HIT
        ? 'hit'
        : 'hits';
    return `${path}: ${found} ${type} ${noun} (baseline ${allowed})`;
}

function compareTypes(path, found, allowed)
{
    return Object.values(HIT_TYPES)
        .map((type) => ({
            type,
            found: found[type] ?? 0,
            allowed: allowed[type] ?? 0,
        }))
        .filter((row) => row.found > row.allowed)
        .map((row) => describe(path, row.type, row.found, row.allowed));
}

// Hits beyond the baseline (new violations). A hit that went away is never a failure.
export function CompareToBaseline(measured, baseline)
{
    const grown = Object.keys(measured).sort().flatMap((path) => compareTypes(
        path,
        measured[path],
        baseline.files[path] ?? {},
    ));
    return { grown };
}

function ratchetFile(path, found, previous, allowRaise)
{
    const next = {};
    const refused = [];
    for (const type of Object.values(HIT_TYPES))
    {
        const hits = found[type] ?? 0;
        const result = RatchetMax(previous[type] ?? 0, hits, allowRaise);
        if (result.refused)
        {
            refused.push(describe(path, type, hits, previous[type] ?? 0));
        }
        if (result.next > 0)
        {
            next[type] = result.next;
        }
    }
    return {
        next,
        refused,
    };
}

// The baseline after a register run: it only lowers (a file with no hit left is dropped); a
// raise or a new file is refused unless allowRaise.
export function RegisterBaseline(baseline, measured, allowRaise)
{
    const paths = [...new Set([...Object.keys(measured), ...Object.keys(baseline.files)])].sort();
    const files = {};
    const refused = [];
    for (const path of paths)
    {
        const result = ratchetFile(
            path,
            measured[path] ?? {},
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

// Whether a register run may raise the baseline: never in CI, where it is refused outright.
export function ResolveAllowRaise(argv, env, ci = LoadConfig().ci)
{
    const asked = argv.includes(FLAGS.allowRaise);
    const inCi = Boolean(env[ci.envKey]);
    return {
        allowRaise: asked && !inCi,
        refused: asked && inCi,
    };
}

export function LoadConfig(root = ROOT)
{
    return readJson(CONFIG_FILE, root);
}

export function LoadBaseline(config, root = ROOT)
{
    return readJson(config.baseline, root);
}

function writeBaseline(config, measured, allowRaise)
{
    const previous = LoadBaseline(config);
    const { files, refused } = RegisterBaseline(previous, measured, allowRaise);
    refused.forEach((line) => console.log(`refused: ${line}`));
    const updated = {
        $note: previous.$note,
        files,
    };
    writeFileSync(
        join(ROOT, config.baseline),
        JSON.stringify(updated, null, JSON_INDENT) + LINE_BREAK,
    );
    console.log(`wrote ${config.baseline}: ${Object.keys(files).length} files`);
}

function main()
{
    const config = LoadConfig();
    const measured = MeasureHits(config);
    const raise = ResolveAllowRaise(
        process.argv,
        process.env,
        config.ci,
    );
    if (raise.refused)
    {
        console.error(config.ci.raiseRefused);
        process.exit(FAILED_EXIT);
    }
    if (process.argv.includes(FLAGS.write))
    {
        writeBaseline(config, measured, raise.allowRaise);
        return;
    }
    const { grown } = CompareToBaseline(measured, LoadBaseline(config));
    grown.forEach((line) => console.error(`FAIL new hits: ${line}`));
    console.log(`separation-guard: ${Object.keys(measured).length} files with hits`);
    const failed = process.argv.includes(FLAGS.check) && grown.length;
    process.exit(failed
        ? FAILED_EXIT
        : PASSED_EXIT);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    main();
}
