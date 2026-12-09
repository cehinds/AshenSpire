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
import { readFileSync } from 'node:fs';
import { proposalTargetRules } from '../src/model/proposalStatusRules.js';
import { hiddenIntentChance } from '../src/model/combatIntentVisibility.js';

const PROPOSAL_STATUSES = JSON.parse(
  readFileSync(new URL('../games/ashenspire/packs/base-cards/statuses.json', import.meta.url)),
);
const GEAR_DEFAULTS = JSON.parse(
  readFileSync(new URL('../engine/modules/gear/defaults.json', import.meta.url)),
);
const GEAR_SCHEMA = JSON.parse(
  readFileSync(new URL('../engine/modules/gear/settings.schema.json', import.meta.url)),
);
const GEAR_ITEM = { id: 'probe', kind: 'weapon', rarity: 'common', tags: [] };
const VEIL_STATUS = 'base.veil';

const EXPANSION_VERSION = 2;
const PERCEPTION_STAT = 'perception';

const RETIRED_IDS = attributeRules.migrations.flatMap(migration => migration.from);
const MARTIAL_SOURCE = attributeRules.migrations[0].from[0];
const MIND_MIGRATION = attributeRules.migrations.at(-1);
const WISDOM = MIND_MIGRATION.from[0];
const INTELLIGENCE = MIND_MIGRATION.from[1];
const SPELL_SOURCE = INTELLIGENCE;
const MILESTONE_TIER = 2;
const SEED = 3;
const SNAPSHOT_VALUE = 20;
const OFFER_SKILL = 'combatManeuvers';
const OFFER_LEVEL = 4;

const milestoneOwner = path => ({ ashenBlight: { milestones: [{ path, tier: MILESTONE_TIER }] } });

test('retired ids are really gone from the active attribute list', () =>
{
  const active = ActiveAttributeIds();
  for (const retired of RETIRED_IDS)
  {
    assert.ok(!active.includes(retired), retired);
  }
});

test('ashen blight milestones add to the live attributes of their role', () =>
{
  const martial = ashenBlightBonuses(milestoneOwner('martial')).attributes;
  const spell = ashenBlightBonuses(milestoneOwner('spell')).attributes;
  assert.equal(martial[AttributeHeir(MARTIAL_SOURCE)], MILESTONE_TIER);
  assert.equal(spell[AttributeHeir(SPELL_SOURCE)], MILESTONE_TIER);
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

test('the ability offer snapshot reads the heir of intelligence', () =>
{
  const registries = createRegistries(contentBundle);
  const run = createRunState({ registries, classId: 'reaver', seed: SEED });
  run.attributes[AttributeHeir(INTELLIGENCE)] = SNAPSHOT_VALUE;
  const offer = rollAbilityOffer(registries, createRng(SEED), run, {
    skillId: OFFER_SKILL,
    level: OFFER_LEVEL,
    offerId: 'retired-attribute',
  });
  assert.equal(offer.intelligenceSnapshot, SNAPSHOT_VALUE);
});

test('hidden intent chance falls with the heir of wisdom and intelligence', () =>
{
  const mind = AttributeHeir(WISDOM);
  const base = hiddenIntentChance({});
  assert.ok(hiddenIntentChance({ [mind]: 1 }) < base);
});

test('identification chance rises with the heir of wisdom and intelligence', () =>
{
  const rules = snapshotEnemyKnowledgeRules();
  const mind = AttributeHeir(WISDOM);
  assert.ok(identificationChance(rules, { [mind]: 3 }) > identificationChance(rules, {}));
});

test('proposal perception counts the heir of wisdom and intelligence', () =>
{
  const mind = AttributeHeir(WISDOM);
  const target = { id: 'target', statuses: { [VEIL_STATUS]: { stacks: 1 } } };
  const chanceFor = attributes => proposalTargetRules({
    actor: { id: 'actor', attributes },
    target,
    rules: PROPOSAL_STATUSES.rules,
  }).perceptionChance;
  assert.notEqual(chanceFor({ [mind]: SNAPSHOT_VALUE }), chanceFor({}));
});

test('the attribute point preview prices Perception on the heir of wisdom', () =>
{
  const registries = createRegistries(contentBundle);
  const run = createRunState({ seed: SEED, classId: 'reaver', registries });
  run.combatExpansionVersion = EXPANSION_VERSION;
  const rules = fixCoreRules({ combatExpansionVersion: EXPANSION_VERSION, registries });
  run.fixCoreRules = { ...rules, perception: { ...rules.perception, roll: true } };
  const gains = attributePointGains(registries, run, AttributeHeir(WISDOM));
  assert.ok(gains.some(gain => gain.statId === PERCEPTION_STAT));
});

test('the perception roll receipt labels its part with the live attribute', () =>
{
  const receipt = perceptionRollReceipt({ roll: 7, dc: 10, wisdom: 2, dcParts: [] });
  const label = AttributeShortLabel(AttributeHeir(WISDOM));
  assert.equal(receipt.parts[0].label, label);
});

test('gear with no attribute list in its settings falls back to no retired id', () =>
{
  const settings = structuredClone(GEAR_DEFAULTS);
  settings.pointValues = {};
  settings.weights.global.bonus = {};
  const resolved = resolveGearItem(GEAR_ITEM, settings);
  for (const retired of RETIRED_IDS)
  {
    assert.ok(!(retired in resolved.points), retired);
  }
});

test('the gear settings schema names live attribute point values only', () =>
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
