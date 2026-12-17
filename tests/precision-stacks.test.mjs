// Core 2 Precision stacks (owner decision, 2026-10-31): Precision = 1 + statMix + stacks; Evasion = 8 + DEX + 2 per Evade stack;
// an offensive stance entry grants exactly 1 stack; stacks lose 1 at the owner's turn start, Persistent stacks exempt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { gameDigest } from '../engine/kernel/gameConfig.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch, previewCard, previewCardHit } from '../src/engine/combat.js';
import { attackHitPreview, resolveAttackHit, previewCardAttackHit, effectiveEvasion, precisionStatMix, precisionEntryGrant } from '../src/engine/stanceHit.js';
import { applyStatus, decayAtTurnStart, decayAtTurnEnd } from '../src/engine/statuses.js';
import { statusInstancePresentation } from '../src/ui/uiContent.js';
import { cardFaceLines } from '../src/model/cardFaceText.js';
import { mechanics } from '../src/framework/data/mechanics.js';
import { FeatureValue, TurnStartStackLosses } from '../src/model/features/featureValues.js';
import { AttributeHeir, AttributeShortLabel, PrimaryChannelAttribute } from '../src/model/attributeCatalog.js';
import { primeAccuracyRolls } from './accuracyFixture.mjs';
import { legacyRolls } from './legacyHitRules.mjs';
import { legacyGearRegistries } from './helpers/legacy-gear.mjs';

const profile = resolveGameProfile({ formatVersion: 1, core: 'ashen.core@2.0.0', modules: {} });
const reg = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);
const savedGear = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/pre-registry-dev-7dff4b03-save.json.gz', import.meta.url)))).gameProfile;
const archivedSettings = structuredClone(legacyGearRegistries(reg).gameProfile);
archivedSettings.modules.gear.statPoints = savedGear.modules.gear.statPoints;
archivedSettings.content.gear = savedGear.content.gear;
delete archivedSettings.hash;
archivedSettings.hash = gameDigest(archivedSettings);
const preGearRegistries = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, archivedSettings)), archivedSettings);
const DEX = PrimaryChannelAttribute('dr', reg);
const STR = PrimaryChannelAttribute('ar', reg);
const MIND = AttributeHeir('wisdom', reg);
const DEX_LABEL = AttributeShortLabel(DEX, reg);
const STR_LABEL = AttributeShortLabel(STR, reg);
const MIND_LABEL = AttributeShortLabel(MIND, reg);
const carrier = { combatProfile: { camp: 'physical', maneuver: 'attack', range: 'melee' } };
const unlocks = { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } };
// Precision and Evasion only price the d20, so these fights carry the rules of one saved before the 2026-11-14 ruling (no hitRoll key).
function live(enemyId = 'wanderingSoldier', registries = reg, classId = 'reaver') {
  const run = createRunState({ registries, classId, seed: 511, profileMeta: unlocks });
  const combat = legacyRolls(createRunCombat({ registries, run, rng: createRng(511), enemyIds: [enemyId] }));
  return { combat, player: combat.player, enemy: combat.enemies[0] };
}
const plain = lines => lines.map(line => line.html.replace(/<[^>]+>/g, ''));

test('accuracy constants live in mechanics.json; the loss lives in precision.json', () =>
{
  const constants = {
    ...mechanics.accuracy,
    note: undefined,
    precisionTooltip: undefined,
    precisionIdleTooltip: undefined,
    evadeLossTooltip: undefined,
    evadeTooltip: undefined,
    evadeIdleTooltip: undefined,
  };
  assert.deepEqual(constants, {
    evasionBase: 8,
    evadePerStack: 2,
    precisionStackValue: 1,
    note: undefined,
    precisionTooltip: undefined,
    precisionIdleTooltip: undefined,
    evadeLossTooltip: undefined,
    evadeTooltip: undefined,
    evadeIdleTooltip: undefined,
  });
  const featureLoss = FeatureValue('precision', 'values.turnStartLoss');
  assert.equal(TurnStartStackLosses().get('precision'), featureLoss);
});

