import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { TextFromEffects, TriggerPreviewSentence } = await import(
    '../tools/score-studio/studio/effectText.js'
);
const { WordingFromFiles } = await import('../tools/score-studio/studio/cardWordingFiles.js');
const { SetCardTextWording, SplitPrefix } = await import('../src/model/cardTextGrammar.js');
const { cardFaceProjection } = await import('../src/model/cardFaceProjection.js');
const { AutoTextApplies } = await import('../tools/score-studio/studio/cardEdit.js');
const wordingConfig = JSON.parse(
    readFileSync(new URL('../tools/score-studio/studio/cardWordingSync.json', import.meta.url)),
);
const contentConfig = JSON.parse(
    readFileSync(
        new URL('../tools/score-studio/contentEditor/contentEditor.json', import.meta.url),
    ),
);
const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/card-text-grammar-cards.json', import.meta.url)),
);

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

function sectionPath(list)
{
    const id = wordingConfig.sections[list];
    const { file } = contentConfig.sections.find((section) => section.id === id);

    return file.split('#')[0];
}

test('each card reads the way its fixture says', () =>
{
    for (const entry of fixture.cases)
    {
        assert.equal(TextFromEffects(cardFor(entry)), entry.expected, entry.label);
    }
});

test('the trigger editor sentence is the card text without its prefix', () =>
{
    const grit = cardFor(fixture.cases[0]);
    const sentence = TriggerPreviewSentence(grit, grit.triggers[0]);

    assert.equal(sentence, SplitPrefix(TextFromEffects(grit)).rest);
});

test('editing a phrase in the Event wording section changes the generated text', () =>
{
    const { edit } = fixture;
    const path = sectionPath(edit.file);
    const events = JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
    const entry = events.entries.find((row) => row.id === edit.eventId);
    entry.when = edit.when;
    const grit = cardFor(fixture.cases[0]);
    try
    {
        SetCardTextWording(WordingFromFiles([{ path, text: JSON.stringify(events) }]));
        assert.equal(TextFromEffects(grit), edit.expected);
    }
    finally
    {
        SetCardTextWording();
    }
    assert.equal(TextFromEffects(grit), fixture.cases[0].expected);
});

test('a card with its own text keeps it and the face prints it', () =>
{
    const card = {
        ...cardFor(fixture.cases[0]),
        _autoText: false,
        textTemplate: fixture.override.text,
        customFaceText: true,
    };
    const face = cardFaceProjection(card, { authoredHtml: card.textTemplate });

    assert.equal(AutoTextApplies(card, true), false);
    assert.deepEqual(
        face.clauses.map((clause) => clause.html),
        [fixture.override.text.replace(/\.$/, '')],
    );
});
