// A passive trigger's card text reads naturally, from the words files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from './helpers/studioStorage.mjs';
import fixture from './fixtures/passive-trigger-text.json' with { type: 'json' };

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');

function textOf(trigger)
{
    return TextFromEffects({
        ...fixture.card,
        triggers: [trigger],
    });
}

test(fixture.titles.attribute, () =>
{
    assert.equal(textOf(fixture.attributeTrigger), fixture.expected.attribute);
});

test(fixture.titles.damage, () =>
{
    assert.equal(textOf(fixture.damageTrigger), fixture.expected.damage);
});

test(fixture.titles.filtered, () =>
{
    assert.equal(textOf(fixture.filteredTrigger), fixture.expected.filtered);
});

test(fixture.titles.bus, () =>
{
    assert.ok(textOf(fixture.busTrigger).startsWith(fixture.expected.busPrefix));
});
