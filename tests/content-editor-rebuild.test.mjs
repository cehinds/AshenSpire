// A saved balance file rebuilds the generated modules and the save lists what changed.
import assert from 'node:assert/strict';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    posix,
} from 'node:path';
import { after, test } from 'node:test';
import { HasSavePolicy, NeedsRebuild, RebuildAfterSave } from '../tools/content-editor-build.mjs';
import { IsEditableContentPath, OWNER_TOOLS, REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { ResolveIncludes } from '../tools/score-studio/contentEditor/jsonIncludes.js';

const TEXT_ENCODING = 'utf8';
const cases = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-rebuild.json', import.meta.url),
    TEXT_ENCODING,
));
const root = mkdtempSync(join(tmpdir(), 'content-editor-rebuild-'));
const studioOwnPatterns = cases.studioOwnFiles.patterns.map((pattern) => new RegExp(pattern));
const BACKSLASH = /\\/g;
const KEY_MARK = '#';

function put(path, text)
{
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
}

function readRepoJson(path)
{
    return JSON.parse(readFileSync(join(REPO_ROOT, path), TEXT_ENCODING));
}

function isFolder(path)
{
    const absolute = join(REPO_ROOT, path);
    return existsSync(absolute) && statSync(absolute).isDirectory();
}

// A folder target saves each of its files; a file target saves itself.
function filesUnder(path)
{
    if (!isFolder(path))
    {
        return [path];
    }
    return readdirSync(join(REPO_ROOT, path), { recursive: true })
        .map((name) => posix.join(path, name.replace(BACKSLASH, posix.sep)))
        .filter((file) => cases.editor.extensions.some((extension) => file.endsWith(extension)));
}

function studioSections()
{
    const { folder, configFile } = cases.editor;
    const loadJson = (path) => readRepoJson(`${folder}${path}`);
    return ResolveSections(ResolveIncludes(loadJson(configFile), loadJson));
}

function sectionFiles()
{
    return studioSections().flatMap((section) => cases.editor.targetKeys
        .map((key) => section[key])
        .filter(Boolean)
        .flatMap((target) => filesUnder(target.split(KEY_MARK)[0])));
}

function editableFiles()
{
    const listed = OWNER_TOOLS.editableFiles;
    const rooted = OWNER_TOOLS.editableRoots.flatMap((path) => filesUnder(path));
    return [...listed, ...rooted].filter((path) => IsEditableContentPath(path));
}

function uncovered(paths, covered = NeedsRebuild)
{
    return [...new Set(paths)].filter((path) =>
    {
        const studioOwn = studioOwnPatterns.some((pattern) => pattern.test(path));
        return !studioOwn && !covered(path);
    });
}

put(cases.generatedFile, cases.generatedBefore);
put(cases.untouchedFile, cases.generatedBefore);
after(() => rmSync(root, { recursive: true, force: true }));

test('game files rebuild and Studio own files do not', () =>
{
    for (const path of cases.rebuildPaths)
    {
        assert.equal(NeedsRebuild(path), true, path);
    }
    for (const path of cases.otherPaths)
    {
        assert.equal(NeedsRebuild(path), false, path);
    }
});

test('every file a Studio section saves rebuilds the game modules that read it', () =>
{
    const files = sectionFiles();
    assert.ok(files.length > 0);
    assert.deepEqual(uncovered(files), []);
});

test('every editable game file has a rebuild rule', () =>
{
    assert.deepEqual(uncovered(editableFiles(), HasSavePolicy), []);
    assert.equal(HasSavePolicy(cases.unknownPath), false);
    for (const path of cases.directPaths)
    {
        assert.equal(HasSavePolicy(path), true, path);
        assert.equal(NeedsRebuild(path), false, path);
        assert.deepEqual(stepLabelsRun(path), [], path);
    }
    for (const { path, labels, output } of cases.buildRoutes)
    {
        assert.deepEqual(stepLabelsRun(path), labels, path);
        const result = RebuildAfterSave(root, path, () =>
        {
            put(output, cases.generatedAfter);
            return { ok: true };
        });
        assert.equal(result.error, null, path);
        assert.deepEqual(result.rebuilt, [output], path);
    }
});

function stepLabelsRun(path)
{
    const ran = [];
    RebuildAfterSave(root, path, (steps) =>
    {
        ran.push(...steps.map((step) => step.label));
        return { ok: true };
    });
    return ran;
}

test('a saved debug-config source runs the content build that compiles it', () =>
{
    const { debugConfig, stepLabel } = cases.contentBuildInputs;
    const sources = readRepoJson(debugConfig).modules
        .map((entry) => entry.source)
        .filter((path) => IsEditableContentPath(path));
    assert.ok(sources.length > 0);
    for (const path of sources)
    {
        assert.ok(stepLabelsRun(path).includes(stepLabel), path);
    }
});

test('the save lists only the generated files the build changed', () =>
{
    const fakeBuild = () =>
    {
        put(cases.generatedFile, cases.generatedAfter);
        return { ok: true };
    };
    const result = RebuildAfterSave(root, cases.rebuildPaths[0], fakeBuild);
    assert.deepEqual(result.rebuilt, [cases.generatedFile]);
    assert.equal(result.error, null);
    assert.equal(readFileSync(join(root, cases.generatedFile), TEXT_ENCODING), cases.generatedAfter);
});

test('a failed build is reported and the save is not lost', () =>
{
    const failing = (steps, cwd, log) =>
    {
        log(cases.failureText);
        return { ok: false };
    };
    const result = RebuildAfterSave(root, cases.rebuildPaths[1], failing);
    assert.ok(result.error.includes(cases.failureText));
});

test('a path that needs no rebuild runs nothing', () =>
{
    const never = () => assert.fail('build ran');
    const result = RebuildAfterSave(root, cases.otherPaths[0], never);
    assert.deepEqual(result.rebuilt, []);
});

test('a missing build step is reported, not thrown', () =>
{
    const result = RebuildAfterSave(root, cases.rebuildPaths[0], () => assert.fail('ran'), []);
    assert.deepEqual(result.rebuilt, []);
    assert.ok(result.error);
});

test('a missing generated folder or a throwing build is reported, not thrown', () =>
{
    const bare = mkdtempSync(join(tmpdir(), 'content-editor-bare-'));
    const throwing = () =>
    {
        throw new Error(cases.throwText);
    };
    const result = RebuildAfterSave(
        bare,
        cases.rebuildPaths[0],
        throwing,
        [cases.missingStep],
    );
    rmSync(bare, { recursive: true, force: true });
    assert.ok(result.error.includes(cases.throwText));
});

test('pack deck and reward saves trigger game-pack rebuild steps', () =>
{
    for (const packPath of cases.packSteps.paths)
    {
        assert.equal(NeedsRebuild(packPath), true, packPath);
        assert.deepEqual(stepLabelsRun(packPath), cases.packSteps.labels);
    }
});
