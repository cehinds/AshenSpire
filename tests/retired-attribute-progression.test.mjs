// Progression code reads a character's attributes by role from config, never by a retired id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attributeRules } from '../src/content/generated/attributeRules.js';
import { ActiveAttributeIds, AttributeHeir, AttributeShortLabel } from '../src/model/attributeCatalog.js';
import { ashenBlightBonuses } from '../src/model/ashenBlight.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { rollAbilityOffer } from '../src/model/abilityOffers.js';
import { createRng } from '../src/engine/rng.js';
import { identificationChance } from '../src/model/enemyIntentKnowledge.js';
import { snapshotEnemyKnowledgeRules } from '../src/model/enemyKnowledgeRules.js';
import { fixCoreRules } from '../src/model/fixCoreMechanics.js';
import { attributePointGains } from '../src/model/attributePointPreview.js';
import { perceptionRollReceipt } from '../src/model/rollReceipts.js';
import { resolveGearItem } from '../engine/kernel/gameConfig.js';
import { proposalTargetRules } from '../src/model/proposalStatusRules.js';
import { hiddenIntentChance } from '../src/model/combatIntentVisibility.js';
import fixture from './fixtures/retired-attribute-progression.json' with { type: 'json' };
import PROPOSAL_STATUSES from '../games/ashenspire/packs/base-cards/statuses.json' with { type: 'json' };
import GEAR_DEFAULTS from '../engine/modules/gear/defaults.json' with { type: 'json' };
import GEAR_SCHEMA from '../engine/modules/gear/settings.schema.json' with { type: 'json' };

const { names } = fixture;
const RETIRED_IDS = attributeRules.migrations.flatMap(migration => migration.from);
const [STRENGTH_MIGRATION] = attributeRules.migrations;
const [MARTIAL_SOURCE] = STRENGTH_MIGRATION.from;
const MIND_MIGRATION = attributeRules.migrations
  .find(migration => migration.from.length > fixture.sharedHeirMinimum);
const [WISDOM, INTELLIGENCE] = MIND_MIGRATION.from;
const SPELL_SOURCE = INTELLIGENCE;

const milestoneOwner = path => ({ ashenBlight: { milestones: [{ path, tier: fixture.milestoneTier }] } });

test(names.retiredGone, () =>
{
  const active = ActiveAttributeIds();
  for (const retired of RETIRED_IDS)
  {
    assert.ok(!active.includes(retired), retired);
  }
});

test(names.ashenBlight, () =>
{
  const martial = ashenBlightBonuses(milestoneOwner(fixture.paths.martial)).attributes;
  const spell = ashenBlightBonuses(milestoneOwner(fixture.paths.spell)).attributes;
  assert.equal(martial[AttributeHeir(MARTIAL_SOURCE)], fixture.milestoneTier);
  assert.equal(spell[AttributeHeir(SPELL_SOURCE)], fixture.milestoneTier);
  for (const retired of RETIRED_IDS)
  {
    assert.ok(!(retired in martial), retired);
    assert.ok(!(retired in spell), retired);
  }
  for (const id of Object.keys(martial))
  {
    assert.ok(ActiveAttributeIds().includes(id), id);
  }
});

test(names.abilityOffer, () =>
{
  const registries = createRegistries(contentBundle);
  const run = createRunState({ registries, classId: fixture.classId, seed: fixture.seed });
  run.attributes[AttributeHeir(INTELLIGENCE)] = fixture.snapshotValue;
  const offer = rollAbilityOffer(registries, createRng(fixture.seed), run, {
    skillId: fixture.offerSkill,
    level: fixture.offerLevel,
    offerId: fixture.offerId,
  });
  assert.equal(offer.intelligenceSnapshot, fixture.snapshotValue);
});

test(names.hiddenIntent, () =>
{
  const mind = AttributeHeir(WISDOM);
  const base = hiddenIntentChance({});
  assert.ok(hiddenIntentChance({ [mind]: fixture.attributeStep }) < base);
});

test(names.identification, () =>
{
  const rules = snapshotEnemyKnowledgeRules();
  const mind = AttributeHeir(WISDOM);
  assert.ok(identificationChance(rules, { [mind]: fixture.identificationValue }) > identificationChance(rules, {}));
});

test(names.proposalPerception, () =>
{
  const mind = AttributeHeir(WISDOM);
  const target = { id: fixture.targetId, statuses: { [fixture.veilStatus]: { stacks: fixture.veilStacks } } };
  const chanceFor = attributes => proposalTargetRules({
    actor: { id: fixture.actorId, attributes },
    target,
    rules: PROPOSAL_STATUSES.rules,
  }).perceptionChance;
  assert.notEqual(chanceFor({ [mind]: fixture.snapshotValue }), chanceFor({}));
});

test(names.pointPreview, () =>
{
  const registries = createRegistries(contentBundle);
  const run = createRunState({ seed: fixture.seed, classId: fixture.classId, registries });
  run.combatExpansionVersion = fixture.expansionVersion;
  const rules = fixCoreRules({ combatExpansionVersion: fixture.expansionVersion, registries });
  run.fixCoreRules = { ...rules, perception: { ...rules.perception, roll: true } };
  const gains = attributePointGains(registries, run, AttributeHeir(WISDOM));
  assert.ok(gains.some(gain => gain.statId === fixture.perceptionStat));
});

test(names.rollReceipt, () =>
{
  const receipt = perceptionRollReceipt(fixture.perceptionEvent);
  const label = AttributeShortLabel(AttributeHeir(WISDOM));
  const [part] = receipt.parts;
  assert.equal(part.label, label);
});

test(names.gearFallback, () =>
{
  const settings = structuredClone(GEAR_DEFAULTS);
  settings.pointValues = {};
  settings.weights.global.bonus = {};
  const resolved = resolveGearItem(fixture.gearItem, settings);
  for (const retired of RETIRED_IDS)
  {
    assert.ok(!(retired in resolved.points), retired);
  }
});

test(names.gearSchema, () =>
{
  const named = Object.keys(GEAR_SCHEMA.properties.pointValues.properties);
  for (const retired of RETIRED_IDS)
  {
    assert.ok(!named.includes(retired), retired);
  }
  const liveIds = Object.keys(GEAR_DEFAULTS.pointValues)
    .filter(id => ActiveAttributeIds().includes(id));
  for (const live of liveIds)
  {
    assert.ok(named.includes(live), live);
  }
});
