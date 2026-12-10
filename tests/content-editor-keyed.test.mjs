// tests/content-editor-keyed.test.mjs - the Game content API reads and saves one key of a module
// settings file through a keyed path (file.json#key) or an old balance file path.
// Every value is data in tests/fixtures/content-editor-keyed.json.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import cases from './fixtures/content-editor-keyed.json' with { type: 'json' };
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { ReadContentFile, SaveContentFile } from '../tools/content-editor-files.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { ValueText } from '../tools/score-studio/contentEditor/keyedPath.js';

const { testNames } = cases;
const root = mkdtempSync(join(tmpdir(), cases.tempPrefix));

function writeJson(path, value)
{
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(
        absolute,
        ValueText(value),
        cases.encoding,
    );
}

function resetTree()
{
    writeJson(cases.mapPath, cases.map);
    writeJson(cases.schemaPath, cases.schema);
    writeJson(cases.modulePath, cases.module);
}

function onDisk()
{
    return JSON.parse(readFileSync(join(root, cases.modulePath), cases.encoding));
}

after(() =>
{
    rmSync(root, {
        recursive: true,
        force: true,
    });
});

test(testNames.read, async () =>
{
    resetTree();
    const text = await ReadContentFile(root, cases.keyedTwo);
    assert.equal(text, ValueText(cases.module.balanceTwo));
});

test(testNames.oldPath, async () =>
{
    resetTree();
    const text = await ReadContentFile(root, cases.oldPathOne);
    assert.equal(text, ValueText(cases.module.balanceOne));
    const baseHash = TextHash(text);
    await SaveContentFile(
        root,
        cases.oldPathOne,
        cases.newOneText,
        baseHash,
    );
    assert.deepEqual(onDisk().balanceOne, cases.expectedNewOne);
});

test(testNames.save, async () =>
{
    resetTree();
    const baseHash = TextHash(await ReadContentFile(root, cases.keyedOne));
    const saved = await SaveContentFile(
        root,
        cases.keyedOne,
        cases.newOneText,
        baseHash,
    );
    assert.equal(saved.path, cases.keyedOne);
    const written = onDisk();
    assert.deepEqual(written.balanceOne, cases.expectedNewOne);
    assert.deepEqual(written.balanceTwo, cases.module.balanceTwo);
    assert.deepEqual(Object.keys(written), Object.keys(cases.module));
});

test(testNames.stale, async () =>
{
    resetTree();
    await assert.rejects(
        SaveContentFile(
            root,
            cases.keyedOne,
            cases.newOneText,
            cases.staleHash,
        ),
        (error) => error.status === CONTENT_STATUS.conflict,
    );
    assert.deepEqual(onDisk(), cases.module);
});

test(testNames.schema, async () =>
{
    resetTree();
    const baseHash = TextHash(await ReadContentFile(root, cases.keyedOne));
    await assert.rejects(
        SaveContentFile(
            root,
            cases.keyedOne,
            cases.wrongTypeText,
            baseHash,
        ),
        (error) => error.status === CONTENT_STATUS.badRequest,
    );
    assert.deepEqual(onDisk(), cases.module);
});

test(testNames.badJson, async () =>
{
    resetTree();
    const baseHash = TextHash(await ReadContentFile(root, cases.keyedOne));
    await assert.rejects(
        SaveContentFile(
            root,
            cases.keyedOne,
            cases.badJsonText,
            baseHash,
        ),
        (error) => error.status === CONTENT_STATUS.badRequest,
    );
});

test(testNames.missing, async () =>
{
    resetTree();
    await assert.rejects(
        ReadContentFile(root, cases.missingKey),
        (error) => error.status === CONTENT_STATUS.notFound,
    );
});
