// Both values of each prevention setting, live and in previews: Evade first or prevention first,
// and Invulnerability spending a stack per hit or per action (combatExpansionMatchups.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beginTacticalAction } from '../src/engine/combatMatchups.js';
import { damagePreviewState, previewDamageHits } from '../src/engine/combatDamagePreview.js';
import { CoreRegistries, OpenCoreFight, Planted } from './helpers/corePreventionFight.mjs';

const PLANT = JSON.parse(
  readFileSync(new URL('./fixtures/core-prevention-rules-cases.json', import.meta.url), 'utf8'),
);
const CARRIER = Object.freeze({ combatProfile: PLANT.profileOfHit });
const REGISTRIES = CoreRegistries(PLANT.profile);

function openCase(plantCase)
{
  return OpenCoreFight(REGISTRIES, PLANT, {
    enemyId: PLANT.enemyId,
    enemyStatuses: [
      ...Planted(PLANT.status, plantCase.stacks),
      ...Planted(PLANT.evadeStatus, plantCase.evade),
    ],
    prevention: PLANT.rules[plantCase.rules],
  });
}

function stacksOf(entity, status)
{
  return entity.statuses?.[status]?.stacks ?? 0;
}

function assertSpent(plantCase, holder, label)
{
  const spent = plantCase.stacks - stacksOf(holder, PLANT.status);
  const evadeSpent = plantCase.evade - stacksOf(holder, PLANT.evadeStatus);
  assert.equal(spent, plantCase.stacksSpent, `${label}: Invulnerability stacks spent`);
  assert.equal(evadeSpent, plantCase.evadeSpent, `${label}: Evade stacks spent`);
}

function liveLanded(receipt, hits)
{
  return Array.from({ length: hits }, (_, index) => !receipt.avoided
    && receipt.contactHits?.[index] !== false);
}

function previewLanded(damages)
{
  return damages.map(damage => damage > 0);
}

function wholeActionPreview(combat, enemy, plantCase)
{
  const state = damagePreviewState(combat, enemy);
  const preview = previewDamageHits(
    combat,
    combat.player,
    enemy,
    PLANT.amount,
    [],
    CARRIER,
    plantCase.hits,
    state,
  );
  return {
    state,
    damages: preview.hitDamages,
  };
}

// The Counter forecast prices each hit in its own call on one shared state.
function hitByHitPreview(combat, enemy, plantCase)
{
  const state = damagePreviewState(combat, enemy);
  const damages = Array.from({ length: plantCase.hits }, () => previewDamageHits(
    combat,
    combat.player,
    enemy,
    PLANT.amount,
    [],
    CARRIER,
    1,
    state,
  ).hpLoss);
  return {
    state,
    damages,
  };
}

const PREVIEWS = Object.freeze({
  wholeAction: wholeActionPreview,
  hitByHit: hitByHitPreview,
});

for (const plantCase of PLANT.cases)
{
  test(`Core prevention live: ${plantCase.id}`, () =>
  {
    const combat = openCase(plantCase);
    const enemy = combat.enemies[0];
    const contacts = Array.from({ length: plantCase.hits }, () => ({ amount: PLANT.amount }));
    const receipt = beginTacticalAction(combat, combat.player, enemy, CARRIER, contacts);
    assert.deepEqual(liveLanded(receipt, plantCase.hits), plantCase.landed, 'hits that land');
    assertSpent(plantCase, enemy, 'live');
  });

  for (const [name, preview] of Object.entries(PREVIEWS))
  {
    test(`Core prevention preview (${name}): ${plantCase.id}`, () =>
    {
      const combat = openCase(plantCase);
      const enemy = combat.enemies[0];
      const { state, damages } = preview(combat, enemy, plantCase);
      assert.deepEqual(previewLanded(damages), plantCase.landed, 'hits the preview lands');
      assertSpent(plantCase, state.defender, 'preview');
      const liveStacks = stacksOf(enemy, PLANT.status);
      assert.equal(liveStacks, plantCase.stacks, 'the preview spent a live stack');
    });
  }
}
