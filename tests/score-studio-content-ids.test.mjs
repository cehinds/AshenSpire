// studio/contentIds.js reads engine class, enemy, status and keyword ids from the registries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= {
    pathname: '/',
    search: '',
};
await import('../tools/score-studio/studio/cardEdit.js');
const { registries } = await import('../tools/score-studio/studio/studioCore.js');
const {
    CLASS_IDS,
    ClassEntries,
    ClassIds,
    DEFAULT_CLASS_ID,
    DEFAULT_ENEMY_ID,
    DefaultClassId,
    DefaultEnemyId,
    ENEMY_IDS,
    KEYWORD_IDS,
    SPELL_CLASS_ID,
    STATUS_IDS,
    SpellClassId,
} = await import('../tools/score-studio/studio/contentIds.js');
const { REF_CLASSES } = await import('../tools/score-studio/studio/cardModel.js');
const { ReferenceFight } = await import('../tools/score-studio/studio/chargedCosts.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');

function customRegistryFixture()
{
    const cards = new Map();
    cards.set('sig.blade', { tags: ['camp:physical'] });
    cards.set('sig.orb', { tags: ['camp:spell'] });
    const knight = {
        id: 'knight',
        name: 'Knight',
        startingSignatureCard: 'sig.blade',
    };
    const mage = {
        id: 'mage',
        name: 'Mage',
        startingSignatureCard: 'sig.orb',
    };
    return {
        classes: {
            ids: () => [
                'knight',
                'mage',
            ],
            all: () => [
                knight,
                mage,
            ],
        },
        cards: {
            has: id => cards.has(id),
            get: id => cards.get(id),
        },
        enemies: {
            ids: () => ['goblin'],
        },
    };
}

test('contentIds mirrors engine registries for classes, enemies, statuses and keywords', () =>
{
    assert.deepEqual([...CLASS_IDS], registries.classes.ids());
    assert.deepEqual([...REF_CLASSES], registries.classes.ids());
    assert.deepEqual([...ENEMY_IDS], registries.enemies.ids());
    assert.deepEqual([...STATUS_IDS], registries.statuses.ids());
    assert.deepEqual([...KEYWORD_IDS], registries.keywords.ids());
    assert.equal(DEFAULT_CLASS_ID, registries.classes.ids()[0]);
    assert.equal(DEFAULT_ENEMY_ID, registries.enemies.ids()[0]);
    assert.equal(ReferenceFight.defaultClassId, DEFAULT_CLASS_ID);
    assert.equal(ReferenceFight.enemyId, DEFAULT_ENEMY_ID);
    assert.equal(state.sandbox.classId, DEFAULT_CLASS_ID);
    assert.equal(state.sandbox.enemyId, DEFAULT_ENEMY_ID);
    assert.notEqual(SPELL_CLASS_ID, DEFAULT_CLASS_ID);
    const spellClass = registries.classes.get(SPELL_CLASS_ID);
    const sigCard = registries.cards.get(spellClass.startingSignatureCard);
    assert.ok((sigCard?.tags || []).includes('camp:spell'));
});

test('contentIds adapts to any game package registry and handles empty fallbacks', () =>
{
    const custom = customRegistryFixture();
    assert.deepEqual(ClassIds(custom), [
        'knight',
        'mage',
    ]);
    assert.deepEqual(ClassEntries(custom), [
        {
            id: 'knight',
            name: 'Knight',
        },
        {
            id: 'mage',
            name: 'Mage',
        },
    ]);
    assert.equal(DefaultClassId(custom), 'knight');
    assert.equal(SpellClassId(custom), 'mage');
    assert.equal(DefaultEnemyId(custom), 'goblin');
    const empty = {
        classes: {
            ids: () => [],
            all: () => [],
        },
        cards: {
            has: () => false,
            get: () => null,
        },
        enemies: {
            ids: () => [],
        },
    };
    assert.equal(DefaultClassId(empty), null);
    assert.equal(SpellClassId(empty), null);
    assert.equal(DefaultEnemyId(empty), null);
});
