// Saving and loading start options in a temp copy of the start options folder: one new file and
// one parent entry per option, nothing changed by a refusal. Cases and words are in the fixture.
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
import rawFixture from './fixtures/score-studio-start-option-save.json' with { type: 'json' };
import parent from '../tools/score-studio/projects/startOptions/startOptions.json' with {
    type: 'json',
};
import { AddStartOption } from '../tools/score-studio-start-options.mjs';
import { LoadStartOptions } from '../tools/score-studio/projects/startOptions/startOptions.js';
import { BuildStartSnapshot } from '../tools/score-studio/projects/projectStartSnapshot.js';

const { titles, tokens } = rawFixture;
const encoding = parent.words.encoding;
const scoringUrl = new URL(tokens.scoringFile, import.meta.url);
const gameScoring = JSON.parse(readFileSync(fileURLToPath(scoringUrl), encoding));

// A stored snapshot must carry scoring a project can open with: give each placeholder the game's.
function withScoring(value)
{
    if (Array.isArray(value))
    {
        return value.map(withScoring);
    }
    if (value === null || typeof value !== typeof gameScoring)
    {
        return value;
    }
    const entries = Object.entries(value).map(([key, inner]) => [
        key,
        key === tokens.scoringKey
            ? structuredClone(gameScoring)
            : withScoring(inner),
    ]);
    return Object.fromEntries(entries);
}

const fixture = withScoring(rawFixture);
const shipped = fileURLToPath(new URL(tokens.shipped, import.meta.url));

function tempRepo()
{
    const root = mkdtempSync(path.join(tmpdir(), tokens.tempPrefix));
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
    const text = readFileSync(path.join(folder, parent.save.parentFile), encoding);
    return JSON.parse(text).options;
}

function readJson(url)
{
    return Promise.resolve(JSON.parse(readFileSync(fileURLToPath(url), encoding)));
}

function fileOf(id)
{
    return `${id}${tokens.fileSuffix}`;
}

function snapshotOfFolder(folder)
{
    return {
        files: readdirSync(folder),
        list: readParentList(folder),
    };
}

test(titles.save, async () =>
{
    const { root, folder } = tempRepo();
    const before = snapshotOfFolder(folder);
    const saved = AddStartOption(root, fixture.snapshotOption);
    assert.equal(saved.id, fixture.snapshotOption.option.id);
    assert.deepEqual(
        readdirSync(folder).filter(name => !before.files.includes(name)),
        [fileOf(saved.id)],
    );
    assert.deepEqual(readParentList(folder), [...before.list, fileOf(saved.id)]);
    const loaded = await LoadStartOptions(
        readJson,
        pathToFileURL(`${folder}${path.sep}`),
        saved.files,
    );
    assert.deepEqual(loaded.errors, []);
    const option = loaded.options.find(entry => entry.id === saved.id);
    assert.equal(option.label, fixture.snapshotOption.option.label);
    assert.deepEqual(
        BuildStartSnapshot(option.snapshot, {}),
        fixture.snapshotOption.expectedSnapshot,
    );
});

for (const name of tokens.loadCases)
{
    test(titles.load.replace(/\{name\}/, name), () =>
    {
        const { root, folder } = tempRepo();
        const saved = AddStartOption(root, fixture[name]);
        assert.equal(saved.id, fixture[name].expectedId);
        assert.ok(readParentList(folder).includes(fileOf(saved.id)));
    });
}

test(titles.invalid, () =>
{
    const { root, folder } = tempRepo();
    const before = snapshotOfFolder(folder);
    assert.throws(
        () => AddStartOption(root, fixture.invalid),
        error => fixture.invalid.mustMention.every(word => error.message.includes(word)),
    );
    assert.deepEqual(snapshotOfFolder(folder), before);
});

test(titles.clash, () =>
{
    const { root, folder } = tempRepo();
    AddStartOption(root, fixture.snapshotOption);
    const before = snapshotOfFolder(folder);
    assert.throws(() => AddStartOption(root, fixture.snapshotOption), /already exists/);
    assert.deepEqual(snapshotOfFolder(folder), before);
});
