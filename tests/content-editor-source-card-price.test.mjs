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
import { ResolveChargedCostFields } from '../tools/score-studio/contentEditor/chargedCostField.js';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import {
    FieldForCard,
    FormulaPrice,
    IsFormulaPriced,
    RefusesEdit,
    ShownValueForCard,
} from '../tools/score-studio/contentEditor/formulaPrice.js';
import { ChargedCosts } from '../tools/score-studio/contentEditor/gamePrice.js';
import { registries } from '../tools/score-studio/studio/studioCore.js';
import { EDITOR_CONFIG, ExpandedSections } from './helpers/content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-source-card-price.json', import.meta.url),
    TEXT_ENCODING,
));
const SECTIONS = await ExpandedSections();
const CARD_FILE = 'cards.json';

function readRepoJson(path)
{
    return JSON.parse(readFileSync(join(REPO_ROOT, path), TEXT_ENCODING));
}

// The section's fields as the form resolves them: a chargedCost field gets the charged path.
function resolvedFields(section)
{
    const fields = EDITOR_CONFIG.fieldSets[section.fieldSet];
    const charged = fields.find((field) => field.chargedCost);
    return charged
        ? ResolveChargedCostFields(fields, readRepoJson(charged.chargedCost.file))
        : fields;
}

function sourceCard({ section: sectionId, cardId })
{
    const section = SECTIONS.find((candidate) => candidate.id === sectionId);
    const cards = readRepoJson(section.file);
    const card = cards.find((candidate) => candidate[section.keyField] === cardId);
    return {
        card,
        fields: resolvedFields(section),
        pricing: section.formulaPricing,
    };
}

// What the engine charges to play the card in the section's reference fight.
function charged(card, pricing)
{
    return ChargedCosts(card, pricing.referenceFight);
}

function fieldAt(fields, path)
{
    return fields.find((field) => field.path === path);
}

