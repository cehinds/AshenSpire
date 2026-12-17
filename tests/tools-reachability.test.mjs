// tests/tools-reachability.test.mjs — every top-level tools/*.mjs is reachable.
//
// This gate fails on a tracked top-level `tools/<name>.mjs` that no root reaches, directly or
// through other reached tools; retired tools live in tools/attic/ (tools/attic/README.md).
//
// Roots, scanned folders and the test cases live in tests/fixtures/tools-reachability.json.
// Edge: a reached file mentions tool `x.mjs` as a whole name, i.e. its text
// matches (^|[^A-Za-z0-9_.-])x\.mjs, so `card.mjs` does not match `foo-card.mjs`.
// Reachability is transitive; the text of tracked files in tools/ subfolders
// (tools/lib/*, tools/combat-audit/*, ...) is scanned once reached, by path
// `tools/<sub>/<file>` or relative `<sub>/<file>` (or `./<file>` within the
// same folder).
//
// KNOWN_ORPHANS is a ratchet: today's orphans, which may only shrink. A new
// orphan fails; so does a stale entry (reachable now, or no longer tracked).

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadTestFixture } from './helpers/testFixture.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const FIXTURE = LoadTestFixture('tools-reachability.json');
const RULES = FIXTURE.rules;
const CASES = FIXTURE.cases;
const TOP_LEVEL_TOOL = new RegExp(RULES.topLevelTool);
const TOOL_SUBFILE = new RegExp(RULES.toolSubfile);
const TEXT_EXT = new RegExp(RULES.textExtension, 'i');
const ROOT_FILES = new Set(RULES.rootFiles);
const NOT_ROOTS = new Set(RULES.notRoots);
const SKIPPED_FOLDERS = new Set(RULES.skippedFolders);
const NAME_TOKEN = /[A-Za-z0-9_.-]+/g;
const TRAILING_DOTS = /\.+$/;
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;
const PATH_SEPARATOR = '/';
const SAME_FOLDER = './';
const GIT_LIST_ARGS = [
    'ls-files',
    '-z',
];
const GIT_MAX_BUFFER = 1 << 28;
const NUL = '\0';

// Ceiling on KNOWN_ORPHANS: lower it whenever the list shrinks, never raise it.
export const ORPHAN_CEILING = 0;

export const KNOWN_ORPHANS = new Set([]);

const escapeRe = (text) => text.replace(REGEX_SPECIAL, '\\$&');
const nameRe = (relativePath) => new RegExp(`(^|[^A-Za-z0-9_.-])${escapeRe(relativePath)}`);

export function IsTool(path)
{
    return TOP_LEVEL_TOOL.test(path);
}

function isToolSub(path)
{
    return TOOL_SUBFILE.test(path) && !path.startsWith(RULES.atticFolder) && TEXT_EXT.test(path);
}

function isSkippedFolder(folder)
{
    const hiddenFolder = folder.startsWith(RULES.dotFolder) && folder !== RULES.scannedDotFolder;
    return SKIPPED_FOLDERS.has(folder) || hiddenFolder;
}

// tests/run-node.mjs discovers and runs every *.test.mjs in the repository, skipping the
// skipped folders and dot-folders other than .github, so such a file is a root wherever it lives.
export function IsDiscoveredTest(path)
{
    if (!path.endsWith(RULES.discoveredTestSuffix))
    {
        return false;
    }
    const folders = path.split(PATH_SEPARATOR).slice(0, -1);
    return !folders.some(isSkippedFolder);
}

// This file and its fixture name fake and known-orphan tools, so neither counts as a root.
export function IsRoot(path)
{
    if (NOT_ROOTS.has(path))
    {
        return false;
    }
    if (ROOT_FILES.has(path) || IsDiscoveredTest(path))
    {
        return true;
    }
    const inRootFolder = RULES.rootFolders.some((folder) => path.startsWith(folder));
    return inRootFolder && TEXT_EXT.test(path);
}

function subfilesByBaseName(subfiles)
{
    const byBase = new Map();
    for (const subfile of subfiles)
    {
        const base = subfile.slice(subfile.lastIndexOf(PATH_SEPARATOR) + 1);
        if (!byBase.has(base))
        {
            byBase.set(base, []);
        }
        byBase.get(base).push(subfile);
    }
    return byBase;
}

// Whole-name tokens: maximal runs of [A-Za-z0-9_.-], so `foo-card.mjs` is one token.
function nameTokens(text)
{
    const tokens = new Set();
    for (const match of text.matchAll(NAME_TOKEN))
    {
        tokens.add(match[0]);
        tokens.add(match[0].replace(TRAILING_DOTS, ''));
    }
    return tokens;
}

function mentionsSubfile(
    text,
    path,
    subfile,
)
{
    const relativePath = subfile.slice(RULES.toolsFolder.length);
    if (nameRe(relativePath).test(text))
    {
        return true;
    }
    const folder = path.startsWith(RULES.toolsFolder)
        ? path.slice(0, path.lastIndexOf(PATH_SEPARATOR))
        : null;
    if (!folder || !subfile.startsWith(folder + PATH_SEPARATOR))
    {
        return false;
    }
    return nameRe(SAME_FOLDER + subfile.slice(folder.length + 1)).test(text);
}

