#!/usr/bin/env node
// tools/rules-purity.mjs - keeps rules code free of the wall clock, unseeded randoms and storage.
// Scopes, names, adapters and the tool's own text: tools/rules-purity.json. Baseline: shrink-only.
//
//   node tools/rules-purity.mjs           list the files with hits
//   node tools/rules-purity.mjs --check   exit 1 when a file has more hits than it is allowed
//   node tools/rules-purity.mjs --write   lower the baseline to today's hits; a raise or a
//                                         new file is refused unless --allow-raise
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './rules-purity.json' with { type: 'json' };
import { IsExcluded, RatchetMax } from './ratchet-max.mjs';

const TOOL = config.tool;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), ...TOOL.repoRootFromTools);
const CODE_PARTS = /(["'])(?:\\.|(?!\1)[^\\\n])*\1|`(?:\\.|[^\\`])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;
const TEMPLATE_TOKEN = /\{(\w+)\}/g;
const NONE = 0;

function fill(template, values)
{
    return template.replace(TEMPLATE_TOKEN, (token, key) => String(values[key] ?? token));
}

function readJson(relativePath, root)
{
    return JSON.parse(readFileSync(resolve(root, relativePath), TOOL.encoding));
}

function escapeRegex(text)
{
    return text.replace(REGEX_SPECIALS, TOOL.regexEscape);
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
    rules,
    root,
)
{
    return scope.roots
        .flatMap((folder) => walk(folder, root))
        .filter((path) => rules.extensions.some((extension) => path.endsWith(extension)))
        .filter((path) => !rules.skip.some((part) => (TOOL.pathPrefix + path).includes(part)))
        .filter((path) => !IsExcluded(path, rules.adapters.paths));
}

function patternEntries(rules)
{
    return Object.entries(rules.patterns).filter(([key]) => key !== TOOL.noteKey);
}

/**
 * The source with its comments removed; strings stay, so a name inside one still counts.
 * @param {string} text A file's source.
 * @returns {string} The code without comments.
 */
export function StripComments(text)
{
    const isComment = (part) => TOOL.commentStarts.some((start) => part.startsWith(start));
    return text.replace(CODE_PARTS, (part) =>
        isComment(part)
            ? TOOL.emptyText
            : part);
}

function nameMatcher(name)
{
    const source = fill(TOOL.matcherTemplate, {
        edge: TOOL.wordEdge,
        name: escapeRegex(name),
    });
    return new RegExp(source, TOOL.matcherFlags);
}

/**
 * One whole-name matcher per forbidden name, keyed as in the baseline.
 * @param {object} rules The rules-purity config.
 * @returns {Array<[string, RegExp]>} The keys and their matchers.
 */
export function BuildMatchers(rules)
{
    return patternEntries(rules).map(([key, name]) => [
        key,
        nameMatcher(name),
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
    return Object.fromEntries(counts.filter(([, count]) => count > NONE));
}

/**
 * Hits for every file in every scope, keyed by repo-relative path; clean files are left out.
 * @param {object} rules The rules-purity config.
 * @param {string} [root] The repo root.
 * @returns {Record<string, {scope: string, counts: Record<string, number>}>} The hits per file.
 */
export function MeasureHits(rules, root = ROOT)
{
    const matchers = BuildMatchers(rules);
    const measured = {};
    for (const scope of rules.scopes)
    {
        for (
            const path of scopeFiles(
                scope,
                rules,
                root,
            )
        )
        {
            const counts = CountHits(readFileSync(resolve(root, path), TOOL.encoding), matchers);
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
    return fill(TOOL.message.hits, {
        path,
        key,
        found,
        allowed,
    });
}

function zeroScopes(rules)
{
    return new Set(
        rules.scopes
            .filter((scope) => scope.start === rules.starts.zero)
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
        .filter((key) => found[key] > (allowed[key] ?? NONE))
        .map((key) =>
            describe(
                path,
                key,
                found[key],
                allowed[key] ?? NONE,
            )
        );
}

/**
 * Hits beyond each file's allowance; a zero scope allows none. A hit that went away never fails.
 * @param {object} measured From MeasureHits.
 * @param {object} baseline The recorded baseline.
 * @param {object} rules The rules-purity config.
 * @returns {{grown: string[]}} One line per name that grew.
 */
export function CompareToBaseline(
    measured,
    baseline,
    rules,
)
{
    const zeros = zeroScopes(rules);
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
        const hits = found[key] ?? NONE;
        const result = RatchetMax(
            previous[key] ?? NONE,
            hits,
            allowRaise,
        );
        if (result.refused)
        {
            refused.push(describe(
                path,
                key,
                hits,
                previous[key] ?? NONE,
            ));
        }
        if (result.next > NONE)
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
 * @param {object} rules The rules-purity config.
 * @param {boolean} allowRaise Whether a raise is accepted.
 * @returns {{files: object, refused: string[]}} The new files map and the refused raises.
 */
export function RegisterBaseline(
    baseline,
    measured,
    rules,
    allowRaise,
)
{
    const counts = baselineCounts(measured, zeroScopes(rules));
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
 * @returns {object} The parsed tools/rules-purity.json.
 */
export function LoadConfig()
{
    return config;
}

/**
 * The recorded baseline named by the config.
 * @param {object} rules The rules-purity config.
 * @param {string} [root] The repo root.
 * @returns {object} The parsed baseline.
 */
export function LoadBaseline(rules, root = ROOT)
{
    return readJson(rules.baseline, root);
}

/**
 * The npm test gate: whether today's tree is within its allowance, and one line saying so.
 * @param {string} [root] The repo root.
 * @returns {{ok: boolean, line: string}} The verdict and its line.
 */
export function CheckPurity(root = ROOT)
{
    const { grown } = CompareToBaseline(
        MeasureHits(config, root),
        LoadBaseline(config, root),
        config,
    );
    const ok = grown.length === NONE;
    const line = ok
        ? TOOL.message.gatePass
        : fill(TOOL.message.gateFail, { lines: grown.join(TOOL.lineBreak) });
    return {
        ok,
        line,
    };
}

function writeBaseline(
    rules,
    measured,
    allowRaise,
)
{
    const previous = LoadBaseline(rules);
    const { files, refused } = RegisterBaseline(
        previous,
        measured,
        rules,
        allowRaise,
    );
    refused.forEach((line) => console.log(fill(TOOL.message.refused, { line })));
    const updated = {
        [TOOL.noteKey]: previous[TOOL.noteKey],
        files,
    };
    writeFileSync(
        join(ROOT, rules.baseline),
        JSON.stringify(
            updated,
            null,
            TOOL.jsonIndent,
        ) + TOOL.lineBreak,
    );
    console.log(fill(TOOL.message.wrote, {
        path: rules.baseline,
        count: Object.keys(files).length,
    }));
}

function main()
{
    const measured = MeasureHits(config);
    if (process.argv.includes(TOOL.flags.write))
    {
        writeBaseline(
            config,
            measured,
            process.argv.includes(TOOL.flags.allowRaise),
        );
        return;
    }
    const { grown } = CompareToBaseline(
        measured,
        LoadBaseline(config),
        config,
    );
    grown.forEach((line) => console.error(fill(TOOL.message.grown, { line })));
    console.log(fill(TOOL.message.summary, { count: Object.keys(measured).length }));
    const failed = process.argv.includes(TOOL.flags.check) && grown.length;
    process.exitCode = failed
        ? TOOL.exitCode.failure
        : TOOL.exitCode.success;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    main();
}
