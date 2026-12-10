// The New project Start from options: loaded from one JSON file each, built into snapshots by
// recipe, and a project's dropped records kept out of every list. Temp data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BuildStartSnapshot } from '../tools/score-studio/projects/projectStartSnapshot.js';
import {
    LoadStartOptions,
    StartOptionProblems,
} from '../tools/score-studio/projects/startOptions/startOptions.js';

// The studio modules read localStorage when they load.
globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
};
const studioFolder = '../tools/score-studio/studio/';
const { ApplyRemovedItems, IsRemovedInProject, RemovedRecordsSnapshot, SetRemovedRecords } =
    await import(`${studioFolder}removedRecords.js`);
const { BuiltinRecordsOf, RegisterBuiltinRecords } =
    await import(`${studioFolder}workspace/kinds/kindRecords.js`);
const { KindOf } = await import(`${studioFolder}workspace/kinds/kindRegistry.js`);
const { state } = await import(`${studioFolder}studioState.js`);

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/score-studio-start-options.json', import.meta.url), 'utf8'),
);
const shippedFolder = fileURLToPath(
    new URL('../tools/score-studio/projects/startOptions/', import.meta.url),
);

function readJson(url)
{
    return Promise.resolve(JSON.parse(readFileSync(fileURLToPath(url), 'utf8')));
}

function builder()
{
    return {
        freshGame: () => structuredClone(fixture.fresh),
        builtinIds: kind => [...fixture.context[kind]],
    };
}

async function shippedOption(id)
{
    const { options } = await LoadStartOptions(readJson);
    return options.find(option => option.id === id);
}

test('the shipped options load in order with the game checked by default', async () =>
{
    const { options, errors } = await LoadStartOptions(readJson);
    assert.deepEqual(errors, []);
    assert.deepEqual(options.map(option => option.id), ['game', 'empty', 'blank']);
    assert.ok(options.every(option => option.label && !option.label.startsWith('projects.')));
    assert.ok(options.every(option => option.hint && !option.hint.startsWith('projects.')));
    assert.deepEqual(options.filter(option => option.default).map(option => option.id), ['game']);
});

for (const id of ['game', 'empty', 'blank'])
{
    test(`the ${id} option builds the snapshot its fixture holds`, async () =>
    {
        const option = await shippedOption(id);
        assert.deepEqual(
            BuildStartSnapshot(option.snapshot, builder()),
            fixture.expected[id],
        );
    });
}

test('a missing option file is named and the others still load', async () =>
{
    const folder = mkdtempSync(path.join(tmpdir(), 'start-options-'));
    mkdirSync(folder, { recursive: true });
    writeFileSync(
        path.join(folder, 'one.json'),
        JSON.stringify({ id: 'one', snapshot: fixture.recipeOnly }),
    );
    const loaded = await LoadStartOptions(readJson, pathToFileURL(`${folder}/`), [
        'one.json',
        'gone.json',
    ]);
    assert.deepEqual(loaded.options.map(option => option.id), ['one']);
    assert.equal(loaded.errors.length, 1);
    assert.match(loaded.errors[0], /gone\.json/);
    assert.deepEqual(readdirSync(folder), ['one.json']);
});

test('a recipe-only file gets its defaults and a wrong file lists every problem', () =>
{
    assert.deepEqual(StartOptionProblems(fixture.recipeOnly, 'Mine Only.json'), []);
    for (const wrong of fixture.wrongFiles.cases)
    {
        const problems = StartOptionProblems(wrong.content, wrong.file).join(' ');
        for (const word of wrong.mustMention)
        {
            assert.ok(problems.includes(word), `${word} in: ${problems}`);
        }
    }
});

test('the shipped folder holds exactly the option files the parent lists', () =>
{
    const parent = JSON.parse(readFileSync(path.join(shippedFolder, 'startOptions.json'), 'utf8'));
    const files = readdirSync(shippedFolder).filter(name => ['game.json', 'empty.json', 'blank.json']
        .includes(name));
    assert.deepEqual(files.sort(), [...parent.options].sort());
});

test('a blank project restores with no cards, items, characters or classes', async () =>
{
    const blank = fixture.expected.blank;
    const characterKind = KindOf('character').source.builtin;
    const classKind = KindOf('class').source.builtin;
    RegisterBuiltinRecords(characterKind, () => fixture.context.character.map(id => ({ id })));
    RegisterBuiltinRecords(classKind, () => fixture.context.class.map(id => ({ id })));
    state.items = structuredClone(fixture.items);
    SetRemovedRecords(blank.removedRecords);
    ApplyRemovedItems();
    assert.deepEqual(state.items.map(item => item.key), ['custom-one']);
    assert.deepEqual(BuiltinRecordsOf('character'), []);
    assert.deepEqual(BuiltinRecordsOf('class'), []);
    assert.equal(IsRemovedInProject('item', 'sword'), true);
    assert.deepEqual(RemovedRecordsSnapshot(), blank.removedRecords);
});

test('an old snapshot without removedRecords restores everything', () =>
{
    SetRemovedRecords(undefined);
    state.items = structuredClone(fixture.items);
    ApplyRemovedItems();
    assert.equal(state.items.length, fixture.items.length);
    assert.equal(RemovedRecordsSnapshot(), undefined);
    assert.equal(BuiltinRecordsOf('character').length, fixture.context.character.length);
});
