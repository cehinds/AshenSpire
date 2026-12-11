// Score Studio's surfaces hide what a switched-off feature owns and show it again when the
// feature is on. Cases are in tests/fixtures/feature-ownership/surfaces.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from './helpers/studioStorage.mjs';
import surfaces from './fixtures/feature-ownership/surfaces.json' with { type: 'json' };

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { TriggerEffectChoices, CardEffectChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggerEffectChoices.js'
);
const { TriggerEventChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggersModel.js'
);

function valuesOf(choices)
{
    return choices.map((choice) =>
    {
        return choice.value;
    });
}

function withPoiseOff()
{
    state.gameContent = {
        [surfaces.gameFile]: JSON.stringify(surfaces.poiseOffGame),
    };
}

function withPoiseOn()
{
    state.gameContent = {};
}

function assertHides(listBuilder, hiddenIds, shownIds)
{
    withPoiseOn();
    const before = valuesOf(listBuilder());
    hiddenIds.forEach((id) => assert.ok(before.includes(id), id));
    withPoiseOff();
    const after = valuesOf(listBuilder());
    hiddenIds.forEach((id) => assert.ok(!after.includes(id), id));
    shownIds.forEach((id) => assert.ok(after.includes(id), id));
    withPoiseOn();
}

test(surfaces.titles.effects, () =>
{
    assertHides(TriggerEffectChoices, surfaces.effects.hidden, surfaces.stillShown.effects);
});

test(surfaces.titles.cardEffects, () =>
{
    assertHides(CardEffectChoices, surfaces.effects.hidden, surfaces.stillShown.effects);
});

test(surfaces.titles.events, () =>
{
    assertHides(TriggerEventChoices, surfaces.events.hidden, surfaces.stillShown.events);
});
