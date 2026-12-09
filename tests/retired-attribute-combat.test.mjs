import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/retired-attribute-combat.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { attributeRules } from '../src/content/generated/attributeRules.js';
import { createRegistries } from '../src/model/registries.js';
import {
  resolveGameProfile,
  applyGameProfileToContent,
  bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import {
  ActiveAttributeIds,
  AttributeHeir,
  AttributeShortLabel,
  FINESSE_CHANNEL,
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
import { ROW_SEPARATOR, EnemyAttributeSummary } from '../src/ui/screens/combat.js';
import { ruleVocab } from '../src/content/generated/ruleVocab.js';
import { executeAction } from '../src/engine/actions.js';
import { profileHandSize } from '../src/engine/gameProfileCombat.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { legacyRolls } from './legacyHitRules.mjs';

const { names, fight, values, events, patterns, messages, frost, grip, inspector } = fixture;

const profile = resolveGameProfile(fixture.profile);
const registries = bindGameProfileRegistries(
  createRegistries(applyGameProfileToContent(contentBundle, profile)),
  profile,
);
const UNLOCKS = { gameProfileUnlocks: { core: { completedRunIds: fight.completedRunIds } } };
const RETIRED_IDS = attributeRules.migrations.flatMap((migration) => migration.from);
const sharedHeirMigration = attributeRules.migrations.find((migration) => migration.from.length > 1);
const RETIRED_MIND_ID = sharedHeirMigration.from[0];
const DODGE_ACTION_ID = ruleVocab.actions
  .find((action) => action.id.toLowerCase().includes(patterns.dodgeAction)).id;

const roleAttribute = (channel) => PrimaryChannelAttribute(channel, registries);
const heirOf = (retiredId) => AttributeHeir(retiredId, registries);
const staleSheet = () => Object.fromEntries(RETIRED_IDS.map((id) => [id, values.stale]));

function liveFight()
{
  const run = createRunState({
    registries,
    classId: fight.classId,
    seed: fight.seed,
    profileMeta: UNLOCKS,
  });
  const combat = legacyRolls(createRunCombat({
    registries,
    run,
    rng: createRng(fight.seed),
    enemyIds: [fight.enemyId],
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

test(names.retiredStay, () =>
{
  const active = ActiveAttributeIds(registries);
  for (const id of RETIRED_IDS)
  {
    assert.equal(active.includes(id), false, id);
  }
});

test(names.mixStale, () =>
{
  assert.equal(mix(staleSheet()), mix({}));
});

test(names.mixRises, () =>
{
  for (const channel of [PHYSICAL_CHANNEL, FINESSE_CHANNEL])
  {
    assert.ok(mix({ [roleAttribute(channel)]: values.raised }) > mix({}), channel);
  }
  assert.ok(mix({ [heirOf(RETIRED_MIND_ID)]: values.raised }) > mix({}));
});

test(names.evasionStale, () =>
{
  assert.equal(evasion(staleSheet()), evasion({}));
});

const evadeBonus = (attributes) =>
{
  const entity = {
    id: fight.playerId,
    attributes,
    combatEvade: { charges: values.charges },
  };
  return evadeRollPreview({ registries }, entity, {}, 0).bonus;
};

test(names.evadeBonus, () =>
{
  assert.equal(evadeBonus(staleSheet()), evadeBonus({}));
  assert.ok(evadeBonus({ [roleAttribute(FINESSE_CHANNEL)]: values.raised }) > evadeBonus({}));
  assert.ok(evadeBonus({ [heirOf(RETIRED_MIND_ID)]: values.raised }) > evadeBonus({}));
});

function frostChill(attributes)
{
  const { combat, player } = liveFight();
  const target = combat.enemies[0];
  combat.fixCoreRules = { ...combat.fixCoreRules, spellTraditionsVersion: 0 };
  Object.assign(combat.attributes, attributes);
  Object.assign(player.attributes || {}, attributes);
  ApplyElementReceipt(combat, player, target, { amount: values.amount }, frost);
  return target.statuses.chill?.stacks || 0;
}

test(names.frostChill, () =>
{
  const raised = { [heirOf(RETIRED_MIND_ID)]: values.raised * values.frostFactor };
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

test(names.handSize, () =>
{
  const raised = { [heirOf(RETIRED_MIND_ID)]: values.raised };
  assert.ok(handSize(raised) > handSize({}));
});

function dodgeCheck(attributes)
{
  const player = {
    id: fight.playerId,
    kind: fight.playerKind,
    alive: true,
    statuses: {},
    block: 0,
  };
  const emitted = [];
  const ctx = {
    registries,
    player,
    attributes,
    rng: { int: () => values.roll },
    emit: (type, event) => emitted.push({ type, ...event }),
    enqueue() {},
  };
  executeAction(ctx, { source: player, effect: { op: DODGE_ACTION_ID }, meta: {} });
  return emitted.find((event) => event.type === events.dodgeRolled)?.check;
}

test(names.dodge, () =>
{
  const raised = { [roleAttribute(FINESSE_CHANNEL)]: values.raised * values.dodgeFactor };
  assert.ok(dodgeCheck(raised) > dodgeCheck({}));
});

test(names.elementAttribute, () =>
{
  const { combat, player } = withAttributes({});
  player.attributes = { [heirOf(RETIRED_MIND_ID)]: values.raised };
  assert.equal(ElementAttribute(combat, player, RETIRED_MIND_ID), values.raised);
});

const capacityOf = (attributes) => registries.framework.weightClass({
  attributes: { constitution: 0, ...attributes },
  weights: {},
}).capacity;

test(names.capacityHeir, () =>
{
  const heir = heirOf(RETIRED_STRENGTH);
  assert.equal(capacityOf({ ...staleSheet(), [heir]: 0 }), capacityOf({ [heir]: 0 }));
  assert.ok(capacityOf({ [heir]: values.raised }) > capacityOf({ [heir]: 0 }));
});

test(names.capacityDefault, () =>
{
  const { combat } = liveFight();
  combat.attributes = {};
  combat.loadout = null;
  const empty = playerWeightClass(combat).capacity;
  combat.attributes = { [heirOf(RETIRED_STRENGTH)]: values.capacityScore };
  assert.ok(empty > playerWeightClass(combat).capacity);
});

test(names.enemyRatings, () =>
{
  const { combat } = liveFight();
  const [enemy] = combat.enemies;
  const ratings = gameProfileEnemyRatings(combat, enemy);
  const physical = ratings.attributes[roleAttribute(PHYSICAL_CHANNEL)];
  const finesse = ratings.attributes[roleAttribute(FINESSE_CHANNEL)];
  assert.ok(physical > 0 || finesse > 0, messages.roleAttributes);
  assert.ok(ratings.ratings.ar >= physical);
  assert.ok(ratings.ratings.dr >= finesse);
  assert.ok(ratings.ratings.ar + ratings.ratings.dr > 0);
});

function gripFixture(attributes)
{
  const sword = {
    ...grip.item,
    requirements: { [heirOf(RETIRED_STRENGTH)]: values.gripBase },
  };
  const equipment = {
    items: [sword],
    hands: { [grip.hand]: { instanceId: sword.instanceId, grip: grip.grip } },
    attributes,
  };
  return () => deriveEquipmentCombatProfile(equipment, grip.rules, grip.config);
}

test(names.gripScale, () =>
{
  const heir = heirOf(RETIRED_STRENGTH);
  assert.throws(gripFixture({ [heir]: values.gripEnough }), new RegExp(patterns.requires));
  assert.doesNotThrow(gripFixture({ [heir]: values.gripBase * values.gripMultiplier }));
});

test(names.inspector, () =>
{
  const entity = { attributes: {}, ownAttributes: {}, attributeBonuses: {} };
  for (const id of ActiveAttributeIds(registries))
  {
    entity.attributes[id] = values.raised;
    entity.ownAttributes[id] = values.raised;
  }
  const summary = EnemyAttributeSummary(entity, registries);
  const physicalLabel = AttributeShortLabel(roleAttribute(PHYSICAL_CHANNEL), registries);
  assert.equal(summary.split(ROW_SEPARATOR).length, ActiveAttributeIds(registries).length);
  assert.ok(summary.includes([physicalLabel, values.raised].join(inspector.labelGlue)));
});
