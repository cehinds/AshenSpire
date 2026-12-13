// A blank card starts in Auto text with no placeholder, so its effects and triggers write the
// card text (tools/score-studio/studio/cardCommands.json, cardEdit.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from './helpers/studioStorage.mjs';

const AUTO_TOGGLE_ID = 'toggle-auto-text';
const toggle = { checked: false };

const stubElement = () => ({
    style: {},
    classList: {
        add: () => undefined,
        remove: () => undefined,
        toggle: () => undefined,
    },
    addEventListener: () => undefined,
    querySelector: () => null,
    querySelectorAll: () => [],
    append: () => undefined,
    replaceChildren: () => undefined,
    dataset: {},
});

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const studioState = await import('../tools/score-studio/studio/studioState.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');
const { AutoTextApplies, ClearNewDraft, KeepOwnText, MutateSelectedCard } = await import('../tools/score-studio/studio/cardEdit.js');
const { BlankCardDefaults } = await import('../tools/score-studio/studio/cardCommands.js');
const { AddTriggerTo } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggersEdits.js'
);

globalThis.document ??= {
    getElementById: id => (id === AUTO_TOGGLE_ID ? toggle : stubElement()),
    querySelector: () => null,
};

function blank()
{
    const card = BlankCardDefaults();
    card.textTemplate = TextFromEffects(card);
    return card;
}

test('the blank card carries no placeholder text and starts in Auto', () =>
{
    const defaults = BlankCardDefaults();
    assert.equal(defaults.textTemplate, undefined);
    assert.equal(defaults._autoText, true);
    assert.doesNotMatch(blank().textTemplate, /New card/);
});

test('Auto is per card: the card flag wins, no flag follows the global toggle', () =>
{
    assert.equal(AutoTextApplies({ _autoText: true }, false), true);
    assert.equal(AutoTextApplies({ _autoText: false }, true), false);
    assert.equal(AutoTextApplies({}, true), true);
    assert.equal(AutoTextApplies({}, false), false);
});

test('typing text on an Auto card keeps those words from then on', () =>
{
    const card = blank();
    KeepOwnText(card);
    assert.equal(card._autoText, false);
    const plain = {};
    KeepOwnText(plain);
    assert.equal(plain._autoText, undefined, 'a card with no flag is left as it was');
});

test('a blank card leaves an existing Custom card text untouched after an edit', () =>
{
    const { state } = studioState;
    const custom = {
        id: 'fixture.custom.text',
        name: 'Typed',
        textTemplate: 'My own words.',
        effects: [],
        keywords: [],
        tags: [],
    };
    const fresh = blank();
    toggle.checked = false;
    state.cards = [custom, fresh];
    state.selectedCardId = custom.id;
    MutateSelectedCard((def) =>
    {
        def.effects.push({
            op: 'block',
            target: 'self',
            amount: 3,
        });
    });
    assert.equal(custom.textTemplate, 'My own words.');
    assert.equal(toggle.checked, false, 'making a blank card never flips the global toggle');
    state.selectedCardId = fresh.id;
    MutateSelectedCard((def) =>
    {
        def.effects.push({
            op: 'block',
            target: 'self',
            amount: 3,
        });
    });
    assert.equal(fresh.textTemplate, 'Gain {block} Block.', 'the flagged card writes its text');
    assert.equal(custom.textTemplate, 'My own words.');
});

test('the first edit keeps the card in Auto and a trigger writes its sentence', () =>
{
    const card = blank();
    ClearNewDraft(card);
    assert.notEqual(card._autoText, false);
    AddTriggerTo(card, 'hpLost', 'effect:block');
    card.textTemplate = TextFromEffects(card);
    assert.match(card.textTemplate, /^When you take damage, gain \{block\} Block\.$/);
});

test('an effect writes clean text with no glued placeholder', () =>
{
    const card = blank();
    card.effects.push({
        op: 'damage',
        target: 'enemy',
        amount: 3,
    });
    assert.equal(TextFromEffects(card), 'Deal {damage} damage.');
});
