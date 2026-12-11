// Studio's character stats count the class card, weapon and relic the open project holds, the
// way the fight does. Values are in tests/fixtures/character-stats-project-carriers.json.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/character-stats-project-carriers.json' with { type: 'json' };

globalThis.localStorage ??= {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
};
globalThis.location ??= fixture.storage;

const folder = '../tools/score-studio/studio/workspace/character/';
const { studioRegistries } = await import('../tools/score-studio/studio/studioCore.js');
const stats = await import(`${folder}characterDerivedStats.js`);
const classCard = await import(`${folder}characterClassCard.js`);
const modifiers = await import(`${folder}characterModifiers.js`);

const registries = {
    ...studioRegistries,
    cards: {
        get: (id) => (id === fixture.card.id ? fixture.card : studioRegistries.cards.get(id)),
        has: (id) => id === fixture.card.id || studioRegistries.cards.has(id),
    },
};

function hydrated()
{
    return {
        ...fixture.character,
        classId: fixture.classId,
    };
}

function useProject()
{
    classCard.UseCustomClasses(() => [{ id: fixture.classId, name: fixture.className }]);
    classCard.UseClassSpecials(() => ({ [fixture.className.toLowerCase()]: fixture.specialCardId }));
    modifiers.UseProjectCarriers((kind, id) => (kind === 'gear' ? fixture.gear : fixture.relics)[id]);
}

function dropProject()
{
    classCard.UseCustomClasses?.(() => undefined);
    classCard.UseClassSpecials(() => undefined);
    modifiers.UseProjectCarriers(() => undefined);
}

test('the effective attributes hold the class card, weapon and relic the project defines', () =>
{
    useProject();
    const effective = stats.EffectiveCharacterAttributes(hydrated(), registries);
    dropProject();

    assert.deepEqual(
        Object.fromEntries(Object.keys(fixture.expected.attributes).map((id) => [id, effective[id]])),
        fixture.expected.attributes,
        fixture.messages.attributes,
    );
});

test('HP and SP follow the effective attributes and the relic', () =>
{
    dropProject();
    const bare = stats.ComputeCharacterDerivedStats(hydrated(), registries).byId;
    useProject();
    const held = stats.ComputeCharacterDerivedStats(hydrated(), registries).byId;
    dropProject();

    assert.equal(held.hp.total - bare.hp.total, fixture.expected.hpPerConstitution, fixture.messages.hp);
    assert.equal(held.sp.total - bare.sp.total, fixture.expected.stamina, fixture.messages.stamina);
});
