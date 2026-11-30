// Source card SP field: it shows the formula price, a typed SP pins it, formula Price unpins it.
// The cards, the typed SP and the field paths come from content-editor-source-card-price.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SCHEMAS } from '../src/model/schemas.js';
import { resolveCard } from '../src/model/registries.js';
import { walkSchema } from '../src/model/validate/schemaWalk.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import {
    FieldForCard,
    FormulaPrice,
    IsFormulaPriced,
    ShownValueForCard,
} from '../tools/score-studio/contentEditor/formulaPrice.js';
import { registries } from '../tools/score-studio/studio/studioCore.js';
import { EDITOR_CONFIG, ExpandedSections } from './helpers/content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-source-card-price.json', import.meta.url),
    TEXT_ENCODING,
));
const SECTIONS = await ExpandedSections();
const CARD_FILE = 'cards.json';

function sourceCard({ section: sectionId, cardId })
{
    const section = SECTIONS.find((candidate) => candidate.id === sectionId);
    const cards = JSON.parse(readFileSync(join(REPO_ROOT, section.file), TEXT_ENCODING));
    const card = cards.find((candidate) => candidate[section.keyField] === cardId);
    return {
        card,
        fields: EDITOR_CONFIG.fieldSets[section.fieldSet],
    };
}

function fieldAt(fields, path)
{
    return fields.find((field) => field.path === path);
}

// Runs the edit the form's input runs: the field as the form draws it for this card.
function applyField(card, fields, path, value)
{
    const section = {
        selected: {
            file: CARD_FILE,
            fields,
            Read: () => card,
        },
        store: {
            MarkChanged: () =>
            {},
        },
        AfterChange: () =>
        {},
        RenderForm: () =>
        {},
        FocusField: () =>
        {},
    };
    const drawn = FieldForCard(fieldAt(fields, path), card);
    ContentSection.prototype.ApplyField.call(section, drawn, value);
}

function schemaErrors(card)
{
    const errors = [];
    const anyId = {
        has: () => true,
    };
    walkSchema(card, SCHEMAS.card, card.id, {
        err: (path, message) => errors.push(`${path}: ${message}`),
        ids: new Proxy({}, { get: () => anyId }),
        nodeIds: anyId,
        tagIds: anyId,
        skillIds: anyId,
    });
    return errors;
}

// The card the game resolves when `card` replaces the shipped row of the same id.
function chargedCard(card)
{
    const shipped = registries.cards.get(card.id);
    const edited = {
        ...shipped,
        ...card,
    };
    const withEdit = {
        ...registries,
        cards: {
            ...registries.cards,
            get: (id) =>
                id === card.id
                    ? edited
                    : registries.cards.get(id),
        },
    };
    return resolveCard(withEdit, { cardId: card.id });
}

test('typing an SP on a formula-priced source card pins it, and the game charges that SP', () =>
{
    const { card, fields } = sourceCard(FIXTURE.formulaCard);
    const spField = fieldAt(fields, FIXTURE.spField);
    assert.equal(IsFormulaPriced(card), true);
    const drawn = FieldForCard(spField, card);
    assert.equal(drawn.label, spField.formulaPrice.label);
    assert.equal(ShownValueForCard(drawn, card), chargedCard(card).cost);
    applyField(card, fields, FIXTURE.spField, FIXTURE.typedSp);
    assert.equal(card[FIXTURE.priceField], spField.formulaPrice.pin.value);
    assert.equal(card.staminaCost, FIXTURE.typedSp);
    assert.equal(card.cost, FIXTURE.typedSp);
    assert.deepEqual(schemaErrors(card), []);
    const charged = chargedCard(card);
    assert.equal(charged.cost, FIXTURE.typedSp);
    assert.equal(charged.staminaCost, FIXTURE.typedSp);
    assert.equal(FieldForCard(spField, card).label, spField.label);
});

