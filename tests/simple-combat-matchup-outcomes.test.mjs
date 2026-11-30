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
import { PickCardId } from './helpers/card-picks.mjs';
import {
  StanceCast,
  CastPick,
  CastStance,
  CastPairKey,
} from './helpers/triangle-stances.mjs';

const PROBE = JSON.parse(
  readFileSync(new URL('./fixtures/simple-combat-matchup-outcomes.json', import.meta.url), 'utf8'),
);
const HIT = PROBE.hit;

// Fixture outcome tables keyed "role>role", rekeyed to the fight's "stance>stance" pairs.
function castOutcomes(cast, outcomes)
{
  return Object.fromEntries(Object.entries(outcomes).map(([table, pairs]) =>
  {
    const rekeyed = Object.entries(pairs).map(([pair, value]) => [CastPairKey(cast, pair), value]);
    return [table, Object.fromEntries(rekeyed)];
  }));
}

function coreFight()
{
  return SimpleCombatFight(SimpleCombatRegistries());
}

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

// A basic hit into a target holding the stance its fixture role names.
function hitInto(fight, defendingRole)
{
  const target = {
    ...fight.enemies[0],
    block: 0,
    combatStance: {
      maneuver: CastStance(StanceCast(fight), defendingRole),
      camp: 'physical',
      range: 'melee',
    },
  };
  const card = { ...fight.registries.cards.get(PickCardId(fight.registries, HIT.pick)) };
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
  const fight = coreFight();
  const { defending, addsOverPlain } = HIT.flatCase;
  const outcomes = castOutcomes(StanceCast(fight), HIT.flatCase.outcomes);
  // The same flat outcome at 0 is the plain hit with no matchup change.
  const zeroAmounts = Object.fromEntries(Object.keys(outcomes.bonusAmount).map(key => [key, 0]));
  const zero = {
    ...outcomes,
    bonusAmount: zeroAmounts,
  };
  const plain = hitInto(withOutcomes(fight, zero), defending).amount;
  const shaped = hitInto(withOutcomes(fight, outcomes), defending).amount;
  assert.equal(shaped, plain + addsOverPlain);
});

test('outcomes: a loser penalty multiplier cuts the losing hit', () =>
{
  const fight = coreFight();
  const { defending, share } = HIT.penaltyCase;
  const outcomes = castOutcomes(StanceCast(fight), HIT.penaltyCase.outcomes);
  const plain = hitInto(withOutcomes(fight, {}), defending).amount;
  const cut = hitInto(withOutcomes(fight, outcomes), defending).amount;
  assert.equal(cut, Math.floor(plain * share));
});

test('outcomes: a stacks bonus rides the receipt and lands on the winner', () =>
{
  const fight = coreFight();
  const { defending, status, stacks } = HIT.stacksCase;
  const outcomes = castOutcomes(StanceCast(fight), HIT.stacksCase.outcomes);
  const shaped = withOutcomes(fight, outcomes);
  const receipt = hitInto(shaped, defending);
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
  const core = coreFight();
  const cast = StanceCast(core);
  const fight = withOutcomes(core, castOutcomes(cast, probe.outcomes));
  const cardId = PickCardId(fight.registries, CastPick(cast, probe.pick));
  const card = { ...fight.registries.cards.get(cardId) };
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
