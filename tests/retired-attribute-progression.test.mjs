// Progression code reads a character's attributes by role from config, never by a retired id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attributeRules } from '../src/content/generated/attributeRules.js';
import { ActiveAttributeIds, AttributeHeir } from '../src/model/attributeCatalog.js';
import { ashenBlightBonuses } from '../src/model/ashenBlight.js';

const RETIRED_IDS = attributeRules.migrations.flatMap(migration => migration.from);
const MARTIAL_SOURCE = attributeRules.migrations[0].from[0];
const SPELL_SOURCE = attributeRules.migrations.at(-1).from.at(-1);
const MILESTONE_TIER = 2;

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