function readable(readText, path)
{
    try
    {
        const text = readText(path);
        return typeof text === 'string'
            ? text
            : null;
    }
    catch
    {
        return null;
    }
}

function createWalk(files)
{
    const tools = files.filter(IsTool);
    const walk = {
        reached: new Set(),
        seen: new Set(),
        queue: [],
        toolByName: new Map(tools.map((tool) => [tool.slice(RULES.toolsFolder.length), tool])),
        subsByBase: subfilesByBaseName(files.filter(isToolSub)),
    };
    walk.visit = (path) =>
    {
        if (walk.seen.has(path))
        {
            return;
        }
        walk.seen.add(path);
        walk.queue.push(path);
    };
    return walk;
}

function visitMentions(
    walk,
    path,
    text,
)
{
    const tokens = nameTokens(text);
    for (const token of tokens)
    {
        const tool = walk.toolByName.get(token);
        if (tool && !walk.seen.has(tool))
        {
            walk.reached.add(tool);
            walk.visit(tool);
        }
    }
    for (const token of tokens)
    {
        const subfiles = walk.subsByBase.get(token) || [];
        const fresh = subfiles.filter((subfile) => !walk.seen.has(subfile));
        fresh.filter((subfile) =>
            mentionsSubfile(
                text,
                path,
                subfile,
            )
        ).forEach(walk.visit);
    }
}

// Returns the Set of tracked top-level tools reachable from the roots.
export function ReachableTools(files, readText)
{
    const walk = createWalk(files);
    for (const rootPath of files.filter(IsRoot))
    {
        walk.visit(rootPath);
        if (IsTool(rootPath))
        {
            walk.reached.add(rootPath);
        }
    }
    while (walk.queue.length)
    {
        const path = walk.queue.pop();
        const text = readable(readText, path);
        if (text !== null)
        {
            visitMentions(
                walk,
                path,
                text,
            );
        }
    }
    return walk.reached;
}

export function OrphanTools(files, readText)
{
    const reached = ReachableTools(files, readText);
    return files.filter(IsTool).filter((tool) => !reached.has(tool)).sort();
}

function trackedFiles()
{
    try
    {
        const listing = execFileSync(
            'git',
            GIT_LIST_ARGS,
            {
                cwd: root,
                encoding: 'utf8',
                maxBuffer: GIT_MAX_BUFFER,
            },
        );
        return listing.split(NUL).filter(Boolean);
    }
    catch
    {
        return null;
    }
}

function assertCase(caseEntry)
{
    const files = Object.keys(caseEntry.files);
    const read = (path) => caseEntry.files[path];
    if (caseEntry.reachable)
    {
        assert.deepEqual([...ReachableTools(files, read)].sort(), caseEntry.reachable);
    }
    assert.deepEqual(OrphanTools(files, read), caseEntry.orphans);
}

test('a transitive chain from a root is reachable', () =>
{
    assertCase(CASES.transitiveChain);
});

test('tool names match whole, so card.mjs is not reached by foo-card.mjs', () =>
{
    assertCase(CASES.wholeNames);
});

test('two tools that only reference each other stay orphaned', () =>
{
    assertCase(CASES.mutualOnly);
});

test('tools/attic, docs, src and tools/README.md are not roots and not subjects', () =>
{
    assertCase(CASES.notRootsOrSubjects);
});

test('this test file is not a root, so KNOWN_ORPHANS cannot reach its own entries', () =>
{
    assertCase(CASES.selfNotRoot);
});

test('a *.test.mjs the runner discovers is a root, even under tools/', () =>
{
    assertCase(CASES.discoveredTests);
});

test('workflows and composite actions are roots', () =>
{
    assertCase(CASES.workflowRoots);
});

function readTracked(path)
{
    try
    {
        return readFileSync(join(root, path), 'utf8');
    }
    catch
    {
        return '';
    }
}

test('every top-level tool is reachable from a root, or listed in KNOWN_ORPHANS', (context) =>
{
    const files = trackedFiles();
    if (!files)
    {
        return context.skip('git is unavailable; cannot list tracked files');
    }
    const tracked = new Set(files);
    const orphans = OrphanTools(files, readTracked);
    const fresh = orphans.filter((orphan) => !KNOWN_ORPHANS.has(orphan));
    assert.deepEqual(
        fresh,
        [],
        'these tools/*.mjs are reachable from no root (package.json, .github/, run.sh, run.bat, '
            + 'tests/) or other tool: add a caller, or move each to tools/attic/ (see '
            + 'tools/attic/README.md); do not add to KNOWN_ORPHANS',
    );
    const size = KNOWN_ORPHANS.size;
    const growth = `KNOWN_ORPHANS grew to ${size} (ceiling ${ORPHAN_CEILING}); it may only shrink`;
    assert.ok(size <= ORPHAN_CEILING, growth);
    const orphanSet = new Set(orphans);
    const stale = [...KNOWN_ORPHANS].filter((known) =>
        !tracked.has(known) || !orphanSet.has(known)
    );
    assert.deepEqual(
        stale,
        [],
        'KNOWN_ORPHANS lists tools that are now reachable or no longer tracked; remove them',
    );
});
