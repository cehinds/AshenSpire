#!/usr/bin/env node
// tools/studio-coverage.mjs - which game config sources Score Studio can edit, and where.
// Rules, roots and words: docs/score-studio/coverage-rules.json (docs/score-studio/COVERAGE.md).
//
//   node tools/studio-coverage.mjs          write coverage.json and the COVERAGE.md tables
//   node tools/studio-coverage.mjs --check  exit 1 when a source has no rule, a rule contradicts
//                                           Studio, or coverage fell below the floor
//                                           (coverage-floor.json); this is what CI runs
//   --check-fresh                           --check, plus coverage.json / COVERAGE.md are stale
//                                           (local only: Studio edits change them constantly)
//   --rules <file>                          read another rules file (the guard tests plant faults)
import {
    existsSync,
    readFileSync,
    readdirSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RULES_FILE = 'docs/score-studio/coverage-rules.json';
const CHECK_FLAG = '--check';
const FRESH_FLAG = '--check-fresh';
const RULES_FLAG = '--rules';
const INCLUDE_KEY = '$include';
const KIND_FILE = 'file';
const KIND_FOLDER = 'folder';
const KIND_CODE = 'code';
const CODE_ANCHOR = '#';
const JSON_INDENT = 2;
const LINE_BREAK = '\n';
const PERCENT = 100;
const CRLF = /\r\n/g;

function readText(relativePath)
{
    return readFileSync(
        resolve(ROOT, relativePath),
        'utf8',
    );
}

function readJson(relativePath)
{
    return JSON.parse(readText(relativePath));
}

function isDirectory(relativePath)
{
    const absolute = join(ROOT, relativePath);
    return existsSync(absolute) && statSync(absolute).isDirectory();
}

function listDirectory(relativePath)
{
    return readdirSync(join(ROOT, relativePath)).sort();
}

function walkFiles(relativePath)
{
    const found = [];
    for (const name of listDirectory(relativePath))
    {
        const child = posix.join(relativePath, name);
        if (isDirectory(child))
        {
            found.push(...walkFiles(child));
            continue;
        }
        found.push(child);
    }
    return found;
}

function globRegex(pattern)
{
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    const wildcards = escaped
        .replace(/\*\*/g, '\u0000')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]')
        .replace(/\u0000/g, '.*');
    return new RegExp(`^${wildcards}$`);
}

function matchesAny(path, patterns)
{
    return patterns.some((pattern) => globRegex(pattern).test(path));
}

function hasExtension(path, extensions)
{
    return extensions.some((extension) => path.endsWith(extension));
}

function discoverFiles(root, settings)
{
    const files = root.recursive
        ? walkFiles(root.root)
        : listDirectory(root.root).map((name) => posix.join(root.root, name));
    return files
        .filter((path) => !isDirectory(path))
        .filter((path) => hasExtension(path, root.extensions))
        .filter((path) => !matchesAny(path, settings.ignore))
        .map((path) => ({
            source: path,
            kind: KIND_FILE,
        }));
}

function folderAuthored(folder, root)
{
    const manifest = posix.join(folder, root.manifest);
    if (!existsSync(join(ROOT, manifest)))
    {
        return false;
    }
    return readJson(manifest)[root.authoredKey] === true;
}

function discoverFolders(root)
{
    return listDirectory(root.root)
        .map((name) => posix.join(root.root, name))
        .filter((path) => isDirectory(path))
        .map((path) => ({
            source: path,
            kind: KIND_FOLDER,
            authored: folderAuthored(path, root),
        }));
}

function discoverCode(config)
{
    return config.codeSources
        .filter((entry) => existsSync(join(ROOT, entry.source.split(CODE_ANCHOR)[0])))
        .map((entry) => ({
            source: entry.source,
            kind: KIND_CODE,
        }));
}

function discoverSources(config)
{
    const sources = [...discoverCode(config)];
    for (const root of config.discover)
    {
        if (!isDirectory(root.root))
        {
            continue;
        }
        const found = root.folders
            ? discoverFolders(root)
            : discoverFiles(root, config.settings);
        sources.push(...found);
    }
    return sources;
}