test('setting Price back to formula unpins the card and restores the formula price', () =>
{
    const { card, fields } = sourceCard(FIXTURE.formulaCard);
    const formulaPrice = FormulaPrice(card);
    const authoredCost = card[FIXTURE.authoredCostField];
    applyField(card, fields, FIXTURE.spField, FIXTURE.typedSp);
    applyField(card, fields, FIXTURE.priceField, undefined);
    assert.equal(card[FIXTURE.authoredCostField], authoredCost);
    assert.equal(FIXTURE.priceField in card, false);
    assert.equal(FIXTURE.spField in card, false);
    assert.equal(IsFormulaPriced(card), true);
    assert.equal(chargedCard(card).cost, formulaPrice);
});

test('typing an SP on a fixed source card writes both cost keys and keeps it fixed', () =>
{
    const { card, fields } = sourceCard(FIXTURE.fixedCard);
    const spField = fieldAt(fields, FIXTURE.spField);
    const rule = card[FIXTURE.priceField];
    assert.equal(FieldForCard(spField, card), spField);
    applyField(card, fields, FIXTURE.spField, FIXTURE.typedSp);
    assert.equal(card.staminaCost, FIXTURE.typedSp);
    assert.equal(card.cost, FIXTURE.typedSp);
    assert.equal(card[FIXTURE.priceField], rule);
});

// Runs the section's after-edit step with one formula price control and stub panes.
function afterChange(card, controls)
{
    const section = {
        priceControls: controls,
        selected: {
            Read: () => card,
        },
        RunChecks: () => {},
        ShowProblems: () => {},
        list: {
            Update: () => {},
        },
    };
    ContentSection.prototype.AfterChange.call(section);
}

function zeroEffects(card)
{
    for (const effect of card.effects)
    {
        FIXTURE.zeroedEffectKeys.filter((key) => key in effect).forEach((key) =>
        {
            effect[key] = 0;
        });
    }
}

test('editing the effects of a formula-priced card refreshes the formula SP it shows', () =>
{
    const { card } = sourceCard(FIXTURE.formulaCard);
    const control = {
        value: String(FormulaPrice(card)),
    };
    const before = control.value;
    zeroEffects(card);
    afterChange(card, [control]);
    assert.equal(control.value, String(FormulaPrice(card)));
    assert.notEqual(control.value, before);
});

test('a card a lesson recipe reprices shows the SP the game charges, not a raw formula', () =>
{
    const { card, fields } = sourceCard(FIXTURE.lessonCard);
    const drawn = FieldForCard(fieldAt(fields, FIXTURE.spField), card);
    const charged = resolveCard(registries, { cardId: card.id }).cost;
    assert.equal(ShownValueForCard(drawn, card), charged);
});

test('pricing a card leaves its rows editable, so a second keyword edit still works', () =>
{
    const { card, fields } = sourceCard(FIXTURE.keywordCard);
    const keywordsField = fieldAt(fields, FIXTURE.keywordsField);
    const [first, second] = FIXTURE.addedKeywords;
    FormulaPrice(card);
    applyField(card, fields, keywordsField.path, [
        ...card.keywords,
        first,
    ]);
    FormulaPrice(card);
    card.keywords.push(second);
    card.effects[0].amount += 1;
    FormulaPrice(card);
    assert.equal(Object.isFrozen(card.keywords), false);
    assert.equal(Object.isFrozen(card.effects[0]), false);
    assert.deepEqual(card.keywords.slice(-2), FIXTURE.addedKeywords);
});

test('a row the JSON view replaces is priced against the shown row, not reverted', () =>
{
    const { card } = sourceCard(FIXTURE.formulaCard);
    const before = FormulaPrice(card);
    const replaced = structuredClone(card);
    zeroEffects(replaced);
    const after = FormulaPrice(replaced);
    assert.notEqual(after, before);
    assert.equal(after, chargedCard(replaced).cost);
});
