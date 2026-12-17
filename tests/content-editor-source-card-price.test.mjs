// Source card SP field: it shows the formula price, a typed SP pins it, formula Price unpins it.
// Synthetic cards and field paths come from content-editor-source-card-price.json; rules about the
// composed game card pick a registry row by what it is, never by a real card's id.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ReadRepoText } from './helpers/keyed-repo.mjs';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyActionCosts } from '../src/model/actionCosts.js';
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
import { ChargedCosts, IsGradePriced } from '../tools/score-studio/contentEditor/gamePrice.js';
import { registries } from '../tools/score-studio/studio/studioCore.js';
import { EDITOR_CONFIG, ExpandedSections } from './helpers/content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-source-card-price.json', import.meta.url),
    TEXT_ENCODING,
));
const SECTIONS = await ExpandedSections();
const CARD_FILE = 'cards.json';
const PICKS = FIXTURE.registryPicks;

function readRepoJson(path)
{
    return JSON.parse(ReadRepoText(REPO_ROOT, path));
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

function sectionById(sectionId)
{
    return SECTIONS.find((candidate) => candidate.id === sectionId);
}

function editOf(section, card)
{
    return {
        card,
        fields: resolvedFields(section),
        pricing: section.formulaPricing,
    };
}

// A copy of a synthetic fixture card, edited with its section's fields and pricing.
function sourceCard({ section: sectionId, card })
{
    return editOf(sectionById(sectionId), structuredClone(card));
}

function formulaNotGraded(row, pricing)
{
    return IsFormulaPriced(row) && !IsGradePriced(row, pricing.gradedBy.key);
}

// The cost the formula gives the row alone, with the tags the game joins onto it.
function rawFormulaCost(row)
{
    const composed = registries.cards.get(row.id);
    const tagged = Object.fromEntries(
        FIXTURE.derivedTagKeys
            .map((key) => [
                key,
                composed[key],
            ])
            .filter(([, value]) => value !== undefined),
    );
    return applyActionCosts({
        ...row,
        ...tagged,
    }).cost;
}

// Each pick names what the registry row must be; the row is only read, so baselines stay as shown.
const PICK_RULES = {
    formula: (row, pricing) => formulaNotGraded(row, pricing) && row.effects?.length > 0,
    // The game's cost differs from the raw formula on the row, so only the resolver shows it.
    repriced: (row, pricing) =>
    {
        const resolvedCost = resolveCard(registries, { cardId: row.id }).cost;
        return !IsGradePriced(row, pricing.gradedBy.key)
            && resolvedCost !== rawFormulaCost(row);
    },
    graded: (row, pricing) => IsGradePriced(row, pricing.gradedBy.key),
};

// The first row of the section the game composes into a card the pick describes.
function registryCard({ section: sectionId, pick })
{
    const section = sectionById(sectionId);
    const rows = readRepoJson(section.file).filter((row) => registries.cards.has(row.id));
    const row = rows.find((candidate) => PICK_RULES[pick](candidate, section.formulaPricing));
    assert.ok(row, `${sectionId} has no registry card the "${pick}" pick describes`);
    return editOf(section, row);
}

// A typed cost that can never equal the one the card already shows.
function typedCost(shown)
{
    return shown + FIXTURE.typedCostOffset;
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
    const typedSp = typedCost(before.stamina);
    assert.equal(ShownValueForCard(drawn, card, pricing), before.stamina);
    applyField(edit, FIXTURE.spField, typedSp);
    assert.equal(card[FIXTURE.priceField], pricing.pin.value);
    assert.equal(card.staminaCost, typedSp);
    assert.equal(card.cost, typedSp);
    assert.equal(card.manaCost, before.mana);
    assert.deepEqual(schemaErrors(card), []);
    assert.equal(charged(card, pricing).stamina, typedSp);
    assert.equal(FieldForCard(spField, card, pricing).label, spField.label);
});

