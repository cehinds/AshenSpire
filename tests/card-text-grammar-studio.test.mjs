import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/studioStorageGlobal.mjs';
import './helpers/studioLocationGlobal.mjs';
import './helpers/fixtureChainTag.mjs';
import '../tools/score-studio/studio/naming.js';
import '../tools/score-studio/studio/cardFaceBuild.js';
import { TextFromEffects, TriggerPreviewSentence } from '../tools/score-studio/studio/effectText.js';
import { WordingFiles, WordingFromFiles } from '../tools/score-studio/studio/cardWordingFiles.js';
import { SetCardTextWording, SplitPrefix } from '../src/model/cardTextGrammar.js';
import { balanceCardText } from '../src/model/effectConfig.js';
import { staticCardTokens } from '../src/model/playingCard.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import { CardTextChips, CardTextWords } from '../src/ui/components/cardTextChips.js';
import { TextChipWording } from '../src/model/cardTextTokens.js';
import { StaleTextTokens } from '../tools/score-studio/studio/cardText.js';
import { cardFaceProjection, UNBUDGETED_CLAUSE_KINDS } from '../src/model/cardFaceProjection.js';
import { AutoTextApplies } from '../tools/score-studio/studio/cardEdit.js';
import fixture from './fixtures/card-text-grammar-cards.json' with { type: 'json' };
import eventsFile from '../games/ashenspire/rules/vocab/events.json' with { type: 'json' };

const [
    firstTitle,
    secondTitle,
    thirdTitle,
    fourthTitle,
    fifthTitle,
    sixthTitle,
    seventhTitle,
    eighthTitle,
    ninthTitle,
    tenthTitle,
    eleventhTitle,
    twelfthTitle,
    thirteenthTitle,
    fourteenthTitle,
    fifteenthTitle,
    sixteenthTitle,
] = fixture.titles;

const FIRST = 0;

