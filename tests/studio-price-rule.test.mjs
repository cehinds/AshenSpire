// The card editor's Price: Set pins the card at the price it shows, Formula hands it back to the
// cost formula, and the price Studio shows is the price the game charges for every core card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import {
    ApplyCostRule,
    ChargedCardCosts,
    ChargedCostReader,
    CostRule,
    CostRuleOf,
    IsPriceFixed,
    NormalizeStudioCosts,
} from '../tools/score-studio/studio/chargedCosts.js';
import { studioCardOverrides } from '../tools/score-studio/studio/studioCore.js';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-cost-pins.json', import.meta.url));
const Case = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

function isFormulaWithMana(card)
{
    const copy = structuredClone(card);
    NormalizeStudioCosts(copy);
    return CostRuleOf(copy) === CostRule.formula && card.manaCost !== undefined;
}

function shownPrice(card)
{
    studioCardOverrides.set(card.id, card);
    try
    {
        return ChargedCardCosts(card.id);
    }
    finally
    {
        studioCardOverrides.delete(card.id);
    }
}

function formulaCard()
{
    const shipped = contentBundle.cards.find(card => card.id === Case.formulaCardId);
    const card = structuredClone(shipped);
    NormalizeStudioCosts(card);
    return card;
}

test('Formula hands the card to the cost formula, Set pins the price it shows', () =>
{
    const card = formulaCard();
    const authored = shownPrice(structuredClone(card));
    ApplyCostRule(card, CostRule.formula, authored);
    assert.equal(CostRuleOf(card), CostRule.formula);
    const byFormula = shownPrice(structuredClone(card));
    ApplyCostRule(card, CostRule.set, byFormula);
    assert.equal(CostRuleOf(card), CostRule.set);
    assert.deepEqual(shownPrice(structuredClone(card)), byFormula, 'Set keeps the price shown');
    ApplyCostRule(card, CostRule.formula, byFormula);
    assert.deepEqual(shownPrice(structuredClone(card)), byFormula, 'Formula prices it the same');
});

test('Set then Formula on a shipped formula-priced card gives the shipped card back', () =>
{
    const shipped = contentBundle.cards.find(isFormulaWithMana);
    assert.notEqual(shipped.manaCost, undefined, 'the card authors a manaCost');
    const card = structuredClone(shipped);
    const shown = shownPrice(structuredClone(card));
    ApplyCostRule(card, CostRule.set, shown, shipped);
    assert.equal(CostRuleOf(card), CostRule.set);
    ApplyCostRule(card, CostRule.formula, shown, shipped);
    assert.deepEqual(card, shipped);
});

test('a curse or status card has its price fixed by its kind', () =>
{
    for (const type of ['curse', 'status'])
    {
        const card = { type, cost: 1 };
        assert.ok(IsPriceFixed(card), type);
        ApplyCostRule(card, CostRule.set, { stamina: 3, mana: 0 });
        assert.deepEqual(card, { type, cost: 1 }, 'the card is left alone');
    }
});

test('every core card: the price Studio shows is the price the game charges', () =>
{
    const profile = Profile.resolveGameProfile(Case.studioProfileId);
    const projected = Profile.applyGameProfileToContent(contentBundle, profile);
    const game = Profile.bindGameProfileRegistries(createRegistries(projected), profile);
    const gamePrice = ChargedCostReader(game);
    for (const card of contentBundle.cards)
    {
        assert.deepEqual(ChargedCardCosts(card.id), gamePrice(card.id), card.id);
    }
});