// Runs the edit the form's input runs: the field as the form draws it for this card.
function applyField({ card, fields, pricing }, path, value)
{
    const section = {
        config: {
            formulaPricing: pricing,
        },
        selected: {
            file: CARD_FILE,
            fields,
            Read: () => card,
        },
        store: {
            MarkChanged: () => {},
        },
        AfterChange: () => {},
        RenderForm: () => {},
        FocusField: () => {},
    };
    const drawn = FieldForCard(fieldAt(fields, path), card, pricing);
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

test('typing an SP on a formula-priced source card pins it, and the game charges that SP', () =>
{
    const edit = sourceCard(FIXTURE.formulaCard);
    const { card, fields, pricing } = edit;
    const spField = fieldAt(fields, FIXTURE.spField);
    assert.equal(IsFormulaPriced(card), true);
    const drawn = FieldForCard(spField, card, pricing);
    assert.equal(drawn.label, spField.formulaPrice.label);
    const before = charged(card, pricing);
    assert.equal(ShownValueForCard(drawn, card, pricing), before.stamina);
    applyField(edit, FIXTURE.spField, FIXTURE.typedSp);
    assert.equal(card[FIXTURE.priceField], pricing.pin.value);
    assert.equal(card.staminaCost, FIXTURE.typedSp);
    assert.equal(card.cost, FIXTURE.typedSp);
    assert.equal(card.manaCost, before.mana);
    assert.deepEqual(schemaErrors(card), []);
    assert.equal(charged(card, pricing).stamina, FIXTURE.typedSp);
    assert.equal(FieldForCard(spField, card, pricing).label, spField.label);
});

test('setting Price back to formula unpins the card and restores the formula price', () =>
{
    const edit = sourceCard(FIXTURE.formulaCard);
    const { card, fields, pricing } = edit;
    const spField = fieldAt(fields, FIXTURE.spField);
    const formulaPrice = FormulaPrice(card, spField, pricing);
    const authoredCost = card[FIXTURE.authoredCostField];
    applyField(edit, FIXTURE.spField, FIXTURE.typedSp);
    applyField(edit, FIXTURE.priceField, undefined);
    assert.equal(card[FIXTURE.authoredCostField], authoredCost);
    assert.equal(FIXTURE.priceField in card, false);
    assert.equal(FIXTURE.spField in card, false);
    assert.equal(IsFormulaPriced(card), true);
    assert.equal(charged(card, pricing).stamina, formulaPrice);
});

test('typing an SP on a fixed source card writes both cost keys and keeps it fixed', () =>
{
    const edit = sourceCard(FIXTURE.fixedCard);
    const { card, fields, pricing } = edit;
    const spField = fieldAt(fields, FIXTURE.spField);
    const rule = card[FIXTURE.priceField];
    assert.equal(FieldForCard(spField, card, pricing), spField);
    applyField(edit, FIXTURE.spField, FIXTURE.typedSp);
    assert.equal(card.staminaCost, FIXTURE.typedSp);
    assert.equal(card.cost, FIXTURE.typedSp);
    assert.equal(card[FIXTURE.priceField], rule);
});

test('the Mana field of a formula-priced card shows the Mana the game charges', () =>
{
    const { card, fields, pricing } = sourceCard(FIXTURE.formulaCard);
    const manaField = fieldAt(fields, FIXTURE.manaField);
    const drawn = FieldForCard(manaField, card, pricing);
    assert.equal(drawn.label, manaField.formulaPrice.label);
    assert.equal(ShownValueForCard(drawn, card, pricing), charged(card, pricing).mana);
});

// Runs the section's after-edit step with one formula price control and stub panes.
function afterChange({ card, fields, pricing }, input)
{
    const section = {
        config: {
            formulaPricing: pricing,
        },
        priceControls: [
            {
                field: FieldForCard(fieldAt(fields, FIXTURE.spField), card, pricing),
                input,
            },
        ],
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
    const edit = sourceCard(FIXTURE.formulaCard);
    const input = {
        value: String(charged(edit.card, edit.pricing).stamina),
    };
    const before = input.value;
    zeroEffects(edit.card);
    afterChange(edit, input);
    assert.equal(input.value, String(charged(edit.card, edit.pricing).stamina));
    assert.notEqual(input.value, before);
});

test('a card a lesson recipe reprices shows the SP the game charges, not a raw formula', () =>
{
    const { card, fields, pricing } = sourceCard(FIXTURE.lessonCard);
    const drawn = FieldForCard(fieldAt(fields, FIXTURE.spField), card, pricing);
    const resolved = resolveCard(registries, { cardId: card.id }).cost;
    assert.equal(ShownValueForCard(drawn, card, pricing), resolved);
});

test('pricing a card leaves its rows editable, so a second keyword edit still works', () =>
{
    const edit = sourceCard(FIXTURE.keywordCard);
    const { card, fields, pricing } = edit;
    const keywordsField = fieldAt(fields, FIXTURE.keywordsField);
    const [first, second] = FIXTURE.addedKeywords;
    charged(card, pricing);
    applyField(edit, keywordsField.path, [
        ...card.keywords,
        first,
    ]);
    charged(card, pricing);
    card.keywords.push(second);
    card.effects[0].amount += 1;
    charged(card, pricing);
    assert.equal(Object.isFrozen(card.keywords), false);
    assert.equal(Object.isFrozen(card.effects[0]), false);
    assert.deepEqual(card.keywords.slice(-2), FIXTURE.addedKeywords);
});

test('a row the JSON view replaces is priced against the shown row, not reverted', () =>
{
    const { card, pricing } = sourceCard(FIXTURE.formulaCard);
    const before = charged(card, pricing).stamina;
    const replaced = structuredClone(card);
    zeroEffects(replaced);
    const after = charged(replaced, pricing).stamina;
    assert.notEqual(after, before);
    assert.equal(after, FIXTURE.zeroedFormulaSp);
});

test('a card its ability grades price shows the charged costs and refuses any price edit', () =>
{
    const edit = sourceCard(FIXTURE.gradedCard);
    const { card, fields, pricing } = edit;
    const before = structuredClone(card);
    const costs = charged(card, pricing);
    for (const path of [FIXTURE.spField, FIXTURE.manaField, FIXTURE.priceField])
    {
        const drawn = FieldForCard(fieldAt(fields, path), card, pricing);
        assert.equal(RefusesEdit(drawn), true, path);
        assert.ok(drawn.hint.includes(pricing.gradedBy.file), drawn.hint);
    }
    const manaDrawn = FieldForCard(fieldAt(fields, FIXTURE.manaField), card, pricing);
    assert.equal(ShownValueForCard(manaDrawn, card, pricing), costs.mana);
    const priceDrawn = FieldForCard(fieldAt(fields, FIXTURE.priceField), card, pricing);
    const composedRule = registries.cards.get(card.id)[FIXTURE.priceField];
    assert.equal(ShownValueForCard(priceDrawn, card, pricing), composedRule);
    applyField(edit, FIXTURE.manaField, FIXTURE.typedMana);
    applyField(edit, FIXTURE.spField, FIXTURE.typedSp);
    applyField(edit, FIXTURE.priceField, pricing.pin.value);
    assert.deepEqual(card, before);
    assert.deepEqual(charged(card, pricing), costs);
});