function resolveIncludes(node, baseFolder)
{
    if (Array.isArray(node))
    {
        return node.flatMap((item) =>
        {
            const resolved = resolveIncludes(item, baseFolder);
            const spliced = item && item[INCLUDE_KEY] && Array.isArray(resolved);
            return spliced
                ? resolved
                : [resolved];
        });
    }
    if (!node || typeof node !== 'object')
    {
        return node;
    }
    const own = Object.entries(node).filter(([key]) => key !== INCLUDE_KEY);
    const resolvedOwn = Object.fromEntries(own.map(([key, value]) => [
        key,
        resolveIncludes(value, baseFolder),
    ]));
    if (typeof node[INCLUDE_KEY] !== 'string')
    {
        return resolvedOwn;
    }
    const loaded = resolveIncludes(
        readJson(posix.join(baseFolder, node[INCLUDE_KEY])),
        baseFolder,
    );
    return Array.isArray(loaded)
        ? loaded
        : {
            ...loaded,
            ...resolvedOwn,
        };
}

function sectionTargets(section)
{
    return [
        section.file,
        section.folder,
        section.filesIn,
    ].filter(Boolean);
}

function contentSections(settings)
{
    const editorFile = settings.contentEditor;
    const editor = resolveIncludes(
        readJson(editorFile),
        posix.dirname(editorFile),
    );
    return editor.sections.map((section) => ({
        label: section.label,
        targets: sectionTargets(section),
    }));
}

function sectionsFor(source, sections)
{
    return sections
        .filter((section) => section.targets.some((target) =>
            source === target || source.startsWith(`${target}/`)))
        .map((section) => section.label);
}

function studioFiles(settings)
{
    return settings.studioRoots.flatMap((root) => isDirectory(root)
        ? walkFiles(root)
        : [root])
        .filter((path) => hasExtension(path, settings.studioExtensions))
        .filter((path) => !matchesAny(path, settings.studioIgnore))
        .map((path) => ({
            path,
            text: readText(path),
        }));
}

function uniqueBasenames(sources)
{
    const counts = new Map();
    for (const { source } of sources)
    {
        const name = posix.basename(source);
        counts.set(name, (counts.get(name) || 0) + 1);
    }
    return new Set([...counts].filter(([, count]) => count === 1).map(([name]) => name));
}

function studioRefsFor(source, files, unique)
{
    const name = posix.basename(source);
    const needles = unique.has(name)
        ? [
            source,
            name,
        ]
        : [source];
    return files
        .filter((file) => needles.some((needle) => file.text.includes(needle)))
        .map((file) => file.path);
}

function ruleMatches(rule, source)
{
    const patterns = [rule.match].flat();
    if (!matchesAny(source.source, patterns))
    {
        return false;
    }
    return rule.authored === undefined || rule.authored === source.authored;
}

function pipelineFor(source, pipelines)
{
    const found = pipelines.find((pipeline) => source.startsWith(pipeline.prefix));
    return found
        ? found.tool
        : '';
}

function buildRow(source, context)
{
    const rule = context.config.rules.find((candidate) => ruleMatches(candidate, source));
    const refs = studioRefsFor(
        source.source,
        context.files,
        context.unique,
    );
    return {
        source: source.source,
        kind: source.kind,
        rule: rule
            ? rule.id
            : null,
        area: rule?.area ?? null,
        studio: rule?.studio ?? null,
        where: rule?.where ?? '',
        gap: rule?.gap ?? '',
        surface: rule?.surface ?? '',
        size: rule?.size ?? '',
        task: rule?.task ?? '',
        hardCoded: rule?.hardCoded ?? '',
        sections: sectionsFor(source.source, context.sections),
        studioRefCount: refs.length,
        studioRefs: refs.slice(0, context.config.settings.maxRefs),
        pipeline: pipelineFor(source.source, context.config.settings.pipelines),
    };
}

function meanPercent(values)
{
    if (!values.length)
    {
        return null;
    }
    const total = values.reduce((sum, value) => sum + value, 0);
    return Math.round((total / values.length) * PERCENT);
}

// Kind weighting counts each rule once, so 60 enemy sheets weigh as much as one tokens file.
function kindScores(scored, settings)
{
    return groupByRule(scored).map((group) =>
    {
        const points = group.map((row) => settings.scores[row.studio]);
        return meanPercent(points) / PERCENT;
    });
}

function areaSummary(area, rows, settings)
{
    const scored = rows.filter((row) => row.area === area && row.studio in settings.scores);
    const counts = Object.fromEntries(Object.keys(settings.scores).map((status) => [
        status,
        scored.filter((row) => row.studio === status).length,
    ]));
    return {
        area,
        sources: scored.length,
        kinds: groupByRule(scored).length,
        ...counts,
        percent: meanPercent(scored.map((row) => settings.scores[row.studio])),
        kindPercent: meanPercent(kindScores(scored, settings)),
    };
}

function summarize(rows, settings)
{
    const areas = settings.areas.map((area) => areaSummary(
        area,
        rows,
        settings,
    ));
    const total = areaSummary(
        null,
        rows.map((row) => ({
            ...row,
            area: null,
        })),
        settings,
    );
    return {
        areas,
        total: {
            ...total,
            area: settings.totalLabel,
        },
    };
}

