import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { attributeRules } from '../src/content/generated/attributeRules.js';
import { createRegistries } from '../src/model/registries.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';
import {
  ActiveAttributeIds,
  AttributeHeir,
  AttributeShortLabel,
  FINESSE_CHANNEL,
  MAGIC_CHANNEL,
  PHYSICAL_CHANNEL,
  PrimaryChannelAttribute,
  RETIRED_STRENGTH,
} from '../src/model/attributeCatalog.js';
import { precisionStatMix, effectiveEvasion } from '../src/engine/stanceHit.js';
import { evadeRollPreview } from '../src/engine/combatAvoidance.js';
import { ApplyElementReceipt, ElementAttribute } from '../src/engine/elementIdentity.js';
import { playerWeightClass } from '../src/model/combatWeight.js';
import { gameProfileEnemyRatings } from '../src/model/gameProfileEnemy.js';
import { deriveEquipmentCombatProfile } from '../src/model/equipmentCombatProfile.js';
import { ROW_SEPARATOR, enemyAttributeSummary } from '../src/ui/screens/combat.js';
import { ruleVocab } from '../src/content/generated/ruleVocab.js';
import { executeAction } from '../src/engine/actions.js';
import { profileHandSize } from '../src/engine/gameProfileCombat.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { legacyRolls } from './legacyHitRules.mjs';

const profile = resolveGameProfile({ formatVersion: 1, core: 'ashen.core@2.0.0', modules: {} });
const registries = bindGameProfileRegistries(
  createRegistries(applyGameProfileToContent(contentBundle, profile)),
  profile,
);
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const SEED = 511;
const UNLOCKS = { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } };
const RETIRED_IDS = attributeRules.migrations.flatMap((migration) => migration.from);
const RETIRED_MIND_ID = attributeRules.migrations.find((migration) => migration.from.length > 1).from[0];
const STALE_VALUE = 50;
const RAISED_VALUE = 60;

const roleAttribute = (channel) => PrimaryChannelAttribute(channel, registries);
const staleSheet = () => Object.fromEntries(RETIRED_IDS.map((id) => [id, STALE_VALUE]));

function liveFight()
{
  const run = createRunState({ registries, classId: CLASS_ID, seed: SEED, profileMeta: UNLOCKS });
  const combat = legacyRolls(createRunCombat({
    registries,
    run,
    rng: createRng(SEED),
    enemyIds: [ENEMY_ID],
  }));
  return { combat, player: combat.player };
}

function withAttributes(attributes)
{
  const { combat, player } = liveFight();
  Object.assign(player, { attributes, statuses: {} });
  return { combat, player };
}

const mix = (attributes) =>
{
  const { combat, player } = withAttributes(attributes);
  return precisionStatMix(combat, player);
};

const evasion = (attributes) =>
{
  const { combat, player } = withAttributes(attributes);
  return effectiveEvasion(combat, player);
};

test('retired attribute ids stay retired in the active list', () =>
{
  const active = ActiveAttributeIds(registries);
  for (const id of RETIRED_IDS)
  {
    assert.equal(active.includes(id), false, id);
  }
});

test('precision stat mix ignores stale retired keys', () =>
{
  assert.equal(mix(staleSheet()), mix({}));
});

test('precision stat mix rises with the role attributes', () =>
{
  for (const channel of [PHYSICAL_CHANNEL, FINESSE_CHANNEL])
  {
    assert.ok(mix({ [roleAttribute(channel)]: RAISED_VALUE }) > mix({}), channel);
  }
  assert.ok(mix({ [AttributeHeir(RETIRED_MIND_ID, registries)]: RAISED_VALUE }) > mix({}));
});

test('effective evasion ignores a stale retired finesse key', () =>
{
  assert.equal(evasion(staleSheet()), evasion({}));
});

const evadeBonus = (attributes) =>
{
  const entity = { id: 'player', attributes, combatEvade: { charges: 1 } };
  return evadeRollPreview({ registries }, entity, {}, 0).bonus;
};

test('evade roll bonus follows the finesse and mind heirs, not retired or magic-channel keys', () =>
{
  assert.equal(evadeBonus(staleSheet()), evadeBonus({}));
  assert.ok(evadeBonus({ [roleAttribute(FINESSE_CHANNEL)]: RAISED_VALUE }) > evadeBonus({}));
  assert.ok(evadeBonus({ [AttributeHeir(RETIRED_MIND_ID, registries)]: RAISED_VALUE }) > evadeBonus({}));
});

const FROST_CARRIER = {
  combatProfile: { camp: 'spell', maneuver: 'casting', range: 'reach', school: 'frost' },
  tags: ['camp:spell', 'school:frost'],
};

function frostChill(attributes)
{
  const { combat, player } = liveFight();
  const target = combat.enemies[0];
  combat.fixCoreRules = { ...combat.fixCoreRules, spellTraditionsVersion: 0 };
  Object.assign(combat.attributes, attributes);
  Object.assign(player.attributes || {}, attributes);
  ApplyElementReceipt(combat, player, target, { amount: 1 }, FROST_CARRIER);
  return target.statuses.chill?.stacks || 0;
}

test('frost chill grows with the mind heir of Intelligence', () =>
{
  const raised = { [AttributeHeir(RETIRED_MIND_ID, registries)]: RAISED_VALUE * 5 };
  assert.ok(frostChill(raised) > frostChill({}));
});

function handSize(attributes)
{
  const { combat } = liveFight();
  combat.gameProfile = structuredClone(combat.gameProfile);
  delete combat.gameProfile.modules.cards.handAttribute;
  combat.attributes = attributes;
  return profileHandSize(combat);
}

