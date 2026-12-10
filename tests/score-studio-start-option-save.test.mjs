// Saving and loading start options in a temp copy of the start options folder: one new file and
// one parent entry per option, nothing changed by a refusal. Cases come from a JSON fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AddStartOption } from '../tools/score-studio-start-options.mjs';
import parent from '../tools/score-studio/projects/startOptions/startOptions.json' with {
    type: 'json',
};
import { LoadStartOptions } from '../tools/score-studio/projects/startOptions/startOptions.js';
import { BuildStartSnapshot } from '../tools/score-studio/projects/projectStartSnapshot.js';

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/score-studio-start-option-save.json', import.meta.url), 'utf8'),
);
const shipped = fileURLToPath(
    new URL('../tools/score-studio/projects/startOptions/', import.meta.url),
);

function tempRepo()
{
    const root = mkdtempSync(path.join(tmpdir(), 'start-option-save-'));
    const folder = path.join(root, parent.save.folder);
    mkdirSync(folder, { recursive: true });
    cpSync(shipped, folder, { recursive: true });
    return {
        root,
        folder,
    };
}

function readParentList(folder)
{
    return JSON.parse(readFileSync(path.join(folder, parent.save.parentFile), 'utf8')).options;
}

function readJson(url)
{
    return Promise.resolve(JSON.parse(readFileSync(fileURLToPath(url), 'utf8')));
}

test('saving a snapshot option writes one file and one parent entry, and New reproduces it', async () =>
{
    const { root, folder } = tempRepo();
    const filesBefore = readdirSync(folder);
    const listBefore = readParentList(folder);
    const saved = AddStartOption(root, fixture.snapshotOption);
    assert.equal(saved.id, fixture.snapshotOption.option.id);
    assert.deepEqual(
        readdirSync(folder).filter(name => !filesBefore.includes(name)),
        [`${saved.id}.json`],
    );
    assert.deepEqual(readParentList(folder), [...listBefore, `${saved.id}.json`]);
    const loaded = await LoadStartOptions(readJson, pathToFileURL(`${folder}${path.sep}`), saved.files);
    assert.deepEqual(loaded.errors, []);
    const option = loaded.options.find(entry => entry.id === saved.id);
    assert.equal(option.label, fixture.snapshotOption.option.label);
    assert.deepEqual(
        BuildStartSnapshot(option.snapshot, {}),
        fixture.snapshotOption.expectedSnapshot,
    );
});

for (const name of ['recipeOnly', 'projectFile'])
{
    test(`loading a ${name} file adds it with an id from its name`, () =>
    {
        const { root, folder } = tempRepo();
        const saved = AddStartOption(root, fixture[name]);
        assert.equal(saved.id, fixture[name].expectedId);
        assert.ok(readParentList(folder).includes(`${saved.id}.json`));
    });
}

test('a file with several problems is refused with all of them and nothing changes', () =>
{
    const { root, folder } = tempRepo();
    const filesBefore = readdirSync(folder);
    const listBefore = readParentList(folder);
    assert.throws(
        () => AddStartOption(root, fixture.invalid),
        error => fixture.invalid.mustMention.every(word => error.message.includes(word)),
    );
    assert.deepEqual(readdirSync(folder), filesBefore);
    assert.deepEqual(readParentList(folder), listBefore);
});

test('an id that is taken is refused and nothing changes', () =>
{
    const { root, folder } = tempRepo();
    AddStartOption(root, fixture.snapshotOption);
    const filesBefore = readdirSync(folder);
    const listBefore = readParentList(folder);
    assert.throws(() => AddStartOption(root, fixture.snapshotOption), /already exists/);
    assert.deepEqual(readdirSync(folder), filesBefore);
    assert.deepEqual(readParentList(folder), listBefore);
});
