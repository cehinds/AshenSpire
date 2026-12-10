// Counter stacks behave like a tag the holder carries: counter.answerInAnyStance lets them answer in any stance,
// counter.armFromTag lets a counter:<mode> tagged card arm them, counter.answerAttackTags picks the attacks they answer.
import test from 'node:test';
import { readFileSync } from 'node:fs';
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
import { validateFixCoreRules } from '../src/model/fixCoreMechanics.js';
import { fixCoreMechanics as shipped } from '../src/content/generated/fixCoreMechanics.js';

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
const TAGGED_CARD_ID = 'core.strike';
const MELEE_COUNTER_TAG = 'counter:melee';
const registries = bindGameProfileRegistries(
  createRegistries(applyGameProfileToContent(contentBundle, profile)),
  profile,
);

// The fight's game cards with one non-Counter attack card carrying a counter:melee tag.
function tagCardForCounter(combat)
{
  const content = combat.gameProfile.content;
  const cards = content.cards.map(card => card.id === TAGGED_CARD_ID
    ? { ...card, tags: [...card.tags, MELEE_COUNTER_TAG] }
    : card);
  combat.gameProfile = {
    ...combat.gameProfile,
    content: { ...content, cards },
  };
}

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

test('riposte then core.strike, with answerInAnyStance, lets the held stacks answer the slash', () =>
{
  const { combat, stacksBefore, events } = riposteThenStrike({ answerInAnyStance: true });
  assert.notEqual(combat.player.combatStance?.maneuver, 'counter');
  assert.ok(stacksBefore > 0, 'riposte left Counter stacks');
  assert.ok(triggered(events), 'the Counter answers outside the Counter stance');
  assert.ok(stacksSpent(events), 'the answered hit spends a stack');
});

test('riposte then core.strike with answerInAnyStance false keeps the Counter-stance rule', () =>
{
  const { stacksBefore, events } = riposteThenStrike({ answerInAnyStance: false });
  assert.ok(stacksBefore > 0);
  assert.ok(!triggered(events), 'no Counter outside the Counter stance');
});

const NO_ATTACK_ANSWER = {
  all: true,
  except: ['maneuver:attack'],
  only: [],
};

test('shipped config: riposte then core.strike answers the slash', () =>
{
  const { events } = riposteThenStrike({});
  assert.ok(triggered(events));
});

test('shipped config: riposte then core.strike ignores an excluded attack tag', () =>
{
  const { events } = riposteThenStrike({ answerAttackTags: NO_ATTACK_ANSWER });
  assert.ok(!triggered(events));
});

function taggedStrike(counterRules)
{
  const combat = liveFight(counterRules);
  tagCardForCounter(combat);
  const played = playCard(combat, 't', TAGGED_CARD_ID);
  const stacks = combat.player.counterStacks || 0;
  return {
    combat,
    played,
    stacks,
    events: endTurnEvents(combat),
  };
}

const RIPOSTE_ID = 'riposte';
const BOTH_FLAGS_ON = {
  armFromTag: true,
  answerInAnyStance: true,
};

function counterAfterRiposte(tagStrike)
{
  const combat = liveFight(BOTH_FLAGS_ON);
  if (tagStrike)
  {
    tagCardForCounter(combat);
  }
  playCard(combat, 'r', RIPOSTE_ID);
  const stacksAfterRiposte = combat.player.counterStacks || 0;
  playCard(combat, 's', TAGGED_CARD_ID);
  const stacks = combat.player.counterStacks || 0;
  const hit = endTurnEvents(combat).find(event => event.type === TRIGGER_EVENT);
  return {
    stacksAfterRiposte,
    stacks,
    hit,
  };
}

test('a counter-tagged strike after Riposte keeps Riposte’s Counter and adds its stacks', () =>
{
  const untagged = counterAfterRiposte(false);
  const tagged = counterAfterRiposte(true);
  const payloadOf = hit => hit.combatProfile.counterPayload;
  assert.equal(untagged.hit.cardId, RIPOSTE_ID);
  assert.ok(tagged.stacks > tagged.stacksAfterRiposte, 'the tag card adds its stacks');
  assert.equal(tagged.hit.cardId, RIPOSTE_ID, 'the armed Riposte answers, not the tag card');
  assert.deepEqual(payloadOf(tagged.hit), payloadOf(untagged.hit), 'Riposte’s payload survives');
  assert.equal(tagged.hit.counterBase, untagged.hit.counterBase);
});

test('armFromTag: a counter:melee tagged attack grants stacks and its Counter answers the slash', () =>
{
  const { combat, played, stacks, events } = taggedStrike({
    armFromTag: true,
    answerInAnyStance: true,
  });
  assert.ok(stacks > 0, 'the tag grants Counter stacks');
  assert.ok(played.some(event => event.type === 'damageDealt' && event.targetId !== 'player'), 'the strike still hits');
  assert.notEqual(combat.player.combatStance?.maneuver, 'counter', 'arming keeps the card stance');
  assert.ok(triggered(events), 'the tag-armed Counter answers');
});

test('without armFromTag a counter:melee tagged attack arms nothing', () =>
{
  const { stacks, events } = taggedStrike({
    answerInAnyStance: true,
    armFromTag: false,
  });
  assert.equal(stacks, 0);
  assert.ok(!triggered(events));
});

const attackTagCases = [
  { rule: NO_ATTACK_ANSWER, answers: false },
  { rule: { all: false, except: [], only: ['maneuver:attack'] }, answers: true },
  { rule: { all: false, except: [], only: ['camp:spell'] }, answers: false },
  { rule: { all: true, except: [], only: [] }, answers: true },
];

for (const { rule, answers } of attackTagCases)
{
  test(`answerAttackTags ${JSON.stringify(rule)} ${answers ? 'answers' : 'ignores'} the slash`, () =>
  {
    const combat = liveFight({ answerAttackTags: rule });
    playCard(combat, 'r', 'riposte');
    assert.equal(triggered(endTurnEvents(combat)), answers);
  });
}

const invalidCounterKeys = [
  { answerInAnyStance: 'yes' },
  { armFromTag: 1 },
  { answerAttackTags: { all: 'true', except: [], only: [] } },
  { answerAttackTags: { all: true, except: [1], only: [] } },
  { answerAttackTags: { all: true, except: [] } },
  { tagCounterCamps: { melee: 2 } },
];

const COUNTER_TAG_KEYS = [
  'answerInAnyStance',
  'armFromTag',
  'answerAttackTags',
  'tagCounterCamps',
];
const authoredCounter = JSON.parse(readFileSync(
  new URL('../games/ashenspire/content/fixCoreMechanics.json', import.meta.url),
  'utf8',
)).counter;

test('the shipped counter keys validate and match the authored JSON', () =>
{
  assert.doesNotThrow(() => validateFixCoreRules(shipped));
  for (const key of COUNTER_TAG_KEYS)
  {
    assert.deepEqual(shipped.counter[key], authoredCounter[key], key);
  }
});

for (const bad of invalidCounterKeys)
{
  test(`counter key ${JSON.stringify(bad)} is refused`, () =>
  {
    const rules = {
      ...shipped,
      counter: {
        ...shipped.counter,
        ...bad,
      },
    };
    assert.throws(() => validateFixCoreRules(rules), /counter stacks/);
  });
}