function cardFor(entry)
{
    const block = { ...fixture.block, amount: entry.amount ?? fixture.block.amount };
    const triggers = entry.trigger
        ? [{ ...entry.trigger, do: [block] }]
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

function shownText(card)
{
    const filled = FillTemplate(TextFromEffects(card), staticCardTokens(card));

    return CardTextWords(filled);
}

function chainCard(entry)
{
    const { chain } = fixture;
    const condition = entry.stance
        ? { ...chain.trigger.if, value: chain.stance }
        : chain.trigger.if;

    return cardFor({
        tags: chain.tags,
        trigger: {
            ...chain.trigger,
            if: condition,
        },
        amount: entry.amount,
    });
}

test(secondTitle, () =>
{
    const grit = cardFor(fixture.cases[0]);
    const sentence = TriggerPreviewSentence(grit, grit.triggers[0]);
    const written = FillTemplate(SplitPrefix(TextFromEffects(grit)).rest, staticCardTokens(grit));

    assert.equal(sentence, written);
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
    const [line] = fixture.faceLines;
    const face = cardFaceProjection(fixture.base, { authoredHtml: line.text });
    const body = face.clauses.filter((clause) => !UNBUDGETED_CLAUSE_KINDS.includes(clause.kind));

    assert.deepEqual(body.map((clause) => clause.html), line.clauses);
});

test(sixthTitle, () =>
{
    for (const entry of fixture.chain.rendered)
    {
        assert.equal(shownText(chainCard(entry)), entry.expected, entry.label);
    }
});

test(seventhTitle, () =>
{
    const [entry] = fixture.chain.rendered;
    const card = {
        ...chainCard(entry),
        textTemplate: fixture.chain.typed,
    };

    assert.deepEqual(StaleTextTokens(card), []);
});

function wordingWith(wording)
{
    return {
        ...balanceCardText,
        ...wording,
        reminder: {
            ...balanceCardText.reminder,
            ...wording.reminder,
        },
    };
}

function chainWith(entry, wording)
{
    const card = chainCard(entry);
    try
    {
        SetCardTextWording({ settings: wordingWith(wording) });

        return shownText(card);
    }
    finally
    {
        SetCardTextWording();
    }
}

test(eighthTitle, () =>
{
    const [entry] = fixture.chain.rendered;
    const [plainEntry] = fixture.chain.noReminder;

    assert.equal(chainWith(entry, {}), entry.expected);
    assert.equal(chainWith(entry, fixture.chain.reminderOff), plainEntry.expected);
    assert.equal(chainWith(entry, fixture.chain.reminderOffByType), plainEntry.expected);
    assert.ok(TextFromEffects(chainCard(entry)).includes(fixture.chain.blockToken));
});

test(ninthTitle, () =>
{
    const [, line] = fixture.faceLines;
    const face = cardFaceProjection(fixture.base, { authoredHtml: line.text });
    const kinds = face.clauses.map((clause) => clause.kind);

    assert.deepEqual(kinds, fixture.chain.faceKinds);
    assert.equal(face.clauses[0].html, line.keyword);
    assert.deepEqual(face.clauses.at(-1).html, line.reminders[0]);
    assert.deepEqual(
        face.clauses.filter((clause) => clause.kind === fixture.chain.effectKind).map((clause) => clause.html),
        line.clauses,
    );
});

test(tenthTitle, () =>
{
    const { settings } = WordingFiles;
    const keyed = {
        path: [settings.path, settings.key].join(fixture.chain.keyedSeparator),
        text: JSON.stringify(fixture.chain.reminderOff),
    };

    assert.deepEqual(WordingFromFiles([keyed]), { settings: fixture.chain.reminderOff });
});

test(eleventhTitle, () =>
{
    const { chain } = fixture;
    const wording = {
        keywordLine: {
            ...balanceCardText.keywordLine,
            foldPlacement: chain.abilityPlacement,
        },
    };

    for (const entry of chain.abilityLine)
    {
        assert.equal(chainWith(entry, wording), entry.expected, entry.label);
    }
    const { blockBreak } = balanceCardText.keywordLine;
    try
    {
        SetCardTextWording({ settings: { ...balanceCardText, ...wording } });
        const text = TextFromEffects(chainCard(chain.abilityLine[0]));
        const keywordLine = text.slice(FIRST, text.indexOf(blockBreak) + blockBreak.length);

        assert.equal(SplitPrefix(text).prefix, keywordLine);
    }
    finally
    {
        SetCardTextWording();
    }
});

test(twelfthTitle, () =>
{
    const [, line] = fixture.faceLines;
    const face = cardFaceProjection(fixture.base, { authoredHtml: line.text });
    const keywords = face.clauses.filter((clause) => clause.kind === fixture.chain.keywordKind);

    assert.equal(keywords.length, 1);
    for (const token of fixture.chain.keywordTokens)
    {
        assert.ok(keywords[0].html.includes(token), token);
    }
});

function faceKindsUnder(line, fill)
{
    try
    {
        SetCardTextWording({ settings: wordingWith(fill) });
        const face = cardFaceProjection(fixture.base, { authoredHtml: line.text });

        return face.clauses.map((clause) => clause.kind);
    }
    finally
    {
        SetCardTextWording();
    }
}

test(thirteenthTitle, () =>
{
    const [entry] = fixture.chain.rendered;
    const [plainEntry] = fixture.chain.noReminder;
    const { fill } = fixture.chain;

    assert.equal(chainWith(entry, fill.never), plainEntry.expected);
    assert.equal(chainWith(entry, fill.always), entry.expected);
    assert.equal(chainWith(entry, fill.whenRoom), entry.expected);
});

test(fourteenthTitle, () =>
{
    const [, short, long] = fixture.faceLines;
    const { fill } = fixture.chain;
    const reminder = fixture.chain.faceKinds.at(-1);

    assert.ok(faceKindsUnder(short, fill.whenRoom).includes(reminder));
    assert.ok(!faceKindsUnder(long, fill.whenRoom).includes(reminder));
    assert.ok(faceKindsUnder(long, fill.always).includes(reminder));
    assert.ok(!faceKindsUnder(short, fill.never).includes(reminder));
    assert.ok(!faceKindsUnder(short, fill.tight).includes(reminder));
});

test(fifteenthTitle, () =>
{
    const { glyphMarker, stanceToken } = fixture.chain;
    const { keywordChipLook } = TextChipWording();

    assert.ok(CardTextChips(stanceToken).includes(glyphMarker));
    assert.ok(!CardTextChips(stanceToken, keywordChipLook).includes(glyphMarker));
});

test(sixteenthTitle, () =>
{
    const { wrap, faceKinds } = fixture.chain;
    const [, short] = fixture.faceLines;
    const { blockBreak } = balanceCardText.keywordLine;
    const reminder = faceKinds.at(-1);
    const keyword = wrap.keywordTokens.join(wrap.separator);
    const [, , reminderLine] = short.text.split(blockBreak);
    const text = [keyword, wrap.ability, reminderLine].join(blockBreak);
    const wording = { keywordLine: { ...balanceCardText.keywordLine, separator: wrap.separator } };
    try
    {
        SetCardTextWording({ settings: wordingWith(wording) });
        const face = cardFaceProjection(fixture.base, { authoredHtml: text });
        const kinds = face.clauses.map((clause) => clause.kind);

        assert.equal(face.clauses[0].html, keyword);
        assert.equal(kinds.filter((kind) => kind === fixture.chain.keywordKind).length, 1);
        assert.ok(keyword.length > balanceCardText.reminder.charsPerLine);
        assert.ok(!kinds.includes(reminder));
    }
    finally
    {
        SetCardTextWording();
    }
    assert.ok(faceKindsUnder(short, {}).includes(reminder));
});
