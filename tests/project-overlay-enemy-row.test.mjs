// An authored enemy's act row takes its stats from the derived-stat rules and its moves from
// its deck cards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import fixture from './fixtures/project-overlay-enemy-row.json' with { type: 'json' };
import { ActEnemyRow } from '../tools/lib/enemy-act-row.mjs';

const rules = JSON.parse(readFileSync(fixture.rulesFile, fixture.encoding));
const registry = JSON.parse(readFileSync(fixture.registryFile, fixture.encoding));
const words = registry.characterSheets.enemy.act;
const row = ActEnemyRow(fixture.record, fixture.cards, rules, words, words.defaultSize);

test(fixture.titles.stats, () =>
{
    assert.deepEqual(row.hp, fixture.expected.hp);
    assert.equal(row.poiseMax, fixture.expected.poiseMax);
});

test(fixture.titles.moves, () =>
{
    assert.deepEqual(Object.keys(row.moves), fixture.expected.moveIds);
    for (const [moveId, cardId] of Object.entries(fixture.expected.sources))
    {
        assert.equal(row.moveSources[moveId].cardId, cardId);
        assert.equal(row.moves[moveId].intent, fixture.expected.intents[moveId]);
    }
});

test(fixture.titles.authored, () =>
{
    const record = {
        ...fixture.record,
        enemyProfile: { poiseMax: fixture.authoredPoise },
    };
    const authored = ActEnemyRow(record, fixture.cards, rules, words, words.defaultSize);
    assert.equal(authored.poiseMax, fixture.authoredPoise);
    assert.deepEqual(authored.weaknesses, words.defaultWeaknesses);
});

const withoutDefault = {
    ...words,
    defaultWeaknesses: [],
};

function rowWithoutDefault(record)
{
    return ActEnemyRow(
        record,
        fixture.cards,
        rules,
        withoutDefault,
        withoutDefault.defaultSize,
    );
}

test(fixture.titles.noDefault, () =>
{
    const bare = rowWithoutDefault(fixture.record);
    assert.equal(Object.hasOwn(bare, fixture.weaknessKey), false);
});

test(fixture.titles.own, () =>
{
    const record = {
        ...fixture.record,
        enemyProfile: { [fixture.weaknessKey]: fixture.ownWeaknesses },
    };
    const own = rowWithoutDefault(record);
    assert.deepEqual(own[fixture.weaknessKey], fixture.ownWeaknesses);
});