function ruleProblems(rows, config)
{
    const problems = [];
    const known = new Set([
        ...config.settings.areas,
        ...config.settings.unscoredAreas,
    ]);
    for (const row of rows)
    {
        if (!row.rule)
        {
            problems.push(`${row.source}: no rule in ${RULES_FILE} matches it`);
            continue;
        }
        if (!known.has(row.area))
        {
            problems.push(`${row.source}: rule ${row.rule} names unknown area "${row.area}"`);
        }
        if (row.studio === config.settings.noneStatus && row.sections.length)
        {
            problems.push(`${row.source}: rule ${row.rule} says None but Studio section`
                + ` "${row.sections.join(', ')}" edits it`);
        }
    }
    return problems;
}

function markdownRow(cells)
{
    return `| ${cells.map((cell) => String(cell).replace(/\|/g, '\\|')).join(' | ')} |`;
}

function summaryTable(summary, words)
{
    const lines = [
        markdownRow(words.summaryHeader),
        markdownRow(words.summaryHeader.map(() => '---')),
    ];
    for (const area of [
        ...summary.areas,
        summary.total,
    ])
    {
        lines.push(markdownRow([
            area.area,
            area.sources,
            area.kinds,
            area.Full,
            area.Partial,
            area.Raw,
            area.None,
            percentText(area.percent, words),
            percentText(area.kindPercent, words),
        ]));
    }
    return lines.join(LINE_BREAK);
}

function percentText(percent, words)
{
    return percent === null
        ? words.noPercent
        : `${percent}%`;
}

function sourceList(rows, words)
{
    const limit = words.sourcesShown;
    const shown = rows.slice(0, limit).map((row) => `\`${row.source}\``);
    const rest = rows.length - shown.length;
    return rest > 0
        ? `${shown.join(', ')} ${words.more.replace('{count}', rest)}`
        : shown.join(', ');
}

function groupByRule(rows)
{
    const groups = new Map();
    for (const row of rows)
    {
        if (!groups.has(row.rule))
        {
            groups.set(row.rule, []);
        }
        groups.get(row.rule).push(row);
    }
    return [...groups.values()];
}

function areaTable(area, rows, words)
{
    const areaRows = rows.filter((row) => row.area === area);
    if (!areaRows.length)
    {
        return '';
    }
    const lines = [
        `### ${area}`,
        '',
        markdownRow(words.areaHeader),
        markdownRow(words.areaHeader.map(() => '---')),
    ];
    for (const group of groupByRule(areaRows))
    {
        const first = group[0];
        const gap = [
            first.gap,
            first.hardCoded,
        ].filter(Boolean).join(' ');
        lines.push(markdownRow([
            sourceList(group, words),
            `${first.studio}: ${first.where}`,
            gap || words.noGap,
            first.surface || words.noGap,
            first.size || words.noGap,
        ]));
    }
    return lines.join(LINE_BREAK);
}

function tablesMarkdown(rows, summary, settings)
{
    const words = settings.words;
    const areas = [
        ...settings.areas,
        ...settings.unscoredAreas,
    ];
    const tables = areas.map((area) => areaTable(
        area,
        rows,
        words,
    )).filter(Boolean);
    return [
        summaryTable(summary, words),
        '',
        ...tables.flatMap((table) => [
            table,
            '',
        ]),
    ].join(LINE_BREAK);
}

function replaceBetween(text, markers, body)
{
    const start = text.indexOf(markers.start);
    const end = text.indexOf(markers.end);
    if (start < 0 || end < start)
    {
        throw new Error(`markers ${markers.start} / ${markers.end} not found`);
    }
    const head = text.slice(0, start + markers.start.length);
    return `${head}${LINE_BREAK}${body}${LINE_BREAK}${text.slice(end)}`;
}

function withoutEmpty(record)
{
    const isEmpty = (value) => value === ''
        || value === null
        || value === 0
        || (Array.isArray(value) && !value.length);
    return Object.fromEntries(Object.entries(record).filter(([, value]) => !isEmpty(value)));
}

function compactRow(row)
{
    return withoutEmpty({
        source: row.source,
        kind: row.kind === KIND_FILE
            ? ''
            : row.kind,
        rule: row.rule,
        studio: row.studio,
        task: row.task,
        sections: row.sections,
        studioRefs: row.studioRefCount,
        pipeline: row.pipeline,
    });
}

