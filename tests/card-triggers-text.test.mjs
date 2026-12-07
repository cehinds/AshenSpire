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

test('once, limitPerCombat and limitPerTurn format cleanly without contradictions', () =>
{
    assert.equal(TextFromEffects(withTrigger({ once: true })), `${WATCH_TEXT} Once per combat.`);
    assert.equal(TextFromEffects(withTrigger({ limitPerCombat: 1 })), `${WATCH_TEXT} Once per combat.`);
    assert.equal(
        TextFromEffects(withTrigger({ limitPerCombat: 3 })),
        `${WATCH_TEXT} Up to 3 times per combat.`,
    );
    assert.equal(
        TextFromEffects(withTrigger({ limitPerTurn: 1 })),
        `${WATCH_TEXT} Once per turn.`,
    );
    assert.equal(
        TextFromEffects(withTrigger({ limitPerTurn: 2 })),
        `${WATCH_TEXT} Up to 2 times per turn.`,
    );
    assert.equal(
        TextFromEffects(withTrigger({ limitPerTurn: 1, limitPerCombat: 3 })),
        `${WATCH_TEXT} Once per turn, up to 3 times per combat.`,
    );
    assert.equal(
        TextFromEffects(withTrigger({ limitPerTurn: 2, limitPerCombat: 5 })),
        `${WATCH_TEXT} Up to 2 times per turn, up to 5 times per combat.`,
    );
    assert.equal(
        TextFromEffects(withTrigger({ once: true, limitPerTurn: 1 })),
        `${WATCH_TEXT} Once per combat.`,
        'contradictory once + 1/turn emits only the tighter combat limit',
    );
});

test('changeAttribute trigger auto-text uses dynamic attribute labels and duration', async () =>
{
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    const card = withTrigger({
        limitPerCombat: 2,
        do: [
            { op: 'changeAttribute', target: 'self', attribute: 'strength', amount: 2, thisTurn: true },
            { op: 'draw', amount: 1 },
        ],
    });
    assert.equal(
        TextFromEffects(card),
        `${PLAIN_TEXT} When you play a card: Gain +2 Strength this turn. Draw 1. Up to 2 times per combat.`,
    );
    const prevGameContent = state.gameContent;
    state.gameContent = {
        ...(prevGameContent || {}),
        'content/source/attributes.json': [
            { id: 'might', label: 'Might', shortLabel: 'MGT', order: 1 },
        ],
    };
    try
    {
        const customCard = withTrigger({
            do: [{ op: 'changeAttribute', target: 'self', attribute: 'might', amount: 3 }],
        });
        assert.equal(
            TextFromEffects(customCard),
            `${PLAIN_TEXT} When you play a card: Gain +3 Might for the fight.`,
        );
    }
    finally
    {
        state.gameContent = prevGameContent;
    }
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

test('non-tag IF conditions, ALL/ANY combinators, NOT negation, and chance % format cleanly', () =>
{
    const single = withTrigger({
        chance: 0.5,
        if: { p: 'hpBelowPct', of: 'owner', pct: 50 },
    });
    assert.equal(
        TextFromEffects(single),
        `${PLAIN_TEXT} When you play a card, if your HP is 50% or below: 50% chance: Gain 3 Block.`,
    );

    const anyCombo = withTrigger({
        if: {
            p: 'any',
            preds: [
                { p: 'hasStatus', of: 'owner', status: 'frail', atLeast: 2 },
                { p: 'not', pred: { p: 'firstCardThisTurn' } },
                { p: 'everyNthCardThisCombat', n: 3 },
                { p: 'cardTypeIs', type: 'attack' },
            ],
        },
    });
    const anyText = TextFromEffects(anyCombo);
    assert.match(anyText, /if you have at least 2 Frail or it is not your first card this turn or every 3 cards played or the card is an Attack: Gain 3 Block\./);

    const negatedStatus = withTrigger({
        if: { p: 'not', pred: { p: 'hasBlock', of: 'target' } },
    });
    assert.equal(
        TextFromEffects(negatedStatus),
        `${PLAIN_TEXT} When you play a card, if the target has no Block: Gain 3 Block.`,
    );

    // Event preset predicate (actorIsOwner on damageDealt) should be omitted from auto-text
    const withPreset = withTrigger({
        on: 'damageDealt',
        if: {
            p: 'all',
            preds: [
                { p: 'actorIsOwner' },
                { p: 'hpBelowPct', of: 'target', pct: 40 },
            ],
        },
    });
    const presetText = TextFromEffects(withPreset);
    assert.match(presetText, /if target HP is 40% or below:/);
    assert.doesNotMatch(presetText, /actorIsOwner/i);
});