test('Precision = 1 + statMix + stacks and Evasion = 8 + DEX + 2 per Evade stack', () => {
  const { combat, player, enemy } = live();
  Object.assign(player, { attributes: { [DEX]: 2 }, level: 1, statuses: {} });
  Object.assign(enemy, { attributes: { [DEX]: 3 }, statuses: {} });
  assert.equal(precisionStatMix(combat, player), 2);
  for (const stacks of [0, 1, 4]) {
    player.statuses = stacks ? { precision: { stacks } } : {};
    assert.equal(attackHitPreview(combat, player, enemy, carrier).accuracy, 1 + 2 + stacks, `${stacks} stacks`);
  }
  for (const stacks of [0, 1, 3]) {
    enemy.statuses = stacks ? { evade: { stacks } } : {};
    assert.equal(effectiveEvasion(combat, enemy), 8 + 3 + 2 * stacks, `${stacks} Evade`);
  }
  // Need = Evasion - Accuracy; hit on a natural 20 or (not a 1 and d20 >= need).
  player.statuses = { precision: { stacks: 1 } }; enemy.statuses = {};
  const hit = attackHitPreview(combat, player, enemy, carrier);
  assert.equal(hit.need, 11 - 4);
  // The itemised Precision the combat log receipt reads sums to the accuracy.
  assert.deepEqual(hit.precisionParts.map(p => [p.label, p.value]), [['base', 1], ['DEX', 1], ['level', 1], ['stacks', 1]]);
  assert.ok(!hit.precisionParts.some(p => p.label === 'stat mix'), 'the single stat mix line is gone');
  assert.equal(Math.round(hit.precisionParts.reduce((n, p) => n + p.value, 0) * 100) / 100, hit.accuracy);
  assert.equal(hit.hitChance, Math.floor(100 * 14 / 20), 'need 7: d20 7..20 hit');
});

test('an offensive stance entry grants exactly one stack; preview equals live', () => {
  assert.equal(precisionEntryGrant(null, null, 1), 1);
  assert.equal(precisionEntryGrant(null, null, 0), 0);
  const { combat, player, enemy } = live('wanderingSoldier', reg, 'rogue');
  const card = combat.piles.hand.find(row => row.cardId === 'core.strike');
  assert.ok(card);
  const preview = previewCard(combat, card.instanceId, enemy.id), shown = previewCardHit(combat, card.instanceId, enemy.id);
  assert.equal(preview.entryPrecision, 1);
  primeAccuracyRolls(combat);
  dispatch(combat, { type: 'playCard', cardInstanceId: card.instanceId, targetId: enemy.id });
  assert.equal(player.statuses.precision?.stacks, 1, 'live entry grant');
  const actual = combat.eventLog.filter(row => row.type === 'attackHit' || row.type === 'attackMissed').at(-1);
  assert.equal(actual.accuracy, shown.accuracy, 'preview == live accuracy');
  assert.equal(actual.evasion, shown.evasion);
  assert.equal(actual.hitChance, shown.hitChance);
  // The projected-entry preview prices exactly one more stack than the current state.
  delete player.combatStance; player.statuses = {};
  const base = attackHitPreview(combat, player, enemy, carrier).accuracy;
  assert.equal(previewCardAttackHit(combat, player, enemy, carrier).accuracy, base + 1);
});

test('Precision loses 3 per owner turn start (5 -> 2 -> 0, 2 -> 0), floored at 0, once per turn, not at turn end', () => {
  const { combat, player, enemy } = live();
  player.statuses = {}; enemy.statuses = {};
  applyStatus(combat, player, 'precision', 5, player);
  applyStatus(combat, enemy, 'precision', 2, enemy);
  decayAtTurnEnd(combat, player);
  assert.equal(player.statuses.precision.stacks, 5, 'turn end does not decay');
  const seen = [];
  for (let i = 0; i < 2; i++) {
    combat.turn++; decayAtTurnStart(combat, player); decayAtTurnStart(combat, player); // idempotent within a turn
    seen.push(player.statuses.precision?.stacks ?? 0);
  }
  assert.deepEqual(seen, [2, 0]);
  assert.equal(enemy.statuses.precision.stacks, 2, "another owner's boundary does not touch the enemy's stacks");
  decayAtTurnStart(combat, enemy);
  assert.equal(enemy.statuses.precision, undefined, 'enemy Precision 2 -> 0 (floored, never negative)');
});

test('Persistent Precision stacks are exempt from decay', () => {
  const { combat, player } = live();
  applyStatus(combat, player, 'precision', 2, player, { tags: ['trait:persistent'] });
  applyStatus(combat, player, 'precision', 3, player);
  for (let i = 0; i < 6; i++) { combat.turn++; decayAtTurnStart(combat, player); }
  assert.deepEqual(player.statuses.precision, { stacks: 2, persistentStacks: 2 });
});

