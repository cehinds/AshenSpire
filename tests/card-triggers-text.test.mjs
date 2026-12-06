import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_TRIGGER_EXCLUDED_EVENTS, TRIGGER_EVENTS } from '../src/model/schemas.js';
import { MemoryStorage } from './helpers/studioStorage.mjs';
import { VOCAB_KINDS, VocabEntries, VocabWords } from '../src/model/ruleVocab.js';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');
const { TriggerEventPhrase } = await import('../tools/score-studio/studio/triggerWords.js');

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const watch = fixture.cards.find(card => card.id === fixture.watchId);
const PLAIN_TEXT = 'Gain {block} Block.';
const WATCH_TEXT = `${PLAIN_TEXT} When you play a card: Gain 3 Block.`;

function withTrigger(overrides)
{
    return {
        ...watch,
        triggers: [
            {
                ...watch.triggers[0],
                ...overrides,
            },
        ],
    };
}

test('a trigger adds one sentence built from the words file', () =>
{
    assert.equal(TextFromEffects(watch), WATCH_TEXT);
});

test('a card without triggers writes the same text as before', () =>
{
    const plain = structuredClone(watch);
    delete plain.triggers;
    assert.equal(TextFromEffects(plain), PLAIN_TEXT);
});

test('once and limitPerTurn add their words after the sentence', () =>
{
    assert.equal(TextFromEffects(withTrigger({ once: true })), `${WATCH_TEXT} Once per combat.`);
    assert.equal(
        TextFromEffects(withTrigger({ limitPerTurn: 2 })),
        `${WATCH_TEXT} Up to 2 per turn.`,
    );
});

test('an event with no phrase reads as its id split into words', () =>
{
    assert.equal(TriggerEventPhrase('combatReactionOffered'), 'combat reaction offered');
});

test('every offered event is one the engine knows and a card can use', () =>
{
    const events = VocabEntries(VOCAB_KINDS.events);
    const known = new Set(TRIGGER_EVENTS);
    const offered = events.filter(entry => entry.pickerOrder !== undefined).map(entry => entry.id);
    const preset = events.filter(entry => entry.cardIf !== undefined).map(entry => entry.id);
    assert.deepEqual([...offered, ...preset].filter(id => !known.has(id)), []);
    assert.deepEqual(offered.filter(id => CARD_TRIGGER_EXCLUDED_EVENTS.includes(id)), []);
    assert.deepEqual(events.filter(entry => !known.has(entry.id)), []);
});

test('an event reads the words its vocabulary entry carries', () =>
{
    assert.equal(TriggerEventPhrase('cardPlayed'), VocabWords(VOCAB_KINDS.events, 'cardPlayed'));
});

test('a card with triggers prints its text on the face, trigger sentence included', async () =>
{
    const { cardFaceLines } = await import('../src/model/cardFaceText.js');
    const damage = {
        op: 'damage',
        target: 'enemy',
        amount: 3,
    };
    const card = {
        ...watch,
        type: 'attack',
        effects: [damage],
    };
    assert.equal(cardFaceLines(card), null, 'the computed face leaves a trigger card to its text');
    assert.match(TextFromEffects(card), /When you play a card: Gain 3 Block\.$/);
});

test('a tag filter is said in the trigger sentence', () =>
{
    const card = withTrigger({
        if: {
            p: 'all',
            preds: [
                {
                    p: 'cardTagIs',
                    tag: 'fire',
                },
                {
                    p: 'entityTagIs',
                    of: 'target',
                    tag: 'undead',
                },
            ],
        },
    });
    assert.equal(
        TextFromEffects(card),
        `${PLAIN_TEXT} When you play a card, if the card is tagged fire, if the target is tagged undead: Gain 3 Block.`,
    );
});

test('a formula trigger amount reads as the number it equals', () =>
{
    const literal = TextFromEffects(withTrigger({ do: [{ op: 'block', target: 'self', amount: 5 }] }));
    const formula = TextFromEffects(withTrigger({
        do: [{ op: 'block', target: 'self', amount: { f: 'add', args: [2, 3] } }],
    }));
    assert.match(literal, /Gain 5 Block\.$/);
    assert.equal(formula, literal);
});
