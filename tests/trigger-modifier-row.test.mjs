// The Triggers editor row of a modifier effect: which number it changes, and the attribute.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-modifier-row.json' with { type: 'json' };

const store = new Map();
globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= {
    pathname: '/',
    search: '',
    href: 'http://localhost/',
};
await import('../tools/score-studio/studio/cardEdit.js');
const model = await import('../tools/score-studio/studio/workspace/inspector/triggersModel.js');

function firstPart(trigger)
{
    const [row] = model.TriggerRows({
        id: 'fixture.modifier.row',
        tags: [],
        triggers: [trigger],
    });

    return row.effects[0];
}

test(fixture.titles.number, () =>
{
    const part = firstPart(fixture.attributeTrigger);

    assert.equal(part.modifies, fixture.expected.attributeModifies);
});

test(fixture.titles.attribute, () =>
{
    const part = firstPart(fixture.attributeTrigger);

    assert.equal(part.attribute, fixture.expected.attributeId);
});

test(fixture.titles.other, () =>
{
    const part = firstPart(fixture.damageTrigger);

    assert.equal(part.modifies, fixture.expected.damageModifies);
    assert.equal(part.attribute, null);
});
