// Studio's character stats count the class card, weapon and relic the open project holds, the
// way the fight does. Values are in tests/fixtures/character-stats-project-carriers.json.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/studioStorageGlobal.mjs';
import fixture from './fixtures/character-stats-project-carriers.json' with { type: 'json' };
import { studioRegistries } from '../tools/score-studio/studio/studioCore.js';
import * as stats from '../tools/score-studio/studio/workspace/character/characterDerivedStats.js';
import * as classCard from '../tools/score-studio/studio/workspace/character/characterClassCard.js';
import * as modifiers from '../tools/score-studio/studio/workspace/character/characterModifiers.js';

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

function carrierOf(kind, id)
{
    const rows = kind === fixture.kinds.gear
        ? fixture.gear
        : fixture.relics;

    return rows[id];
}

function useProject()
{
    classCard.UseCustomClasses(() => [{ id: fixture.classId, name: fixture.className }]);
    classCard.UseClassSpecials(() => ({ [fixture.className.toLowerCase()]: fixture.specialCardId }));
    modifiers.UseProjectCarriers(carrierOf);
}

function dropProject()
{
    classCard.UseCustomClasses(() => undefined);
    classCard.UseClassSpecials(() => undefined);
    modifiers.UseProjectCarriers(() => undefined);
}

test(fixture.titles.attributes, () =>
{
    useProject();
    const effective = stats.EffectiveCharacterAttributes(hydrated(), registries);
    dropProject();
    const read = Object.keys(fixture.expected.attributes).map((id) => [id, effective[id]]);

    assert.deepEqual(Object.fromEntries(read), fixture.expected.attributes, fixture.messages.attributes);
});

test(fixture.titles.pools, () =>
{
    dropProject();
    const bare = stats.ComputeCharacterDerivedStats(hydrated(), registries).byId;
    useProject();
    const held = stats.ComputeCharacterDerivedStats(hydrated(), registries).byId;
    dropProject();

    assert.equal(held.hp.total - bare.hp.total, fixture.expected.hpPerConstitution, fixture.messages.hp);
    assert.equal(held.sp.total - bare.sp.total, fixture.expected.stamina, fixture.messages.stamina);
});
