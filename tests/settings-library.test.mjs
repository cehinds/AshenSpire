import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ReadContentFile, SaveContentFile } from '../tools/content-editor-files.mjs';
import { ValidateContentFile } from '../tools/content-editor-validate.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { AssertWritable, WriteGuardSettings } from '../tools/lib/writeGuard.mjs';
import { SETTINGS_MAP_PATH } from '../tools/lib/gameSettings.mjs';
import { CompileWording } from '../src/ui/displayWording.js';
import { SettingsDocument, SettingsProblems }
    from '../tools/score-studio/studio/workspace/settingsLibrary/document.js';
import catalog from '../docs/score-studio/settings-sources/catalog.json' with { type: 'json' };
import data from './fixtures/settings-library.json' with { type: 'json' };

function copy(root, path)
{
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(join(REPO_ROOT, path), file);
}

function localApi(root)
{
    return {
        ReadFile: path => ReadContentFile(root, path),
        SaveFile: (path, text, base) => SaveContentFile(root, path, text, TextHash(base)),
        ValidateFile: (path, text) => ValidateContentFile(REPO_ROOT, path, text).problems,
    };
}

function sample(value)
{
    if (typeof value === data.bool)
    {
        return !value;
    }
    if (typeof value === data.num)
    {
        return value + 1;
    }
    if (typeof value === data.text)
    {
        return /^(#|rgb)/i.test(value) ? data.color : value + data.suffix;
    }
    return undefined;
}

function change(doc)
{
    const fields = doc.rows.filter(row => !row.group);
    if (!fields.length)
    {
        doc.Append([], data.empty, doc.csv ? doc.columns.map(() => data.csv) : 1);
        return;
    }
    for (const row of fields.reverse())
    {
        const next = sample(row.value);
        if (next === undefined)
        {
            continue;
        }
        try
        {
            doc.Set(row.path, next);
        }
        catch
        {
            continue;
        }
        if (doc.dirty && !SettingsProblems(doc.file, doc.data).length
            && !ValidateContentFile(REPO_ROOT, doc.file, doc.text).problems.length)
        {
            return;
        }
        doc.Step(doc.undo, doc.redo);
    }
    assert.fail(doc.file);
}

test(data.all, async context =>
{
    const root = mkdtempSync(join(tmpdir(), data.temporary));
    context.after(() => rmSync(root, { recursive: true, force: true }));
    for (const path of [data.active, data.game, data.app, SETTINGS_MAP_PATH])
    {
        copy(root, path);
    }
    const api = localApi(root);
    const { allowedRoots } = WriteGuardSettings(root);
    assert.ok(catalog.length);
    assert.equal(new Set(catalog.map(file => file.path)).size, catalog.length);
    for (const { path } of catalog)
    {
        copy(root, path);
        AssertWritable(path, allowedRoots, { root, mode: data.mode });
        const base = await api.ReadFile(path);
        const doc = new SettingsDocument(path, base);
        assert.deepEqual(SettingsProblems(path, doc.data), [], path);
        assert.deepEqual(api.ValidateFile(path, base), [], path);
        change(doc);
        assert.ok(doc.dirty, path);
        const proposed = structuredClone(doc.data);
        doc.Step(doc.undo, doc.redo);
        assert.equal(doc.text, base, path);
        doc.Step(doc.redo, doc.undo);
        await doc.Save(api);
        assert.equal(doc.dirty, false, path);
        assert.deepEqual(new SettingsDocument(path, await api.ReadFile(path)).data, proposed, path);
        if (path === data.game)
        {
            copy(root, path);
        }
    }
});

test(data.lossless, () =>
{
    const doc = new SettingsDocument(data.testFile, data.raw);
    doc.Set(data.path, data.number);
    assert.equal(doc.text, data.expected);
    doc.Step(doc.undo, doc.redo);
    assert.equal(doc.text, data.raw);
});

test(data.bad, () =>
{
    const doc = new SettingsDocument(data.testFile, data.raw);
    for (const text of data.invalid)
    {
        assert.throws(() => doc.Replace(text));
        assert.equal(doc.text, data.raw);
        assert.equal(doc.undo.length, 0);
    }
    const words = new SettingsDocument(data.wording, JSON.stringify({ overrides: {} }));
    assert.throws(() => words.Replace(data.invalid[0]));
    assert.throws(() => words.Set([data.word], data.before));
    assert.equal(words.dirty, false);
});

test(data.words, () =>
{
    const apply = CompileWording({ [data.word]: data.override });
    assert.equal(apply(data.before), data.after);
    assert.equal(apply(data.partial), data.partial);
    assert.equal(apply(data.unrelated), data.unrelated);
});

test(data.stale, async context =>
{
    const root = mkdtempSync(join(tmpdir(), data.temporary));
    context.after(() => rmSync(root, { recursive: true, force: true }));
    for (const path of [data.active, data.game, data.app, data.wording])
    {
        copy(root, path);
    }
    const api = localApi(root);
    const first = new SettingsDocument(data.wording, await api.ReadFile(data.wording));
    const other = new SettingsDocument(data.wording, first.text);
    first.Set([data.word], data.override);
    other.Set([data.before], data.after);
    await first.Save(api);
    await assert.rejects(other.Save(api), error => error.stale === true);
    assert.equal(other.dirty, true);
    assert.equal(await api.ReadFile(data.wording), first.text);
});

test(data.rebuild, async () =>
{
    const doc = new SettingsDocument(data.testFile, data.raw);
    doc.Set(data.path, data.number);
    const result = await doc.Save({
        ValidateFile: () => [],
        SaveFile: () => ({ rebuildError: data.failure }),
        ReadFile: () => data.expected,
    });
    assert.equal(result.rebuildError, data.failure);
    assert.equal(doc.dirty, false);
    assert.equal(doc.base, data.expected);
});