// Owner, 2026-11-14: Precision does nothing without the roll, so Glimpse, Warding Glance, Steady Guard and Palm Flame no longer grant it;
// Guiding Whisper now regenerates and clears Weak; saved profiles retain their original card definition.
test('current cards no longer print or grant the retired Precision effect', () => {
  for (const id of ['core.glimpse', 'core.wardingGlance', 'core.steadyGuard', 'core.palmFlame', 'core.guidingWhisper']) {
    const def = reg.cards.get(id);
    assert.ok(![...def.effects, ...(def.upgrade?.effects || [])].some(e => e.status === 'precision'), id);
    // The stance-entry grant (Entry: +1 Precision) is a separate rule and is left alone; the authored effect is what was removed.
    assert.ok(!plain(cardFaceLines(def, null, reg)).join(' | ').replace(/(?:, |\. )?Entry:[^|]*/g, '').includes('Precision'), `${id} face`);
  }
});

const REGEN_STATUS = 'regen';
const WEAK_STATUS = 'weak';
const SELF_TARGET = 'self';
const ENEMY_TARGET = 'enemy';
const PLAYED_INSTANCE = 'buff';
const AMPLE_RESOURCE = 10;
const STARTING_WEAK = 2;

function selfStatusEffect(definition, op, status)
{
  return definition.effects.find(effect =>
    effect.op === op
    && effect.status === status
    && effect.target === SELF_TARGET
  );
}

// The plain self-Regen cards: one flat Regen grant and no other self status, so the stacks it
// leaves are exactly the authored ones.
function selfRegenCards(registries)
{
  return registries.cards.all().filter(definition =>
  {
    const selfStatuses = definition.effects.filter(effect =>
      effect.op === 'applyStatus'
      && effect.target === SELF_TARGET
    );
    const grant = selfStatusEffect(definition, 'applyStatus', REGEN_STATUS);
    return selfStatuses.length === 1
      && Number.isFinite(grant?.stacks)
      && !definition.playIf;
  });
}

function playFromHand(combat, definition, enemy)
{
  combat.piles.hand.push({
    cardId: definition.id,
    instanceId: PLAYED_INSTANCE,
    upgraded: false,
  });
  const targetsEnemy = definition.effects.some(effect => effect.target === ENEMY_TARGET);
  const target = targetsEnemy
    ? { targetId: enemy.id }
    : {};
  dispatch(combat, {
    type: 'playCard',
    cardInstanceId: PLAYED_INSTANCE,
    ...target,
  });
}

test('each self-Regen card prints and grants its authored Regen, and the badge shows it', () =>
{
  const cards = selfRegenCards(reg);
  assert.ok(cards.length > 0, 'the Core pack has a self-Regen card');
  for (const definition of cards)
  {
    const id = definition.id;
    const authored = selfStatusEffect(definition, 'applyStatus', REGEN_STATUS).stacks;
    const face = plain(cardFaceLines(definition, null, reg)).join(' | ');
    assert.match(face, new RegExp(`(?:${authored} Regen|Regen ${authored})`), `${id} face`);
    const { combat, player, enemy } = live();
    player.energy = AMPLE_RESOURCE;
    player.stamina = AMPLE_RESOURCE;
    player.mana = AMPLE_RESOURCE;
    player.statuses = { [WEAK_STATUS]: { stacks: STARTING_WEAK } };
    playFromHand(combat, definition, enemy);
    const stacks = player.statuses[REGEN_STATUS]?.stacks;
    assert.equal(stacks, authored, `${id} authored regeneration reaches combat`);
    if (selfStatusEffect(definition, 'removeStatus', WEAK_STATUS))
    {
      assert.equal(player.statuses[WEAK_STATUS], undefined, `${id} clears Weak`);
    }
    const regenStatus = reg.statuses.get(REGEN_STATUS);
    const view = statusInstancePresentation(regenStatus, player.statuses[REGEN_STATUS], combat);
    assert.equal(view.valueText, String(stacks), `${id} badge value`);
    assert.match(view.tooltip, /heal|HP/i);
  }
});

