// Counter stacks behave like a tag the holder carries: counter.answerInAnyStance lets them answer in any stance,
// counter.armFromTag lets a counter:<mode> tagged card arm them, counter.answerAttackTags picks the attacks they answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
  resolveGameProfile,
  applyGameProfileToContent,
  bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';

const SEED = 511;
const ENEMY_ID = 'wanderingSoldier';
const CLASS_ID = 'reaver';
const TRIGGER_EVENT = 'combatCounterTriggered';
const STACKS_EVENT = 'counterStacksChanged';
const profile = resolveGameProfile({
  formatVersion: 1,
  core: 'ashen.core@2.0.0',
  modules: {},
});
const registries = bindGameProfileRegistries(
  createRegistries(applyGameProfileToContent(contentBundle, profile)),
  profile,
);

function liveFight(counterRules = {})
{
  const run = createRunState({
    registries,
    classId: CLASS_ID,
    seed: SEED,
    profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
  });
  const combat = createRunCombat({
    registries,
    run,
    rng: createRng(SEED),
    enemyIds: [ENEMY_ID],
  });
  combat.fixCoreRules = {
    ...combat.fixCoreRules,
    counter: {
      ...combat.fixCoreRules.counter,
      ...counterRules,
    },
  };
  const enemy = combat.enemies[0];
  delete combat.reactionRules.contactPolicy;
  Object.assign(combat.player, {
    basePrecisionBonus: 1000,
    hp: 9999,
    maxHp: 9999,
    energy: 99,
  });
  Object.assign(enemy, {
    hp: 5000,
    maxHp: 5000,
    statuses: {},
    basePrecisionBonus: 1000,
    plannedMoves: [],
  });
  enemy.intent = {
    ...enemy.intent,
    kind: 'attack',
    moveId: 'slash',
    damage: 8,
    hits: 1,
    combatProfile: {
      camp: 'physical',
      maneuver: 'attack',
      damageType: 'slashing',
      range: 'melee',
      targeting: 'single',
      traits: [],
      stanceTrigger: false,
    },
  };
  dispatch(combat, { type: 'setReactions', enabled: false });
  return combat;
}

function playCard(combat, instanceId, cardId, extra = {})
{
  combat.piles.hand.push({ instanceId, cardId, ...extra });
  const from = combat.eventLog.length;
  dispatch(combat, { type: 'playCard', cardInstanceId: instanceId });
  return combat.eventLog.slice(from);
}

function endTurnEvents(combat)
{
  const from = combat.eventLog.length;
  dispatch(combat, { type: 'endTurn' });
  return combat.eventLog.slice(from);
}

const triggered = events => events.some(event => event.type === TRIGGER_EVENT);
const stacksSpent = events => events.some(event => event.type === STACKS_EVENT && event.consumed);

function riposteThenStrike(counterRules)
{
  const combat = liveFight(counterRules);
  playCard(combat, 'r', 'riposte');
  playCard(combat, 's', 'core.strike');
  const stacksBefore = combat.player.counterStacks || 0;
  return {
    combat,
    stacksBefore,
    events: endTurnEvents(combat),
  };
}

test('riposte then core.strike: answerInAnyStance lets the held stacks answer the slash', () =>
{
  const { combat, stacksBefore, events } = riposteThenStrike({ answerInAnyStance: true });
  assert.notEqual(combat.player.combatStance?.maneuver, 'counter');
  assert.ok(stacksBefore > 0, 'riposte left Counter stacks');
  assert.ok(triggered(events), 'the Counter answers outside the Counter stance');
  assert.ok(stacksSpent(events), 'the answered hit spends a stack');
});

for (const rules of [{ answerInAnyStance: false }, {}])
{
  test(`riposte then core.strike under ${JSON.stringify(rules)} keeps the Counter-stance rule`, () =>
  {
    const { stacksBefore, events } = riposteThenStrike(rules);
    assert.ok(stacksBefore > 0);
    assert.ok(!triggered(events), 'no Counter outside the Counter stance');
  });
}
