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
import { dispatch } from '../src/engine/combat.js';
import { BreakStanceOnHit } from '../src/engine/combatMatchups.js';
import { stanceRatingBonus } from '../src/model/stanceRules.js';
import { inPreparedStance } from '../src/model/focusMana.js';
import { GearConditionState } from '../src/model/gearEffects.js';
import { applyCombatDisplayReceipt } from '../src/ui/models/CombatDisplayReceiptModel.js';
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

function untaggedFight()
{
  return withTriangle(fightFor(PROBE.override), PROBE.untagged);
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

// Bundle settings deep-merge, so an override cannot remove a key: tests patch the fight instead.
function withTriangle(fight, changes)
{
  const stances = fight.gameProfile.modules.stances;
  const triangle = {
    ...stances.triangle,
    ...Object.fromEntries(rows(changes)),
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
  const untagged = unitAfter(untaggedFight(), PROBE.counterCard).combatStance;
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
  const untagged = untaggedFight();
  for (const [cardId, expected] of rows(PROBE.untaggedRows))
  {
    assert.equal(HeldStance(null, card(untagged, cardId), untagged), expected, cardId);
  }
});

test('2b: every Core card reads the same bonus row under triangle tags as under maneuvers', () =>
{
  const triangle = fightFor(PROBE.override);
  const maneuvers = fightFor(PROBE.maneuversOverride);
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
  assert.equal(HoldsManeuver(untaggedFight(), held, COUNTER), false);
  assert.equal(HoldsManeuver(fightFor(PROBE.maneuversOverride), { maneuver: COUNTER }, COUNTER), true);
});

test('2b: the same-stance cut compares triangle stances', () =>
{
  const fight = fightFor(PROBE.override);
  const unit = unitAfter(fight, PROBE.counterCard);
  assert.equal(sameStance(unit, card(fight, PROBE.defendCard), fight), true, 'counter then defend');
  const maneuvers = fightFor(PROBE.maneuversOverride);
  const old = unitAfter(maneuvers, PROBE.counterCard);
  assert.equal(sameStance(old, card(maneuvers, PROBE.defendCard), maneuvers), false);
});

test('2b: the defensive family reads triangle.defensiveFamily', () =>
{
  const base = fightFor(PROBE.override);
  const unit = unitAfter(base, PROBE.defendCard);
  const skill = card(base, PROBE.skillCard);
  assert.equal(defensiveFamily(unit, skill, base), false);
  const wide = withTriangle(base, PROBE.familyCase);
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

test('2b: on the shipped Core triangle a Counter card arms and returns a hit', () =>
{
  const live = PROBE.liveCounter;
  const fight = fightFor();
  Object.assign(fight.player, live.player);
  fight.piles.hand.push({ ...live.handCard });
  dispatch(fight, { type: 'playCard', cardInstanceId: live.handCard.instanceId });
  assert.equal(fight.player.combatStance.tag, COUNTER);
  assert.ok(fight.player.combatCounter?.charges > 0, 'armed');
  dispatch(fight, { type: 'setReactions', enabled: false });
  const start = fight.eventLog.length;
  dispatch(fight, { type: 'endTurn' });
  const returned = fight.eventLog.slice(start).filter(event =>
  {
    return event.type === live.returnEvent && event.cardId === live.handCard.cardId;
  });
  assert.ok(returned.some(event => event.hpLoss > 0), live.$note);
});

test('2b: stance breaks read the Counter tag, not the Defend stance it plays', () =>
{
  const fight = fightFor();
  const breaks = PROBE.breakCase;
  const hit = (profile) =>
  {
    const target = {
      ...fight.enemies[0],
      hp: 50,
      combatStance: unitAfter(fight, PROBE.counterCard).combatStance,
    };
    const options = {
      blockBefore: breaks.blockBefore,
      incoming: breaks.incoming,
      silent: true,
    };
    return BreakStanceOnHit(fight, fight.player, target, { combatProfile: profile }, options);
  };
  assert.equal(hit(breaks.sweepProfile)?.from, COUNTER, breaks.$note);
  assert.equal(hit(breaks.smashProfile), null, breaks.$note);
});

test('2b: casting gear still reads a Prepared-tagged triangle row', () =>
{
  const fight = fightFor();
  const gear = PROBE.castingGearCase;
  const unit = {
    ...unitAfter(fight, gear.card),
    itemProps: gear.itemProps,
  };
  assert.equal(unit.combatStance.tag, 'prepared');
  const subject = {
    ...fight,
    combatExpansionVersion: 2,
  };
  assert.ok(stanceRatingBonus(subject, unit, gear.rating) >= gear.bonus, gear.$note);
});

test('2b: weapon-Poise mitigation reads the Counter tag like the old Counter stance', () =>
{
  const probe = PROBE.poiseCase;
  const hit = (fight) =>
  {
    const target = {
      ...fight.enemies[0],
      block: 0,
      persistentPoise: { value: probe.poise, max: probe.poise },
      combatStance: unitAfter(fight, PROBE.counterCard).combatStance,
    };
    const strike = card(fight, probe.card);
    const receipt = profileDamageReceipt(fight, fight.player, target, probe.base, strike);
    return [receipt.hpLoss, receipt.poiseMitigated];
  };
  const triangle = hit(fightFor());
  assert.deepEqual(triangle, hit(fightFor(PROBE.maneuversOverride)), probe.$note);
});

test('2b: a Prepared-tagged row counts as the Prepared stance for spell costs', () =>
{
  const fight = fightFor();
  const unit = unitAfter(fight, PROBE.preparedCase.card);
  assert.equal(inPreparedStance(unit, fight), true, PROBE.preparedCase.$note);
  assert.equal(inPreparedStance(unit), false, 'without the fight the triangle row is not read');
});

test('2b: playback copies the stance tag and clears it on null', () =>
{
  const probe = PROBE.receiptCase;
  const entities = {
    player: {
      combatStance: { ...probe.held },
    },
  };
  applyCombatDisplayReceipt(entities, probe.tagged);
  assert.equal(entities.player.combatStance.tag, probe.tagged.tag);
  applyCombatDisplayReceipt(entities, probe.cleared);
  assert.equal(entities.player.combatStance.tag, undefined, probe.$note);
});

test('2b: gear stance conditions read the Counter tag (end@stance:counter)', () =>
{
  const fight = fightFor();
  const unit = unitAfter(fight, PROBE.counterCard);
  assert.equal(GearConditionState(unit, null, fight).stance, COUNTER);
  assert.equal(GearConditionState(unit).stance, 'defend', 'without the fight the row reads its stance');
});