test('hit chances: Reaver vs wanderingSoldier both ways, fellWarden and glassRegent vs the player (no longer 95% everywhere)', () => {
  // Stack-free baseline and after one stance-entry stack (the 1-stack column is what a first attack of the fight prices).
  const table = {};
  for (const id of ['wanderingSoldier', 'fellWarden', 'glassRegent']) {
    // This captured d20 table predates Heavy armour's -1 DEX; all other accuracy/parity fixtures keep current gear.
    const { combat, player, enemy } = live(id, preGearRegistries);
    const row = {};
    for (const stacks of [0, 1]) {
      player.statuses = enemy.statuses = {};
      player.statuses = stacks ? { precision: { stacks } } : {}; enemy.statuses = stacks ? { precision: { stacks } } : {};
      row[stacks] = { playerHits: attackHitPreview(combat, player, enemy, carrier).hitChance, enemyHits: attackHitPreview(combat, enemy, player, carrier).hitChance };
    }
    table[id] = row;
  }
  assert.deepEqual(table, {
    // Re-captured for the level budget (owner, 2026-11-07): enemies carry 5 + level attribute points, none below 1, and no DEX offset.
    // Re-captured 2026-11-17: Core gear grants attribute points (the soldier's gear gives DEX 1 -> 2), and an act-1 boss fights at level 4
    // (the Fell Warden was 3): the player hits both 5% less often, the Warden's unstacked hit rises to 95%; the Glass Regent was already level 4.
    wanderingSoldier: { 0: { playerHits: 70, enemyHits: 75 }, 1: { playerHits: 75, enemyHits: 80 } },
    fellWarden: { 0: { playerHits: 65, enemyHits: 95 }, 1: { playerHits: 70, enemyHits: 95 } },
    glassRegent: { 0: { playerHits: 70, enemyHits: 95 }, 1: { playerHits: 75, enemyHits: 95 } },
  });
  assert.ok(table.wanderingSoldier[1].enemyHits < 95, 'a level-1 enemy no longer hits 95%');
});

test('legacy (default contentBundle, no Core 2 profile) is unchanged: linear Precision, old Evasion, no Precision decay', () => {
  const legacyReg = createRegistries(contentBundle);
  const run = createRunState({ registries: legacyReg, classId: 'reaver', seed: 511 });
  const combat = createRunCombat({ registries: legacyReg, run, rng: createRng(511), enemyIds: ['wanderingSoldier'] });
  const { player } = combat, enemy = combat.enemies[0], out = [];
  for (const stacks of [0, 2]) for (const evade of [0, 2]) {
    player.statuses = stacks ? { precision: { stacks } } : {}; enemy.statuses = evade ? { evade: { stacks: evade } } : {};
    const h = attackHitPreview(combat, player, enemy, carrier);
    out.push([stacks, evade, h.accuracy, h.evasion, h.need, h.hitChance]);
  }
  // Captured from origin/dev (6d85a95500) before the Core 2 accuracy change.
  assert.deepEqual(out, [[0, 0, 5, 1, 4, 85], [0, 2, 5, 7, 10, 55], [2, 0, 7, 1, 2, 95], [2, 2, 7, 7, 8, 65]]);
  player.statuses = { precision: { stacks: 3 } };
  decayAtTurnEnd(combat, player); combat.turn = (combat.turn || 0) + 1; decayAtTurnStart(combat, player);
  assert.equal(player.statuses.precision.stacks, 3, 'legacy Precision does not decay');
  const hit = resolveAttackHit(combat, player, enemy, carrier);
  assert.deepEqual([hit.d20, hit.hit, hit.accuracy, hit.evasion, hit.need], [10, true, 8, 7, 7]);
});

test('the receipt itemises the stat mix one stat per line and the lines sum to the total', () => {
  const { combat, player, enemy } = live();
  // STR 5 x0.1 = 0.5, MIND 3 x(0.2 + 0.2) = 1.2, DEX 0 skipped, level 14: 15.7 floors to 15, so rounding is -0.7.
  Object.assign(player, { attributes: { [DEX]: 0, [STR]: 5, [MIND]: 3 }, level: 14, statuses: {} });
  Object.assign(enemy, { attributes: { [DEX]: 3 }, statuses: {} });
  const hit = attackHitPreview(combat, player, enemy, carrier);
  const by = Object.fromEntries(hit.precisionParts.map(p => [p.label, p]));
  assert.equal(by[STR_LABEL].value, 0.5); assert.equal(by[STR_LABEL].note, '5 ×0.1');
  assert.equal(by[MIND_LABEL].value, 1.2); assert.equal(by.level.value, 14);
  assert.ok(!(DEX_LABEL in by), 'a zero stat is skipped');
  assert.equal(by.rounding.value, -0.7);
  assert.ok(!('stat mix' in by));
  const sum = Math.round(hit.precisionParts.reduce((n, p) => n + p.value, 0) * 100) / 100;
  assert.equal(sum, hit.accuracy);
  assert.equal(hit.accuracy, 1 + precisionStatMix(combat, player));
});
