import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/studioStorageGlobal.mjs';
import './helpers/studioLocationGlobal.mjs';
import '../tools/score-studio/studio/naming.js';
import '../tools/score-studio/studio/cardFaceBuild.js';
import { TextFromEffects, TriggerPreviewSentence } from '../tools/score-studio/studio/effectText.js';
import { WordingFiles, WordingFromFiles } from '../tools/score-studio/studio/cardWordingFiles.js';
import { SetCardTextWording, SplitPrefix } from '../src/model/cardTextGrammar.js';
import { cardFaceProjection } from '../src/model/cardFaceProjection.js';
import { AutoTextApplies } from '../tools/score-studio/studio/cardEdit.js';
import fixture from './fixtures/card-text-grammar-cards.json' with { type: 'json' };
import eventsFile from '../games/ashenspire/rules/vocab/events.json' with { type: 'json' };

const [
    firstTitle,
    secondTitle,
    thirdTitle,
    fourthTitle,
    fifthTitle,
] = fixture.titles;

function cardFor(entry)
{
    const triggers = entry.trigger
        ? [{ ...entry.trigger, do: [fixture.block] }]
        : undefined;

    return {
        ...fixture.base,
        ...(entry.tags ? { tags: entry.tags } : {}),
        ...(entry.effects ? { effects: entry.effects } : {}),
        ...(triggers ? { triggers } : {}),
    };
}

test(firstTitle, () =>
{
    for (const entry of fixture.cases)
    {
        assert.equal(TextFromEffects(cardFor(entry)), entry.expected, entry.label);
    }
});

test(secondTitle, () =>
{
    const grit = cardFor(fixture.cases[0]);
    const sentence = TriggerPreviewSentence(grit, grit.triggers[0]);

    assert.equal(sentence, SplitPrefix(TextFromEffects(grit)).rest);
});

test(thirdTitle, () =>
{
    const { edit } = fixture;
    const events = structuredClone(eventsFile);
    const entry = events.entries.find((row) => row.id === edit.eventId);
    entry.when = edit.when;
    const grit = cardFor(fixture.cases[0]);
    try
    {
        SetCardTextWording(
            WordingFromFiles([{ path: WordingFiles.events.path, text: JSON.stringify(events) }]),
        );
        assert.equal(TextFromEffects(grit), edit.expected);
    }
    finally
    {
        SetCardTextWording();
    }
    assert.equal(TextFromEffects(grit), fixture.cases[0].expected);
});

test(fourthTitle, () =>
{
    const card = {
        ...cardFor(fixture.cases[0]),
        _autoText: false,
        textTemplate: fixture.override.text,
        customFaceText: true,
    };
    const face = cardFaceProjection(card, { authoredHtml: card.textTemplate });

    assert.equal(AutoTextApplies(card, true), false);
    assert.deepEqual(face.clauses.map((clause) => clause.html), [fixture.override.faceClause]);
});

test(fifthTitle, () =>
{
    for (const line of fixture.faceLines)
    {
        const face = cardFaceProjection(fixture.base, { authoredHtml: line.text });

        assert.deepEqual(face.clauses.map((clause) => clause.html), [line.clause]);
    }
});
