// The Advanced drawer's trigger name and card text: what a weapon or armour card prints.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-name-text.json' with { type: 'json' };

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
const edits = await import('../tools/score-studio/studio/workspace/inspector/triggersEdits.js');
const config = await import('../tools/score-studio/studio/config/cardTriggers.json', { with: { type: 'json' } });

const FIELDS = config.default.advanced.fields;
const FIRST = 0;

function freshCard()
{
    return structuredClone(fixture.card);
}

test(fixture.titles.set, () =>
{
    const card = freshCard();
    edits.SetTriggerAdvancedField(card, FIRST, FIELDS.name, fixture.name);
    edits.SetTriggerAdvancedField(card, FIRST, FIELDS.textTemplate, fixture.text);

    assert.equal(card.triggers[FIRST][FIELDS.name], fixture.name);
    assert.equal(card.triggers[FIRST][FIELDS.textTemplate], fixture.text);
});

test(fixture.titles.clear, () =>
{
    const card = freshCard();
    edits.SetTriggerAdvancedField(card, FIRST, FIELDS.name, fixture.name);
    edits.SetTriggerAdvancedField(card, FIRST, FIELDS.name, fixture.blank);

    assert.equal(FIELDS.name in card.triggers[FIRST], false);
});

test(fixture.titles.row, () =>
{
    const card = freshCard();
    edits.SetTriggerAdvancedField(card, FIRST, FIELDS.name, fixture.name);
    edits.SetTriggerAdvancedField(card, FIRST, FIELDS.textTemplate, fixture.text);
    const [row] = model.TriggerRows(card);

    assert.equal(row.advanced.name, fixture.name);
    assert.equal(row.advanced.textTemplate, fixture.text);
});
