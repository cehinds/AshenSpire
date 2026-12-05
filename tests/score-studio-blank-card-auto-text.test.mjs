// A blank card starts in Auto text with no placeholder, so its effects and triggers write the
// card text (tools/score-studio/studio/cardCommands.json, cardEdit.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MemoryStorage } from './helpers/studioStorage.mjs';

const readJson = path => JSON.parse(readFileSync(
    fileURLToPath(new URL(`../tools/score-studio/${path}`, import.meta.url)),
    'utf8',
));
const commands = readJson('studio/cardCommands.json');
const AUTO_TOGGLE_ID = 'toggle-auto-text';
const toggle = { checked: false };

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');
const { EnableAutoText, ClearNewDraft } = await import('../tools/score-studio/studio/cardEdit.js');
const { AddTriggerTo } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggersEdits.js'
);

globalThis.document ??= {
    getElementById: id => (id === AUTO_TOGGLE_ID ? toggle : null),
    querySelector: () => null,
};

function blank()
{
    const card = structuredClone(commands.blankCard);
    card.textTemplate = TextFromEffects(card);
    return card;
}

test('the blank card carries no placeholder text and starts in Auto', () =>
{
    assert.equal(commands.blankCard.textTemplate, undefined);
    assert.equal(commands.blankCard._autoText, true);
    assert.doesNotMatch(blank().textTemplate, /New card/);
});

test('turning Auto on checks the toggle', () =>
{
    toggle.checked = false;
    EnableAutoText();
    assert.equal(toggle.checked, true);
});

test('the first edit keeps the card in Auto and a trigger writes its sentence', () =>
{
    const card = blank();
    ClearNewDraft(card);
    assert.notEqual(card._autoText, false);
    AddTriggerTo(card, 'hpLost', 'effect:block');
    card.textTemplate = TextFromEffects(card);
    assert.match(card.textTemplate, /^When you take damage: Gain \d+ Block\.$/);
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