function kindRecord(rule, rows)
{
    const sources = rows.filter((row) => row.rule === rule.id).length;
    return withoutEmpty({
        rule: rule.id,
        area: rule.area,
        studio: rule.studio,
        where: rule.where,
        gap: rule.gap,
        hardCoded: rule.hardCoded,
        surface: rule.surface,
        size: rule.size,
        task: rule.task,
        sources,
    });
}

// One record per line keeps the file small and its diffs readable.
function coverageJson(document)
{
    const indent = ' '.repeat(JSON_INDENT);
    const members = Object.entries(document).map(([key, value]) =>
    {
        if (!Array.isArray(value))
        {
            return `${indent}${JSON.stringify(key)}: ${JSON.stringify(value)}`;
        }
        const items = value.map((item) => `${indent}${indent}${JSON.stringify(item)}`);
        return `${indent}${JSON.stringify(key)}: [${LINE_BREAK}${items.join(`,${LINE_BREAK}`)}`
            + `${LINE_BREAK}${indent}]`;
    });
    return `{${LINE_BREAK}${members.join(`,${LINE_BREAK}`)}${LINE_BREAK}}${LINE_BREAK}`;
}

function inRuleOrder(rows, rules)
{
    const order = new Map(rules.map((rule, index) => [
        rule.id,
        index,
    ]));
    const rank = (row) => order.get(row.rule) ?? rules.length;
    return [...rows].sort((first, second) => rank(first) - rank(second));
}

function buildOutputs(config)
{
    const settings = config.settings;
    const sources = discoverSources(config);
    const context = {
        config,
        sections: contentSections(settings),
        files: studioFiles(settings),
        unique: uniqueBasenames(sources),
    };
    const rows = inRuleOrder(
        sources.map((source) => buildRow(source, context)),
        config.rules,
    );
    const summary = summarize(rows, settings);
    const json = coverageJson({
        $note: settings.outputNote,
        total: summary.total,
        areas: summary.areas,
        kinds: config.rules.map((rule) => kindRecord(rule, rows)),
        rows: rows.map(compactRow),
    });
    const markdown = replaceBetween(
        readText(settings.markdown),
        settings.markers,
        tablesMarkdown(rows, summary, settings),
    );
    return {
        rows,
        json,
        markdown,
    };
}

// A Windows checkout may hold CRLF; the generated text is LF, so compare without the CR.
function sameText(first, second)
{
    return first.replace(CRLF, LINE_BREAK) === second.replace(CRLF, LINE_BREAK);
}

function staleProblems(outputs, settings)
{
    const problems = [];
    const outputJson = join(ROOT, settings.output);
    if (!existsSync(outputJson) || !sameText(readText(settings.output), outputs.json))
    {
        problems.push(`${settings.output} is stale: run node tools/studio-coverage.mjs`);
    }
    if (!sameText(readText(settings.markdown), outputs.markdown))
    {
        problems.push(`${settings.markdown} tables are stale: run node tools/studio-coverage.mjs`);
    }
    return problems;
}

function rulesFile()
{
    const flagIndex = process.argv.indexOf(RULES_FLAG);
    return flagIndex === -1
        ? RULES_FILE
        : process.argv[flagIndex + 1];
}

// The ratchet: coverage may rise past the floor file's values, never sink below them.
function floorProblems(outputs, settings)
{
    const floor = readJson(settings.floor);
    const total = JSON.parse(outputs.json).total;
    return settings.floorKeys
        .filter((key) => total[key] < floor[key])
        .map((key) => `coverage ${key} fell to ${total[key]}% from the floor `
            + `${floor[key]}% in ${settings.floor}; raise coverage or edit the floor only upward`);
}

export function BuildCoverage()
{
    return buildOutputs(readJson(RULES_FILE));
}

function main()
{
    const config = readJson(rulesFile());
    const outputs = buildOutputs(config);
    const problems = ruleProblems(outputs.rows, config);
    const wantsFresh = process.argv.includes(FRESH_FLAG);
    if (process.argv.includes(CHECK_FLAG) || wantsFresh)
    {
        if (wantsFresh)
        {
            problems.push(...staleProblems(outputs, config.settings));
        }
        problems.push(...floorProblems(outputs, config.settings));
        problems.forEach((problem) => console.error(`FAIL ${problem}`));
        process.exit(problems.length ? 1 : 0);
    }
    writeFileSync(join(ROOT, config.settings.output), outputs.json);
    writeFileSync(join(ROOT, config.settings.markdown), outputs.markdown);
    problems.forEach((problem) => console.warn(`warn ${problem}`));
    console.log(`studio-coverage: ${outputs.rows.length} sources, ${problems.length} problems`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    main();
}
