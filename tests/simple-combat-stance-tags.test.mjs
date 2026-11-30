// Simple Combat step 2b (docs/design/SIMPLE-COMBAT-PLAN.md): under stances.ruleset triangle the
// old stances become tags (stances.triangle.tags) that the cuts, Counter, Sweep and Prepared read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setProfileStance, profileDamageReceipt } from '../src/engine/gameProfileCombat.js';
import { HeldStance } from '../src/engine/stanceBenefits.js';
import { sameStance, defensiveFamily, spellChain, stanceOf } from '../src/model/stanceRules.js';
import { HoldsManeuver } from '../src/model/stanceTriangle.js';
import { configuredStance } from '../src/model/profileStance.js';
import { SimpleCombatRegistries, SimpleCombatFight } from './helpers/simple-combat.mjs';

const PROBE = JSON.parse(
  readFileSync(new URL('./fixtures/simple-combat-stance-tags.json', import.meta.url), 'utf8'),
);
const NOTE_KEY = '$note';
const COUNTER = 'counter';
const NEUTRAL = 'neutral';

function rows(table)
{
  return Object.entries(table).filter(([id]) => id !== NOTE_KEY);
}

function fightFor(overrideName)
{
  return SimpleCombatFight(SimpleCombatRegistries(overrideName));
}

function card(fight, cardId)
{
  return { ...fight.registries.cards.get(cardId) };
}

// Plays the card's stance onto a fresh unit and returns that unit.
function unitAfter(fight, cardId)
{
  const unit = {
    kind: 'player',
    statuses: {},
  };
  setProfileStance(fight, unit, card(fight, cardId));
  return unit;
}

function withFamily(fight, family)
{
  const stances = fight.gameProfile.modules.stances;
  const triangle = {
    ...stances.triangle,
    defensiveFamily: family,
  };
  return {
    ...fight,
    gameProfile: {
      ...fight.gameProfile,
      modules: {
        ...fight.gameProfile.modules,
        stances: {
          ...stances,
          triangle,
        },
      },
    },
  };
}

test('2b: a played card keeps its old maneuver as a tag on the held row', () =>
{
  const fight = fightFor(PROBE.override);
  const held = unitAfter(fight, PROBE.counterCard).combatStance;
  assert.equal(held.maneuver, 'defend');
  assert.equal(held.tag, COUNTER);
  const untagged = unitAfter(fightFor(PROBE.untaggedOverride), PROBE.counterCard).combatStance;
  assert.equal(untagged.tag, undefined, 'no triangle.tags, no tag');
});

test('2b: Counter, Sweep and Prepared bonus rows ride the tag', () =>
{
  const fight = fightFor(PROBE.override);
  for (const [cardId, expected] of rows(PROBE.heldRows))
  {
    assert.equal(HeldStance(null, card(fight, cardId), fight), expected, `${cardId} as played`);
    assert.equal(HeldStance(unitAfter(fight, cardId), null, fight), expected, `${cardId} as held`);
  }
  const untagged = fightFor(PROBE.untaggedOverride);
  for (const [cardId, expected] of rows(PROBE.untaggedRows))
  {
    assert.equal(HeldStance(null, card(untagged, cardId), untagged), expected, cardId);
  }
});

test('2b: every Core card reads the same bonus row under triangle tags as under maneuvers', () =>
{
  const triangle = fightFor(PROBE.override);
  const maneuvers = fightFor();
  // A card with no maneuver plays skill under the triangle (step 2a), never neutral.
  const maneuverCards = maneuvers.registries.cards.all()
    .filter(def => configuredStance(def) !== NEUTRAL);
  for (const def of maneuverCards)
  {
    const expected = HeldStance(null, { ...def }, maneuvers);
    assert.equal(HeldStance(null, { ...def }, triangle), expected, def.id);
  }
});

test('2b: the held row holds its old maneuver through the tag', () =>
{
  const tagged = fightFor(PROBE.override);
  const held = unitAfter(tagged, PROBE.counterCard).combatStance;
  assert.equal(HoldsManeuver(tagged, held, COUNTER), true);
  assert.equal(HoldsManeuver(fightFor(PROBE.untaggedOverride), held, COUNTER), false);
  assert.equal(HoldsManeuver(fightFor(), { maneuver: COUNTER }, COUNTER), true);
});

test('2b: the same-stance cut compares triangle stances', () =>
{
  const fight = fightFor(PROBE.override);
  const unit = unitAfter(fight, PROBE.counterCard);
  assert.equal(sameStance(unit, card(fight, PROBE.defendCard), fight), true, 'counter then defend');
  const maneuvers = fightFor();
  const old = unitAfter(maneuvers, PROBE.counterCard);
  assert.equal(sameStance(old, card(maneuvers, PROBE.defendCard), maneuvers), false);
});

test('2b: the defensive family reads triangle.defensiveFamily', () =>
{
  const base = fightFor(PROBE.override);
  const unit = unitAfter(base, PROBE.defendCard);
  const skill = card(base, PROBE.skillCard);
  assert.equal(defensiveFamily(unit, skill, base), false);
  const wide = withFamily(base, PROBE.familyCase.defensiveFamily);
  assert.equal(defensiveFamily(unit, skill, wide), true, PROBE.familyCase.$note);
});

test('2b: a mirrored Spell keeps the spell chain under the triangle', () =>
{
  const fight = fightFor(PROBE.override);
  const mirrored = PROBE.mirroredCarrier;
  assert.equal(stanceOf(mirrored, null, fight).mirrored, true);
  const unit = {
    kind: 'player',
    statuses: {},
  };
  setProfileStance(fight, unit, { ...mirrored });
  assert.equal(spellChain(unit, { ...mirrored }, fight), true);
});

test('2b: a hit on a Counter-tagged defender reports the counter row for its return', () =>
{
  const fight = fightFor(PROBE.override);
  const target = {
    ...fight.enemies[0],
    block: 0,
    combatStance: unitAfter(fight, PROBE.counterCard).combatStance,
  };
  const strike = card(fight, 'strike');
  const receipt = profileDamageReceipt(fight, fight.player, target, PROBE.receiptBase, strike);
  assert.equal(receipt.defenseStance, COUNTER);
  assert.equal(receipt.advantage, false, 'defend is not beaten by attack');
});
