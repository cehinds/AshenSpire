import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_TRIGGER_EXCLUDED_EVENTS, TRIGGER_EVENTS } from '../src/model/schemas.js';
import { VOCAB_KINDS, VocabEntries, VocabWords } from '../src/model/ruleVocab.js';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');
const { TriggerEventPhrase } = await import('../tools/score-studio/studio/triggerWords.js');

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const cases = JSON.parse(
    readFileSync(new URL('./fixtures/card-triggers-text.json', import.meta.url)),
);
const watch = fixture.cards.find((card) => card.id === fixture.watchId);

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
    assert.equal(TextFromEffects(watch), cases.watchText);
});

test('a card without triggers writes the same text as before', () =>
{
    const plain = structuredClone(watch);
    delete plain.triggers;
    assert.equal(TextFromEffects(plain), cases.plainText);
});

test('once, limitPerCombat and limitPerTurn format cleanly without contradictions', () =>
{
    for (const entry of cases.limitCases)
    {
        assert.equal(
            TextFromEffects(withTrigger(entry.overrides)),
            entry.expected,
            entry.label,
        );
    }
});

test('changeAttribute trigger auto-text uses dynamic attribute labels and duration', async () =>
{
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    const attrCase = cases.attributeCase;
    assert.equal(
        TextFromEffects(withTrigger(attrCase.defaultOverrides)),
        attrCase.expectedDefault,
    );
    const prevGameContent = state.gameContent;
    state.gameContent = {
        ...(prevGameContent || {}),
        [attrCase.attributesFile]: attrCase.customAttributes,
    };
    try
    {
        assert.equal(
            TextFromEffects(withTrigger(attrCase.customOverrides)),
            attrCase.expectedCustom,
        );
    }
    finally
    {
        state.gameContent = prevGameContent;
    }
});

test('an event with no phrase reads as its id split into words', () =>
{
    assert.equal(
        TriggerEventPhrase(cases.fallbackEventCase.eventId),
        cases.fallbackEventCase.expected,
    );
});

test('every offered event is one the engine knows and a card can use', () =>
{
    const events = VocabEntries(VOCAB_KINDS.events);
    const known = new Set(TRIGGER_EVENTS);
    const offered = events
        .filter((entry) => entry.pickerOrder !== undefined)
        .map((entry) => entry.id);
    const preset = events
        .filter((entry) => entry.cardIf !== undefined)
        .map((entry) => entry.id);
    assert.deepEqual([...offered, ...preset].filter((id) => !known.has(id)), []);
    assert.deepEqual(offered.filter((id) => CARD_TRIGGER_EXCLUDED_EVENTS.includes(id)), []);
    assert.deepEqual(events.filter((entry) => !known.has(entry.id)), []);
});

test('an event reads the words its vocabulary entry carries', () =>
{
    assert.equal(
        TriggerEventPhrase(cases.vocabEventId),
        VocabWords(VOCAB_KINDS.events, cases.vocabEventId),
    );
});

test('a card with triggers prints its text on the face, trigger sentence included', async () =>
{
    const { cardFaceLines } = await import('../src/model/cardFaceText.js');
    const card = {
        ...watch,
        type: cases.faceCardCase.type,
        effects: cases.faceCardCase.effects,
    };
    assert.equal(cardFaceLines(card), null);
    assert.ok(TextFromEffects(card).endsWith(cases.faceCardCase.expectedSuffix));
});

test('a tag filter is said in the trigger sentence', () =>
{
    assert.equal(
        TextFromEffects(withTrigger(cases.tagFilterCase.overrides)),
        cases.tagFilterCase.expected,
    );
});

test('a formula trigger amount stays written out as the number it equals', () =>
{
    const literal = TextFromEffects(withTrigger(cases.formulaCase.literalOverrides));
    const formula = TextFromEffects(withTrigger(cases.formulaCase.formulaOverrides));
    assert.ok(literal.endsWith(cases.formulaCase.expectedSuffix));
    assert.ok(formula.endsWith(cases.formulaCase.expectedFormulaSuffix));
});

test('non-tag IF conditions, ALL/ANY combinators, NOT negation, and chance % format cleanly', () =>
{
    for (const entry of cases.conditionCases)
    {
        const rendered = TextFromEffects(withTrigger(entry.overrides));
        if (entry.expectedExact)
        {
            assert.equal(rendered, entry.expectedExact, entry.label);
        }
        if (entry.expectedContains)
        {
            assert.ok(rendered.includes(entry.expectedContains), entry.label);
        }
        if (entry.forbiddenSubstring)
        {
            assert.ok(
                !rendered.toLowerCase().includes(entry.forbiddenSubstring.toLowerCase()),
                entry.label,
            );
        }
    }
});
