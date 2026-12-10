// The published closed trigger vocabulary: every list a trigger editor shows comes from data.
// Cases live in tests/fixtures/trigger-vocabulary.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/trigger-vocabulary.json' with { type: 'json' };
import { triggerArguments } from '../src/content/generated/triggerArguments.js';
import { TriggerVocabulary } from '../src/model/triggerVocabulary.js';

const { labels } = fixture;
const vocabulary = TriggerVocabulary();
const ROOT = fileURLToPath(new URL(fixture.root, import.meta.url));
const { names } = fixture;
const rows = [
    ...vocabulary.events,
    ...vocabulary.predicates,
    ...vocabulary.effects,
];
const argumentsOfAll = [
    ...vocabulary.predicates,
    ...vocabulary.effects,
].flatMap(row => row.arguments);
const sources = Object.values(vocabulary.optionSources);

function fileOf(source)
{
    return [ROOT, source.file].join(names.empty);
}

test(labels.everyWordHasWords, () =>
{
    assert.deepEqual(rows.filter(row => !row.words).map(row => row.id), []);
});

test(labels.typesClosed, () =>
{
    const types = Object.values(triggerArguments.argumentTypes)
        .filter(type => typeof type === names.stringType);
    const untyped = argumentsOfAll.filter(argument => !types.includes(argument.type));
    assert.deepEqual(untyped.map(argument => argument.name), []);
});

test(labels.sourcesExist, () =>
{
    const missing = argumentsOfAll
        .filter(argument => argument.source && !vocabulary.optionSources[argument.source])
        .map(argument => argument.source);
    assert.deepEqual([...new Set(missing)], []);
});

test(labels.filesExist, () =>
{
    const missing = sources
        .filter(source => source.file && !existsSync(fileOf(source)))
        .map(source => source.id);
    assert.deepEqual(missing, []);
});

test(labels.keysRead, () =>
{
    const jsonSources = sources.filter(source => (
        source.file && !source.file.endsWith(names.csvExtension)
    ));
    for (const source of jsonSources)
    {
        const [listName, field = source.key] = source.key.split(new RegExp(fixture.pathSplit));
        const data = JSON.parse(readFileSync(fileOf(source), names.encoding));
        const list = Array.isArray(data)
            ? data
            : data[listName];
        const first = Array.isArray(list)
            ? list[0]
            : null;
        const isPlainKey = field === source.key;
        assert.ok(
            first === undefined || first === null || isPlainKey || field in first,
            labels.keysRead + source.id,
        );
    }
});

for (const shapeCase of fixture.shapeCases)
{
    test(labels.shape + shapeCase.id, () =>
    {
        const row = vocabulary[shapeCase.kind].find(entry => entry.id === shapeCase.id);
        if (shapeCase.arguments)
        {
            assert.deepEqual(row.arguments, shapeCase.arguments);
        }
        if (shapeCase.argumentNames)
        {
            const names = row.arguments.map(argument => argument.name);
            assert.ok(
                shapeCase.argumentNames.every(name => names.includes(name)),
                labels.argumentNames + shapeCase.id,
            );
        }
    });
}

test(labels.customTags, () =>
{
    const tags = vocabulary.optionSources.tags;
    assert.equal(tags.alsoFile, fixture.customTagsFile);
    assert.ok(existsSync([ROOT, tags.alsoFile].join(names.empty)));
});

test(labels.closedValues, () =>
{
    const closed = sources.filter(source => source.export || source.config);
    assert.ok(closed.length > 0);
    assert.deepEqual(closed.filter(source => !(source.values?.length > 0)), []);
});

test(labels.noRunLevelEvent, () =>
{
    const offered = vocabulary.events.map(row => row.id);
    assert.deepEqual(offered.filter(id => fixture.refused.events.includes(id)), []);
});

test(labels.noInternalEffect, () =>
{
    const offered = vocabulary.effects.map(row => row.id);
    assert.deepEqual(offered.filter(id => fixture.refused.effects.includes(id)), []);
});
