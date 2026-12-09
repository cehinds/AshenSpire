import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { GetActiveScoring } from '../src/model/activeScoring.js';
import { ScoreCard } from '../src/model/combatPower.js';
import { CardDefinitionToScoreFace } from '../src/model/cardUpgradeCp.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const registries = createRegistries(contentBundle);
const watch = fixture.cards.find(card => card.id === fixture.watchId);
const plain = structuredClone(watch);
delete plain.triggers;
const TRIGGER_SCALES = [
    0,
    1,
    2,
];

function scoreWith(card, triggerScale)
{
    const scoring = GetActiveScoring();
    const scaled = {
        ...scoring,
        cardModel: {
            ...scoring.cardModel,
            triggerScale,
        },
    };
    const face = CardDefinitionToScoreFace(card, {
        scoring: scaled,
        registries,
    });
    return ScoreCard(face, scaled).raw;
}

test('the shipped weights carry a triggerScale of 1', () =>
{
    assert.equal(GetActiveScoring().cardModel.triggerScale, 1);
});

test('a card trigger raises the card score', () =>
{
    assert.ok(scoreWith(watch, 1) > scoreWith(plain, 1));
});

test('triggerScale 0 prices a trigger at nothing', () =>
{
    assert.equal(scoreWith(watch, 0), scoreWith(plain, 0));
});

test('triggerScale scales the trigger share of the score', () =>
{
    const [zero, one, two] = TRIGGER_SCALES.map(scale => scoreWith(watch, scale));
    assert.ok(Math.abs((two - zero) - (one - zero) * 2) < 0.05, `${zero} ${one} ${two}`);
});

test('a formula trigger amount scores the same as the literal it equals', () =>
{
    const withAmount = amount =>
    {
        const card = structuredClone(watch);
        card.triggers[0].do[0].amount = amount;
        return card;
    };
    const literal = scoreWith(withAmount(5), 1);
    const formula = scoreWith(withAmount({ f: 'add', args: [2, 3] }), 1);
    assert.ok(literal > scoreWith(plain, 1));
    assert.equal(formula, literal);
});

test('trigger CP scales with limitPerCombat, limitPerTurn, conditions, and chance', () =>
{
    const withOverrides = (overrides) =>
    {
        const card = structuredClone(watch);
        Object.assign(card.triggers[0], overrides);
        return scoreWith(card, 1);
    };
    const unlimited = scoreWith(watch, 1);
    const threePerCombat = withOverrides({ limitPerCombat: 3 });
    const oncePerCombat = withOverrides({ limitPerCombat: 1 });
    const halfChance = withOverrides({ limitPerCombat: 2, chance: 0.5 });
    const fullChance = withOverrides({ limitPerCombat: 2 });
    const conditional = withOverrides({ if: { p: 'firstCardThisTurn' } });
    assert.ok(oncePerCombat < threePerCombat, '1/combat scores lower than 3/combat');
    assert.ok(threePerCombat < unlimited, '3/combat scores lower than unlimited cardPlayed');
    assert.ok(halfChance < fullChance, '50% chance scores lower than 100%');
    assert.ok(conditional < unlimited, 'conditional trigger scores lower than unconditional');
});
