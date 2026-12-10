// The New project Start from options: loaded from one JSON file each, built into snapshots by
// recipe, and a project's dropped records kept out of every list. Temp data only; every word
// and path the cases use is in the fixture, so this file holds no literals.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdtempSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fixture from './fixtures/score-studio-start-options.json' with { type: 'json' };
import parent from '../tools/score-studio/projects/startOptions/startOptions.json' with {
    type: 'json',
};
import { BuildStartSnapshot } from '../tools/score-studio/projects/projectStartSnapshot.js';
import {
    LoadStartOptions,
    StartOptionProblems,
} from '../tools/score-studio/projects/startOptions/startOptions.js';

const { titles, tokens, paths } = fixture;
const encoding = parent.words.encoding;

// The studio modules read localStorage when they load.
globalThis.localStorage = {
    getItem: () => null,
    setItem: () =>
    {},
    removeItem: () =>
    {},
};
const { ApplyRemovedItems, IsRemovedInProject, RemovedRecordsSnapshot, SetRemovedRecords } =
    await import(paths.removed);
const { BuiltinRecordsOf, RegisterBuiltinRecords } = await import(paths.kindRecords);
const { KindOf } = await import(paths.kindRegistry);
const { state } = await import(paths.state);

const shippedFolder = fileURLToPath(new URL(paths.shipped, import.meta.url));

function readJson(url)
{
    return Promise.resolve(JSON.parse(readFileSync(fileURLToPath(url), encoding)));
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

test(titles.load, async () =>
{
    const { options, errors } = await LoadStartOptions(readJson);
    assert.deepEqual(errors, []);
    assert.deepEqual(options.map(option => option.id), tokens.optionIds);
    assert.ok(options.every(option => option.label && !option.label.startsWith(tokens.labelKeyPrefix)));
    assert.ok(options.every(option => option.hint && !option.hint.startsWith(tokens.labelKeyPrefix)));
    assert.deepEqual(
        options.filter(option => option.default).map(option => option.id),
        [tokens.defaultId],
    );
});

for (const id of tokens.optionIds)
{
    test(titles.build.replace(/\{id\}/, id), async () =>
    {
        const option = await shippedOption(id);
        assert.deepEqual(
            BuildStartSnapshot(option.snapshot, builder()),
            fixture.expected[id],
        );
    });
}

test(titles.missing, async () =>
{
    const folder = mkdtempSync(path.join(tmpdir(), tokens.tempPrefix));
    writeFileSync(
        path.join(folder, tokens.oneFile),
        JSON.stringify({
            id: tokens.oneId,
            snapshot: fixture.recipeOnly,
        }),
    );
    const loaded = await LoadStartOptions(
        readJson,
        pathToFileURL(`${folder}${path.sep}`),
        [tokens.oneFile, tokens.goneFile],
    );
    assert.deepEqual(loaded.options.map(option => option.id), [tokens.oneId]);
    assert.equal(loaded.errors.length, 1);
    assert.ok(loaded.errors[0].includes(tokens.goneFile));
    assert.deepEqual(readdirSync(folder), [tokens.oneFile]);
});

test(titles.wrong, () =>
{
    assert.deepEqual(StartOptionProblems(fixture.recipeOnly, tokens.recipeOnlyFileName), []);
    for (const wrong of fixture.wrongFiles.cases)
    {
        const problems = StartOptionProblems(wrong.content, wrong.file)
            .join(parent.words.sentenceJoiner);
        for (const word of wrong.mustMention)
        {
            assert.ok(problems.includes(word), problems);
        }
    }
});

test(titles.snapshotCardsClear, () =>
{
    const { recipe, fields } = fixture.snapshotCardsClear;
    const snapshot = BuildStartSnapshot(recipe, builder());
    for (const field of fields)
    {
        assert.deepEqual(snapshot[field], [], field);
    }
});

test(titles.folder, () =>
{
    const listed = [...parent.options].sort();
    const files = readdirSync(shippedFolder).filter(name => listed.includes(name));
    assert.deepEqual(files.sort(), listed);
});

test(titles.blank, () =>
{
    const blank = fixture.expected.blank;
    const characterKind = KindOf(tokens.kinds.character).source.builtin;
    const classKind = KindOf(tokens.kinds.class).source.builtin;
    RegisterBuiltinRecords(
        characterKind,
        () => fixture.context[tokens.kinds.character].map(id => ({ id })),
    );
    RegisterBuiltinRecords(
        classKind,
        () => fixture.context[tokens.kinds.class].map(id => ({ id })),
    );
    state.items = structuredClone(fixture.items);
    SetRemovedRecords(blank.removedRecords);
    ApplyRemovedItems();
    assert.deepEqual(state.items.map(item => item.key), [tokens.keptItemKey]);
    assert.deepEqual(BuiltinRecordsOf(tokens.kinds.character), []);
    assert.deepEqual(BuiltinRecordsOf(tokens.kinds.class), []);
    assert.equal(IsRemovedInProject(tokens.kinds.item, tokens.itemSold), true);
    assert.deepEqual(RemovedRecordsSnapshot(), blank.removedRecords);
});

test(titles.old, () =>
{
    SetRemovedRecords(undefined);
    state.items = structuredClone(fixture.items);
    ApplyRemovedItems();
    assert.equal(state.items.length, fixture.items.length);
    assert.equal(RemovedRecordsSnapshot(), undefined);
    assert.equal(
        BuiltinRecordsOf(tokens.kinds.character).length,
        fixture.context[tokens.kinds.character].length,
    );
});