test('hand size without a configured attribute follows the heir of Intelligence', () =>
{
  const raised = { [AttributeHeir(RETIRED_MIND_ID, registries)]: RAISED_VALUE };
  assert.ok(handSize(raised) > handSize({}));
});

const DODGE_ROLL = 1;
const DODGE_ACTION_ID = ruleVocab.actions.find((action) => /dodge/i.test(action.id)).id;

function dodgeCheck(attributes)
{
  const player = { id: 'player', kind: 'player', alive: true, statuses: {}, block: 0 };
  const events = [];
  const ctx = {
    registries,
    player,
    attributes,
    rng: { int: () => DODGE_ROLL },
    emit: (type, event) => events.push({ type, ...event }),
    enqueue() {},
  };
  executeAction(ctx, { source: player, effect: { op: DODGE_ACTION_ID }, meta: {} });
  return events.find((event) => event.type === 'dodgeRolled')?.check;
}

test('the dodge roll adds the finesse role attribute', () =>
{
  const raised = { [roleAttribute(FINESSE_CHANNEL)]: RAISED_VALUE * 5 };
  assert.ok(dodgeCheck(raised) > dodgeCheck({}));
});

test('an authored retired attribute id reads its heir through ElementAttribute', () =>
{
  const { combat, player } = withAttributes({});
  const heir = AttributeHeir(RETIRED_MIND_ID, registries);
  player.attributes = { [heir]: RAISED_VALUE };
  assert.equal(ElementAttribute(combat, player, RETIRED_MIND_ID), RAISED_VALUE);
});

const capacityOf = (attributes) => registries.framework.weightClass({
  attributes: { constitution: 0, ...attributes },
  weights: {},
}).capacity;

test('weight capacity grows with the heir of Strength and ignores the retired key', () =>
{
  const heir = AttributeHeir(RETIRED_STRENGTH, registries);
  assert.equal(capacityOf({ ...staleSheet(), [heir]: 0 }), capacityOf({ [heir]: 0 }));
  assert.ok(capacityOf({ [heir]: RAISED_VALUE }) > capacityOf({ [heir]: 0 }));
});

test('a fight with no loadout carries the default capacity score on the heir', () =>
{
  const { combat } = liveFight();
  combat.attributes = {};
  combat.loadout = null;
  const empty = playerWeightClass(combat).capacity;
  combat.attributes = { [AttributeHeir(RETIRED_STRENGTH, registries)]: 0 };
  assert.ok(empty > playerWeightClass(combat).capacity);
});

test('an enemy rates its physical and block channels from the role attributes', () =>
{
  const { combat } = liveFight();
  const [enemy] = combat.enemies;
  const ratings = gameProfileEnemyRatings(combat, enemy);
  const physical = ratings.attributes[roleAttribute(PHYSICAL_CHANNEL)];
  const finesse = ratings.attributes[roleAttribute(FINESSE_CHANNEL)];
  assert.ok(physical > 0 || finesse > 0, 'the enemy sheet carries role attributes');
  assert.ok(ratings.ratings.ar >= physical);
  assert.ok(ratings.ratings.dr >= finesse);
  assert.ok(ratings.ratings.ar + ratings.ratings.dr > 0);
});

const GRIP_RULES = {
  damageTypes: { slash: {} },
  impact: { family: { sword: {} }, grip: { oneHand: {} } },
  dodge: { stamina: { light: 1 } },
};
const GRIP_CONFIG = {
  runeTags: [],
  buildupStatuses: [],
  qualities: { plain: { sockets: 0 } },
  oneHandStrengthMultiplier: 2,
  loadBands: [{ id: 'light', minimum: 0 }],
};
const BASE_REQUIREMENT = 4;
const ENOUGH_FOR_BASE = 5;

function gripFixture(attributes)
{
  const might = AttributeHeir(RETIRED_STRENGTH, registries);
  const sword = {
    instanceId: 'sword-1',
    kind: 'armament',
    itemId: 'greatsword',
    name: 'Greatsword',
    weight: 1,
    value: 1,
    quality: 'plain',
    runes: [],
    family: 'sword',
    nativeHands: 2,
    allowedGrips: ['oneHand', 'twoHand'],
    damageType: 'slash',
    requirements: { [might]: BASE_REQUIREMENT },
  };
  const equipment = {
    items: [sword],
    hands: { mainHand: { instanceId: sword.instanceId, grip: 'oneHand' } },
    attributes,
  };
  return () => deriveEquipmentCombatProfile(equipment, GRIP_RULES, GRIP_CONFIG);
}

test('a one-hand grip scales the requirement on the heir of Strength', () =>
{
  const might = AttributeHeir(RETIRED_STRENGTH, registries);
  assert.throws(gripFixture({ [might]: ENOUGH_FOR_BASE }), /requires/);
  assert.doesNotThrow(gripFixture({ [might]: BASE_REQUIREMENT * 2 }));
});

test('the enemy inspector lists the active attributes with their own points', () =>
{
  const entity = { attributes: {}, ownAttributes: {}, attributeBonuses: {} };
  for (const id of ActiveAttributeIds(registries))
  {
    entity.attributes[id] = RAISED_VALUE;
    entity.ownAttributes[id] = RAISED_VALUE;
  }
  const summary = enemyAttributeSummary(entity, registries);
  assert.equal(summary.split(ROW_SEPARATOR).length, ActiveAttributeIds(registries).length);
  assert.ok(summary.includes(`${AttributeShortLabel(roleAttribute(PHYSICAL_CHANNEL), registries)} ${RAISED_VALUE}`));
});
