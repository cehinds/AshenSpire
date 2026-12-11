// The Target picker of a trigger effect offers the attacker on the events whose payload names one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync(
    new URL('./fixtures/trigger-event-targets.json', import.meta.url),
    'utf8',
));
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
const view = await import('../tools/score-studio/studio/workspace/inspector/effectsViewModel.js');

test('the attacker is offered on the event that names one, labelled', () =>
{
    const choices = view.TriggerTargetChoices(fixture.withAttacker);
    const attacker = choices.find((choice) => choice.value === fixture.target);
    assert.equal(attacker?.label, fixture.label);
});

test('other events keep the card targets only', () =>
{
    const choices = view.TriggerTargetChoices(fixture.withoutAttacker);
    assert.equal(choices.some((choice) => choice.value === fixture.target), false);
    assert.deepEqual(
        choices.map((choice) => choice.value),
        view.TargetChoices().map((choice) => choice.value),
    );
});
