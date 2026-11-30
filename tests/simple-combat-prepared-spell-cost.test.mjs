// stances.sameStanceDiscount also gates the Prepared spell SP cut (spellCosts preparedStamina).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SpellCostAdjust } from '../src/engine/spellCosts.js';
import {
  SimpleCombatFixture,
  SimpleCombatRegistries,
  SimpleCombatFight,
} from './helpers/simple-combat.mjs';

const DISCOUNT_OFF = 'sameStanceDiscountOff';
const PREPARED_STANCE = 'prepared';
const SPELL_PROBE = SimpleCombatFixture.preparedSpellProbe;
const PINNED_PROBE = SimpleCombatFixture.pinnedPreparedSpellProbe;
const MANA_AS_WRITTEN = {
  manaAsWritten: true,
};

function leaveRules()
{
}

// The fight's own rule snapshot with one spell cost rule switched on.
function switchOnRule(ruleId)
{
  return (combat) =>
  {
    const spellCosts = combat.fixCoreRules.spellCosts;
    const rules = spellCosts.rules.map((rule) =>
      rule.id === ruleId
        ? {
          ...rule,
          enabled: true,
        }
        : rule
    );
    combat.fixCoreRules = {
      ...combat.fixCoreRules,
      spellCosts: {
        ...spellCosts,
        rules,
      },
    };
  };
}

function preparedPrice(registries, probe = SPELL_PROBE, authored = {}, adjustRules = leaveRules)
{
  const combat = SimpleCombatFight(registries);
  adjustRules(combat);
  const definition = {
    ...registries.cards.get(probe.cardId),
    ...authored,
  };
  combat.player = {
    ...combat.player,
    combatStance:
    {
      maneuver: PREPARED_STANCE,
    },
  };
  return SpellCostAdjust(combat, definition, probe.price);
}

test('stances.sameStanceDiscount on: Prepared cuts a spell\'s SP', () =>
{
  const price = preparedPrice(SimpleCombatRegistries());
  assert.ok(price.stamina < SPELL_PROBE.price.stamina, 'Prepared spell costs less');
});

test('stances.sameStanceDiscount off: Prepared spell pays full SP', () =>
{
  const price = preparedPrice(SimpleCombatRegistries(DISCOUNT_OFF));
  assert.equal(price.stamina, SPELL_PROBE.price.stamina);
});

test('a manaAsWritten spell in Prepared still gets the SP cut and keeps its written MP', () =>
{
  const price = preparedPrice(
    SimpleCombatRegistries(),
    PINNED_PROBE,
    MANA_AS_WRITTEN,
    switchOnRule(PINNED_PROBE.manaRuleId),
  );
  assert.ok(price.stamina < PINNED_PROBE.price.stamina, 'Prepared spell costs less SP');
  assert.equal(price.mana, PINNED_PROBE.price.mana);
});
