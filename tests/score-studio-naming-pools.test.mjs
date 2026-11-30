// Naming word pools: a name picks one word per pool by seed, rerolls move it, and Studio's chip
// edits write one word as a string and more as a list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    BaseFace,
    CardName,
    CardNameParts,
} from '../src/model/combatPower.js';
import {
    NamingPool,
    NamingSeed,
    PickNamingWord,
} from '../src/model/namingPools.js';
import { scoring as shippedScoring } from '../src/content/generated/scoring.js';
import {
    AddPoolRow,
    AddPoolWord,
    CardsNamedWith,
    EditPoolWord,
    NamingConfigOfFile,
    PoolTable,
    PoolWords,
    RemovePoolRow,
    RemovePoolWord,
} from '../tools/score-studio/namingPoolEdits.js';
import { NameSetFile } from '../tools/score-studio/nameSets.js';

const fixture = readJson('./fixtures/score-studio-naming-pools.json');
const coreFaces = readJson('./fixtures/combat-power-core-faces.json');
const POOLED_CARD_TABLES = Object.freeze([
    'base',
    'element',
    'effect',
    'rarity',
    'tradition',
    'fallback',
]);
const BASE_TABLE_PATH = Object.freeze([
    'card',
    'base',
]);

function readJson(path)
{
    return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
}

function faceOf(entry)
{
    return Object.assign(BaseFace(), structuredClone(entry));
}

function oneWordPool(value)
{
    return typeof value === 'string'
        ? [value]
        : value;
}

// Every word in a table as a one-word list: a pool that names exactly as before.
function asOneWordPools(table)
{
    return Object.fromEntries(
        Object.entries(table).map(([key, value]) => [key, oneWordPool(value)]),
    );
}

function scoringWithCardTables(tables)
{
    const scoring = structuredClone(shippedScoring);
    for (const [name, table] of Object.entries(tables))
    {
        scoring.naming.card[name] = {
            ...scoring.naming.card[name],
            ...table,
        };
    }
    return scoring;
}

function pooledName(entry, scoring)
{
    return CardName(
        faceOf(entry),
        0,
        scoring,
    );
}

const chipActions = Object.freeze({
    add: (table, key, step) =>
        AddPoolWord(
            table,
            key,
            step.word,
        ),
    edit: (table, key, step) =>
        EditPoolWord(
            table,
            key,
            step.index,
            step.word,
        ),
    remove: (table, key, step) =>
        RemovePoolWord(
            table,
            key,
            step.index,
        ),
});

test('a pick is the same for the same seed and the first word without one', () =>
{
    const { pool, seeds, key } = fixture.pick;
    for (const seed of seeds)
    {
        const first = PickNamingWord(
            pool,
            seed,
            key,
        );
        const again = PickNamingWord(
            pool,
            seed,
            key,
        );
        assert.ok(pool.includes(first));
        assert.equal(again, first);
    }
    const unseeded = PickNamingWord(
        pool,
        '',
        key,
    );
    assert.equal(unseeded, pool[0]);
    assert.equal(PickNamingWord(pool[0], seeds[0]), pool[0]);
    assert.equal(PickNamingWord([], seeds[0]), null);
    assert.deepEqual(NamingPool(undefined), []);
});

test('rerolling a card moves its pick across the pool', () =>
{
    const { pool, seeds, key, rerolls } = fixture.pick;
    const picked = new Set();
    for (let roll = 0; roll <= rerolls; roll += 1)
    {
        picked.add(PickNamingWord(
            pool,
            NamingSeed(seeds[0], roll),
            key,
        ));
    }
    assert.ok(picked.size > 1, 'rerolls reach more than one word');
    assert.equal(NamingSeed(seeds[0], 0), seeds[0]);
});

test('one-word pools leave every core card name unchanged', () =>
{
    const card = shippedScoring.naming.card;
    const tables = Object.fromEntries(
        POOLED_CARD_TABLES.map(name => [name, asOneWordPools(card[name])]),
    );
    const pooled = scoringWithCardTables(tables);
    for (const entry of coreFaces)
    {
        assert.equal(pooledName(entry, pooled), pooledName(entry, shippedScoring), entry.id);
    }
});

test('added pools give stable names that only use pool words', () =>
{
    const pooled = scoringWithCardTables(fixture.addedPools);
    const added = Object.values(fixture.addedPools.base).flat();
    let pickedNewWord = false;
    for (const entry of coreFaces)
    {
        const name = pooledName(entry, pooled);
        assert.equal(pooledName(entry, pooled), name, entry.id);
        const changed = name !== pooledName(entry, shippedScoring);
        pickedNewWord ||= changed && added.some(word => name.includes(word));
    }
    assert.ok(pickedNewWord, 'some card picks a word the shipped table did not have');
});

test('an emptied element pool falls back to the next element rule', () =>
{
    const { tag, cardId } = fixture.emptyPool;
    const entry = coreFaces.find(face => face.id === cardId);
    const emptied = scoringWithCardTables({ element: { [tag]: [] } });
    const parts = CardNameParts(
        faceOf(entry),
        0,
        emptied,
    );
    assert.ok(parts.element, 'a magic card keeps an element word');
});

test('chip add, edit and remove round-trip through the table JSON', () =>
{
    const { key, steps, untouchedKey } = fixture.chips;
    const table = structuredClone(fixture.chips.table);
    for (const step of steps)
    {
        const changed = chipActions[step.action](
            table,
            key,
            step,
        );
        assert.equal(changed, step.changed, JSON.stringify(step));
        assert.deepEqual(table[key], step.expect, JSON.stringify(step));
    }
    assert.equal(table[untouchedKey], fixture.chips.table[untouchedKey]);
    assert.deepEqual(PoolWords(table, key), []);
});

test('rows are added once and removed', () =>
{
    const { added, existing } = fixture.rows;
    const naming = { card: { base: structuredClone(fixture.rows.table) } };
    const table = PoolTable(naming, BASE_TABLE_PATH);
    assert.equal(AddPoolRow(table, added), true);
    assert.equal(AddPoolRow(table, existing), false);
    assert.deepEqual(table[added], []);
    assert.equal(RemovePoolRow(table, added), true);
    assert.equal(Object.hasOwn(table, added), false);
    assert.equal(table[existing], fixture.rows.table[existing]);
});

test('a chip hover finds the cards whose name holds the word', () =>
{
    for (const { word, ids } of fixture.usedIn.cases)
    {
        const found = CardsNamedWith(fixture.usedIn.cards, word).map(card => card.id);
        assert.deepEqual(found, ids, word);
    }
});

test('a names file carries the naming config and gives it back', () =>
{
    const { set, naming } = fixture.file;
    const file = NameSetFile(set, naming);
    assert.deepEqual(NamingConfigOfFile(file), naming);
    assert.equal(NamingConfigOfFile(NameSetFile(set)), null);
});