test('setting Price back to formula unpins the card and restores the formula price', () =>
{
    const edit = sourceCard(FIXTURE.formulaCard);
    const { card, fields, pricing } = edit;
    const spField = fieldAt(fields, FIXTURE.spField);
    const formulaPrice = FormulaPrice(card, spField, pricing);
    const authoredCost = card[FIXTURE.authoredCostField];
    const typedSp = typedCost(formulaPrice);
    applyField(edit, FIXTURE.spField, typedSp);
    assert.equal(charged(card, pricing).stamina, typedSp);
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
    const typedSp = typedCost(card[FIXTURE.authoredCostField]);
    assert.equal(FieldForCard(spField, card, pricing), spField);
    applyField(edit, FIXTURE.spField, typedSp);
    assert.equal(card.staminaCost, typedSp);
    assert.equal(card.cost, typedSp);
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

// The input starts on a value no price can be, so only a refresh passes, whatever the formula.
test('editing the effects of a formula-priced card refreshes the formula SP it shows', () =>
{
    const edit = sourceCard(FIXTURE.formulaCard);
    const input = {
        value: FIXTURE.staleShownSp,
    };
    charged(edit.card, edit.pricing);
    zeroEffects(edit.card);
    afterChange(edit, input);
    assert.equal(input.value, String(charged(edit.card, edit.pricing).stamina));
});

test('a card a lesson recipe reprices shows the SP the game charges, not a raw formula', () =>
{
    const { card, fields, pricing } = registryCard(PICKS.lessonCard);
    const drawn = FieldForCard(fieldAt(fields, FIXTURE.spField), card, pricing);
    const resolved = resolveCard(registries, { cardId: card.id }).cost;
    assert.equal(ShownValueForCard(drawn, card, pricing), resolved);
});

function assertKeywordEditsStayEditable(edit)
{
    const { card, fields, pricing } = edit;
    const keywordsField = fieldAt(fields, FIXTURE.keywordsField);
    const [first, second] = FIXTURE.addedKeywords;
    charged(card, pricing);
    applyField(edit, keywordsField.path, [
        ...(card.keywords ?? []),
        first,
    ]);
    charged(card, pricing);
    card.keywords.push(second);
    card.effects[0].amount += 1;
    charged(card, pricing);
    assert.equal(Object.isFrozen(card.keywords), false, card.id);
    assert.equal(Object.isFrozen(card.effects[0]), false, card.id);
    assert.deepEqual(card.keywords.slice(-2), FIXTURE.addedKeywords);
}

// Both branches: a card only this editor knows, and a row laid over the game's composed card.
test('pricing a card leaves its rows editable, so a second keyword edit still works', () =>
{
    assertKeywordEditsStayEditable(sourceCard(FIXTURE.keywordCard));
    assertKeywordEditsStayEditable(registryCard(PICKS.formulaCard));
});

// Pins the row at `stamina` the way a typed SP does, keeping the other charged costs.
function pinRow(row, pricing, costs)
{
    row[pricing.pin.path] = pricing.pin.value;
    Object.entries(pricing.keeps).forEach(([path, charge]) =>
    {
        row[path] = costs[charge];
    });
}

// The replaced row pins a price the composed card never charges, so a revert cannot pass.
test('a row the JSON view replaces is priced against the shown row, not reverted', () =>
{
    const { card, pricing } = registryCard(PICKS.formulaCard);
    const before = charged(card, pricing);
    const replaced = structuredClone(card);
    const pinnedSp = typedCost(before.stamina);
    pinRow(replaced, pricing, {
        ...before,
        stamina: pinnedSp,
    });
    assert.equal(charged(replaced, pricing).stamina, pinnedSp);
});

test('a card its ability grades price shows the charged costs and refuses any price edit', () =>
{
    const edit = registryCard(PICKS.gradedCard);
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
    assert.notEqual(card[FIXTURE.priceField], pricing.pin.value, `${card.id} is already pinned`);
    applyField(edit, FIXTURE.manaField, typedCost(costs.mana));
    applyField(edit, FIXTURE.spField, typedCost(costs.stamina));
    applyField(edit, FIXTURE.priceField, pricing.pin.value);
    assert.deepEqual(card, before);
    assert.deepEqual(charged(card, pricing), costs);
});
