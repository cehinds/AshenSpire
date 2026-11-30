// stances.triangle.outcomes: each winning pair's bonus and each losing pair's penalty is data
// (multiplier, flat or stacks), so Studio can reshape the matchups without code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TriangleActionEffect, TriangleEffectAgainstAny } from '../src/model/stanceTriangle.js';
import { profileDamageReceipt } from '../src/engine/gameProfileCombat.js';
import { ApplyMatchupStacks } from '../src/engine/matchupStacks.js';
import { ApplyBlockMatchupStacks } from '../src/engine/actions.js';
import { SimpleCombatRegistries, SimpleCombatFight } from './helpers/simple-combat.mjs';

const PROBE = JSON.parse(
  readFileSync(new URL('./fixtures/simple-combat-matchup-outcomes.json', import.meta.url), 'utf8'),
);
const HIT = PROBE.hit;

function withOutcomes(fight, outcomes)
{
  const stances = fight.gameProfile.modules.stances;
  return {
    ...fight,
    gameProfile: {
      ...fight.gameProfile,
      modules: {
        ...fight.gameProfile.modules,
        stances: {
          ...stances,
          triangle: {
            ...stances.triangle,
            outcomes,
          },
        },
      },
    },
  };
}

function strikeInto(fight, defending)
{
  const target = {
    ...fight.enemies[0],
    block: 0,
    combatStance: {
      maneuver: defending,
      camp: 'physical',
      range: 'melee',
    },
  };
  const card = { ...fight.registries.cards.get(HIT.card) };
  return profileDamageReceipt(fight, fight.player, target, HIT.base, card);
}

test('outcomes: every pair resolves to its bonus, its penalty or nothing', () =>
{
  for (const row of PROBE.effectCases)
  {
    assert.deepEqual(TriangleActionEffect(PROBE.rules, row.acting, row.opposing), row.expected, row.$note);
  }
});

test('outcomes: a flat winner bonus adds to the hit', () =>
{
  const fight = SimpleCombatFight(SimpleCombatRegistries());
  const { outcomes, defending, addsOverPlain } = HIT.flatCase;
  // The same flat outcome at 0 is the plain hit with no matchup change.
  const zeroAmounts = Object.fromEntries(Object.keys(outcomes.bonusAmount).map(key => [key, 0]));
  const zero = {
    ...outcomes,
    bonusAmount: zeroAmounts,
  };
  const plain = strikeInto(withOutcomes(fight, zero), defending).amount;
  const shaped = strikeInto(withOutcomes(fight, outcomes), defending).amount;
  assert.equal(shaped, plain + addsOverPlain);
});

test('outcomes: a loser penalty multiplier cuts the losing hit', () =>
{
  const fight = SimpleCombatFight(SimpleCombatRegistries());
  const { outcomes, defending, share } = HIT.penaltyCase;
  const plain = strikeInto(withOutcomes(fight, {}), defending).amount;
  const cut = strikeInto(withOutcomes(fight, outcomes), defending).amount;
  assert.equal(cut, Math.floor(plain * share));
});

test('outcomes: a stacks bonus rides the receipt and lands on the winner', () =>
{
  const fight = SimpleCombatFight(SimpleCombatRegistries());
  const { outcomes, defending, status, stacks } = HIT.stacksCase;
  const shaped = withOutcomes(fight, outcomes);
  const receipt = strikeInto(shaped, defending);
  assert.deepEqual(receipt.matchupStacks, { status, amount: stacks });
  const before = fight.player.statuses?.[status]?.stacks || 0;
  ApplyMatchupStacks(shaped, fight.player, receipt.matchupStacks);
  assert.equal(fight.player.statuses[status].stacks, before + stacks);
});

test('outcomes: an amount a row leaves out changes nothing', () =>
{
  const rules = {
    ...PROBE.rules,
    ...PROBE.partialRules,
  };
  for (const row of PROBE.partialCases)
  {
    assert.deepEqual(TriangleActionEffect(rules, row.acting, row.opposing), row.expected, row.$note);
  }
});

test('outcomes: against several stances the win counts first, in any order', () =>
{
  const any = PROBE.anyCase;
  const rules = {
    ...PROBE.rules,
    ...any.rules,
  };
  for (const order of any.orders)
  {
    assert.deepEqual(TriangleEffectAgainstAny(rules, any.acting, order), any.expected, any.$note);
  }
});

test('outcomes: a Block stacks bonus lands once per play across its Block effects', () =>
{
  const probe = PROBE.blockPlayCase;
  const fight = withOutcomes(SimpleCombatFight(SimpleCombatRegistries()), probe.outcomes);
  const card = { ...fight.registries.cards.get(probe.card) };
  const group = {};
  const before = fight.player.statuses?.[probe.status]?.stacks || 0;
  for (let effectIndex = 0; effectIndex < 2; effectIndex += 1)
  {
    const action = {
      source: fight.player,
      card,
      meta: { expansionGroup: group },
    };
    ApplyBlockMatchupStacks(fight, action, probe.gained);
  }
  assert.equal(fight.player.statuses[probe.status].stacks, before + probe.stacks, probe.$note);
});
