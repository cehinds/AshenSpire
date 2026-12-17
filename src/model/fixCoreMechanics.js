import { rangePolicyProblems } from './combatEngagement.js';
import { DefaultAttributeIds } from './attributeIds.js';
// Browser-safe rules adapter. Authored JSON is compiled by content-build; no
// combat state, RNG or rounding is owned by this module.
import { ActiveAttributeIds, PrimaryChannelAttribute } from './attributeCatalog.js';
import { fixCoreMechanics as defaults } from '../content/generated/fixCoreMechanics.js';
import { fixCoreProtection } from '../content/generated/fixCoreProtection.js';
import { compileBindings, evaluateModifiers, queryBinding, parameterDefaults } from './mechanicsKernel.js';
import { tFull } from './strings.js';
import { FeatureCoreStatusParts, FeatureValue } from './features/featureValues.js';
import { FillTemplate } from './textTemplate.js';
import { ValidateSpellCostRules } from './spellCostRules.js';
import { featureCatalog } from '../content/generated/featureCatalog.js';
import {
  StackPoolPart,
  StackPoolPoints,
  StackPoolRulesPerStack,
  StackPoolSwitchedOn,
} from './features/stackPool.js';

const STAGGERED_FEATURE_ID = 'staggered';
const STAGGERED_COMBAT_PART = 'parts.combat';
export const WARD_STATUS_ID = 'ward';
const CORE_STATUS_PARTS = FeatureCoreStatusParts();
// Saved fights may still carry the retired Poise keys, so they are allowed but read by nothing.
const WARD_RULE_KEYS = new Set([
  'enabled',
  'poisePerStack',
  'hpPerStack',
  'routing',
  'decayPerTurn',
  'breaksAtZeroPoise',
]);
const WARD_WHOLE_NUMBER_KEYS = [
  'poisePerStack',
  'hpPerStack',
  'decayPerTurn',
];
const WARD_RULES_ERROR_HEAD = 'FixCore ward requires {enabled:boolean, hpPerStack?:whole number, ';
const WARD_RULES_ERROR_TAIL = ', decayPerTurn?:whole number, breaksAtZeroPoise?:boolean}';

const mechanics = new Map(fixCoreProtection);
const behaviorTags = new Set(fixCoreProtection.map(([, row]) => row.manifest.tag));

const families = ['stance','accuracy','perception','statuses','actionCosts'];
export function fixCoreModuleParameters(rules = defaults) {
  return { ...rules.protectionParameters, ...Object.fromEntries(families.map(id => [`combat.${id}`,
    id === 'actionCosts' ? {enemyHealBlockCost:rules.enemyHealBlockCost} : rules[id]])) };
}
// Owner, 2026-10-18: Ward code stays; `ward.enabled: false` in fixCoreMechanics.json switches it off. Missing = on.
// Owner, 2026-10-18 (D13/D4, ruling 20:09): Poise loses what it absorbed (the damage it prevented) plus any extra Poise damage the hit carries;
// a Poise break puts the owner in the Staggered stance (-staminaLoss SP, +vulnerableStacks Vulnerable that only
// extends duration). Missing blocks (saves from before this ruling) fall back to these defaults.
export const FIXCORE_POISE_DEFAULTS = Object.freeze({ drain: 'prevented' });
export const FIXCORE_WEAPON_POISE_DEFAULTS = Object.freeze({
  defaultWeaponPoise: 2,
  enemyWeaponPoise: 1,
  weaponTypePoiseMultiplier: Object.freeze({ sceptre: 1.2, bow: 1.2, staff: 1.2 }),
  smashPoiseMultiplier: 1.25,
  smashVsGuardingPoiseMultiplier: 2,
  mitigationStances: Object.freeze(['counter', 'prepared', 'smash']),
  mitigationPoiseFraction: 0.5,
  mitigationDrainDamageFraction: 0.5,
  mitigationDrainFlat: 1,
});
const FIXCORE_POISE_KEYS = new Set([
  'drain', 'breakRule', 'brokenDamageMultiplier', 'breakStatusStacks',
  'weaponPoiseEnabled', 'defaultWeaponPoise', 'enemyWeaponPoise', 'weaponTypePoiseMultiplier',
  'smashPoiseMultiplier', 'smashVsGuardingPoiseMultiplier', 'mitigationStances',
  'mitigationPoiseFraction', 'mitigationDrainDamageFraction', 'mitigationDrainFlat',
]);
/** The JSON-configured weapon-poise & stance-gated Poise mitigation rules, or null when disabled/absent. */
export function FixCoreWeaponPoiseRules(ctx) {
  if (!fixCoreEnabled(ctx)) return null;
  const poise = rawRules(ctx).poise;
  if (poise?.weaponPoiseEnabled !== true) return null;
  return {
    ...FIXCORE_WEAPON_POISE_DEFAULTS,
    ...poise,
    weaponTypePoiseMultiplier: poise.weaponTypePoiseMultiplier ?? FIXCORE_WEAPON_POISE_DEFAULTS.weaponTypePoiseMultiplier,
    mitigationStances: poise.mitigationStances ?? FIXCORE_WEAPON_POISE_DEFAULTS.mitigationStances,
  };
}
/** Exact Poise pool points removed by a damage receipt (accounts for separate mitigation cost when configured). */
export function ReceiptPoiseLoss(receipt) {
  if (!receipt) return 0;
  const base = receipt.poiseMitigationCost !== undefined ? (receipt.poiseMitigationCost || 0) : (receipt.poiseMitigated || 0);
  return Math.max(0, base + (receipt.poiseDrain || 0) - (receipt.poiseSpared || 0));
}
// A fight saved without a staggered block reads the Staggered feature's own combat values.
export const FIXCORE_STAGGERED_DEFAULTS = Object.freeze({ ...FeatureValue(STAGGERED_FEATURE_ID, STAGGERED_COMBAT_PART) });
// Owner, 2026-10-19: Counter return = floor(returnFraction x incoming damage), Poise = floor(poiseFraction x return); with advantage
// the return gains floor(advantageIncomingFraction x incoming), Poise uses advantagePoiseFraction and the owner gains
// floor(advantageBlockFraction x incoming) Block. Enemy-turn reactions in an already matching stance cost handCostDiscount less SP (floor 0).
export const FIXCORE_COUNTER_DEFAULTS = Object.freeze({ returnFraction: 0.5, poiseFraction: 0.2, advantageIncomingFraction: 0.25, advantagePoiseFraction: 0.5, advantageBlockFraction: 0.25 });
export const FIXCORE_REACTION_DEFAULTS = Object.freeze({ handCostDiscount: 1 });
// Owner, 2026-11-15 (Wave 2 batch 5): Counter acts like Evade. `stackSource: "card"` switches a fight to it: a Counter card grants stacksByCard[id]
// (else stacksPerCard) stacks, +stacksUpgradeBonus when upgraded, each grant clamped to 1..stacksMax; a covered landed hit returns
// floor(incoming x returnPerStack x stacks held) + the card's base damage (+ floor(advantageShare x incoming)) and consumes consumePerHit stacks;
// decayPerTurn stacks fade at the owner's turn start. Stacks held have no cap. A rules object without `stackSource` (a fight saved earlier) keeps
// the Block-as-stacks rule, mechanics.counter.stackFraction and decayPerTurn. Logic: src/engine/counterRule.js, guardStacks.js.
// Owner, 2026-11-17 (theme B): `armedWhileStacks: true` keeps an armed Counter through its owner's turn start while Counter stacks remain (the stacks
// follow the normal decay rule, so the Counter lasts as long as they do); `enemyBadgeStacks` is the Counter badge an enemy Counter move shows, which
// fades by decayPerTurn at the enemy's turn start and loses 1 each time the Counter is used. A fight saved without a key keeps the earlier rule.
const COUNTER_STACK_KEYS = Object.freeze([
  'stackSource',
  'returnPerStack',
  'consumePerHit',
  'decayPerTurn',
  'decayClock',
  'advantageShare',
  'stacksPerCard',
  'stacksUpgradeBonus',
  'stacksMax',
  'stacksByCard',
  'stacksByTag',
  'armedWhileStacks',
  'enemyBadgeStacks',
  'answerInAnyStance',
  'armFromTag',
  'answerAttackTags',
  'tagCounterCamps',
]);
const NOTE_KEY_PREFIX = '$';
const isNoteKey = key => key.startsWith(NOTE_KEY_PREFIX);
/** The Counter-stack rules a fight plays under (the `counter` block with `stackSource: "card"`), or null for the Block-as-stacks rule of an earlier fight. */
export const FixCoreCounterStacks = ctx => fixCoreEnabled(ctx) && rawRules(ctx).counter?.stackSource === 'card' ? rawRules(ctx).counter : null;
/** When Counter stacks fade (owner 2026-11-18): "ownerTurnStart", the start of the holder's own turn, never the end of it. A fight saved without the key fades them at the same clock. */
export const CounterDecayClock = ctx => FixCoreCounterStacks(ctx)?.decayClock ?? 'ownerTurnStart';
/** True when an armed Counter survives its owner's turn start while Counter stacks remain (theme B, 2026-11-17). */
export const CounterArmedWhileStacks = ctx => FixCoreCounterStacks(ctx)?.armedWhileStacks === true;
/** The Counter badge stacks an enemy Counter move grants (theme B, 2026-11-17); 0 for a fight saved without the key. */
export const EnemyCounterBadgeStacks = ctx => Math.max(0, FixCoreCounterStacks(ctx)?.enemyBadgeStacks | 0);
// Counter stacks act like a tag the holder carries: any stance answers, any tagged card arms.
// A fight saved without these keys keeps the Counter-stance rule and answers every covered attack.
export const CounterAnswersInAnyStance = ctx =>
  FixCoreCounterStacks(ctx)?.answerInAnyStance === true;
export const CounterArmsFromTag = ctx => FixCoreCounterStacks(ctx)?.armFromTag === true;
export const CounterAnswerAttackTags = ctx => FixCoreCounterStacks(ctx)?.answerAttackTags ?? null;
/** The camp of the Counter a counter:<mode> tag arms, or null when unset. */
export const CounterTagCamp = (ctx, mode) =>
  FixCoreCounterStacks(ctx)?.tagCounterCamps?.[mode] ?? null;
function wholeStackEntry(table, key)
{
  const value = table?.[key];
  return Number.isInteger(value)
    ? value
    : null;
}

// The first stacksByTag entry, in config order, whose tag the card carries.
function tagStackEntry(table, cardTags)
{
  const tags = Array.isArray(cardTags)
    ? cardTags
    : [];
  const tag = Object.keys(table || {}).find(key => tags.includes(key));
  return wholeStackEntry(table, tag);
}

// A card's Counter stacks before upgrades: its stacksByCard entry, else its first stacksByTag
// entry, else stacksPerCard.
export function CounterStacksBase(rules, cardId, cardTags = [])
{
  return wholeStackEntry(rules.stacksByCard, cardId)
    ?? tagStackEntry(rules.stacksByTag, cardTags)
    ?? rules.stacksPerCard;
}

// One play's Counter stacks under `rules` (stackSource "card"), clamped to 1..stacksMax.
// 0 under another rule.
export function CounterStacksForCard(rules, cardId, upgraded = false, cardTags = [])
{
  if (rules?.stackSource !== 'card')
  {
    return 0;
  }
  const upgradeBonus = upgraded
    ? Math.max(0, rules.stacksUpgradeBonus | 0)
    : 0;
  const stacks = CounterStacksBase(rules, cardId, cardTags) + upgradeBonus;
  return Math.max(1, Math.min(rules.stacksMax, stacks));
}

function invalidStackTable(table, stacksMax)
{
  if (table === undefined)
  {
    return false;
  }
  if (typeof table !== 'object' || table === null)
  {
    return true;
  }
  return Object.values(table)
    .some(value => !Number.isInteger(value) || value < 1 || value > stacksMax);
}
const isStringList = value => Array.isArray(value) && value.every(item => typeof item === 'string');

function optionalBoolean(value)
{
  return value === undefined || typeof value === 'boolean';
}

function validAttackTagRule(rule)
{
  if (rule === undefined)
  {
    return true;
  }
  if (typeof rule !== 'object' || rule === null)
  {
    return false;
  }
  return typeof rule.all === 'boolean'
    && isStringList(rule.except)
    && isStringList(rule.only);
}

function validCampTable(table)
{
  if (table === undefined)
  {
    return true;
  }
  return typeof table === 'object'
    && table !== null
    && Object.values(table).every(camp => typeof camp === 'string');
}

function invalidCounterTagRules(row)
{
  return !optionalBoolean(row.answerInAnyStance)
    || !optionalBoolean(row.armFromTag)
    || !validAttackTagRule(row.answerAttackTags)
    || !validCampTable(row.tagCounterCamps);
}

function validateCounterStacks(row) {
  if (!row || row.stackSource === undefined) return;
  const whole = value => Number.isInteger(value) && value >= 0;
  if (row.stackSource !== 'card' || !(Number.isFinite(row.returnPerStack) && row.returnPerStack >= 0) || !whole(row.consumePerHit) || !whole(row.decayPerTurn)
    || !(Number.isFinite(row.advantageShare) && row.advantageShare >= 0) || !Number.isInteger(row.stacksMax) || row.stacksMax < 1 || !whole(row.stacksUpgradeBonus)
    || !Number.isInteger(row.stacksPerCard) || row.stacksPerCard < 1 || row.stacksPerCard > row.stacksMax
    || invalidStackTable(row.stacksByCard, row.stacksMax)
    || invalidStackTable(row.stacksByTag, row.stacksMax)
    || (row.decayClock !== undefined && row.decayClock !== 'ownerTurnStart')
    || (row.armedWhileStacks !== undefined && typeof row.armedWhileStacks !== 'boolean')
    || (row.enemyBadgeStacks !== undefined && !whole(row.enemyBadgeStacks))
    || invalidCounterTagRules(row)) {
    throw new Error(
      'FixCore counter stacks require stackSource "card", returnPerStack, advantageShare, '
      + 'whole consumePerHit, decayPerTurn, stacksUpgradeBonus, stacksMax >= 1, '
      + 'stacksPerCard, stacksByCard and stacksByTag values within 1..stacksMax, '
      + 'decayClock "ownerTurnStart", boolean armedWhileStacks, whole enemyBadgeStacks, '
      + 'boolean answerInAnyStance and armFromTag, '
      + 'answerAttackTags { all: boolean, except: string[], only: string[] }, '
      + 'tagCounterCamps { mode: camp }',
    );
  }
}
export const fixCoreCounterRules = rules => ({ ...FIXCORE_COUNTER_DEFAULTS, ...(rules?.counter || {}) });
export const fixCoreReactionRules = rules => ({ ...FIXCORE_REACTION_DEFAULTS, ...(rules?.reaction || {}) });
export const fixCorePoiseRules = rules => ({ ...FIXCORE_POISE_DEFAULTS, ...(rules?.poise || {}) });
export const fixCoreStaggeredRules = rules => ({ ...FIXCORE_STAGGERED_DEFAULTS, ...(rules?.staggered || {}) });
// Owner, 2026-11-14 (Wave 3, "a Poise break is the payoff"): `poise.breakRule: "broken"` turns a Poise break into Broken: the owner
// loses its next action (an enemy's next planned move, the player 1 Stamina next turn), takes `brokenDamageMultiplier` x damage until
// the end of that turn, then its Poise refills to full. A rules object without the key (a fight saved before this ruling) keeps the
// Staggered stance above exactly.
export const FIXCORE_BROKEN_DAMAGE_MULTIPLIER = 1.5;
/** The Broken rule of a fight's Core rules, or null when the fight keeps the Staggered stance. */
export function FixCoreBrokenRules(ctx) {
  if (!fixCoreEnabled(ctx)) return null;
  const poise = rawRules(ctx).poise;
  // Owner, 2026-11-18: a break also applies `breakStatusStacks` stacks each of Staggered, Vulnerable, Weak and Frail until the owner's next turn starts (0 or absent: none).
  return poise?.breakRule === 'broken' ? { damageMultiplier: poise.brokenDamageMultiplier ?? FIXCORE_BROKEN_DAMAGE_MULTIPLIER, statusStacks: poise.breakStatusStacks ?? 0 } : null;
}
// Owner, 2026-10-19: a Smash against a defensive stance deals damageMultiplier x its normal damage and costs the target's Poise poiseFraction of
// that total (instead of the 25% Poise absorption). Missing blocks keep these defaults. Owner, 2026-11-20: the share of the target's Block
// (`blockFraction`) is gone; a Smash card's damage effect breaks a flat amount of Block instead (`breakBlock`). A saved fight's rules may still
// carry `blockFraction`; it is accepted and ignored.
export const FIXCORE_SMASH_VS_DEFENSIVE_DEFAULTS = Object.freeze({ damageMultiplier: 1.25, poiseFraction: 0.5 });
export const fixCoreSmashVsDefensiveRules = rules => ({ ...FIXCORE_SMASH_VS_DEFENSIVE_DEFAULTS, ...(rules?.smashVsDefensive || {}) });
// Owner, 2026-10-26: a pierce hit lets floor(blockBypassFraction x its damage) past Block. Missing blocks keep this default.
// Owner, 2026-11-18: `builtInElements` carry Pierce without a tag (Lightning); `skinStatus` is the status whose stacks each cut a Pierce hit's bypass by 1 (Stone Skin);
// `earthSource` marks Block laid by a card of that school, which a built-in Pierce does not bypass.
// Owner, 2026-11-18 (section 21): each Pierce stack ignores `blockIgnoredPerStack` Block. The default 0 keeps the 2026-10-26 fraction for a fight saved without the key.
export const FIXCORE_PIERCE_DEFAULTS = Object.freeze({ blockBypassFraction: 0.2, blockIgnoredPerStack: 0, builtInElements: [], skinStatus: null, earthSource: null });
export const fixCorePierceRules = rules => ({ ...FIXCORE_PIERCE_DEFAULTS, ...(rules?.pierce || {}) });
// Owner, 2026-11-14: attacks always connect and intents are always read. `accuracy.hitRoll: false` draws no d20 and makes Evade a
// stack that cancels the next attack; `perception.roll: false` makes every intent read exact. A rules object without the key
// (a fight saved before this ruling) keeps rolling, so only an explicit `false` switches the roll off.
export const FixCoreHitRollOff = rules => rules?.accuracy?.hitRoll === false;
export const FixCorePerceptionRollOff = rules => rules?.perception?.roll === false;
export const fixCoreWardEnabled = rules => rules?.ward?.enabled !== false;
// True when status `statusId` keeps a stack pool (parts.pool) and this fight's rules switch it on.
export function FixCoreStackPoolOn(ctx, statusId, catalog = featureCatalog)
{
  const pool = StackPoolPart(statusId, catalog);
  if (!pool)
  {
    return false;
  }
  return fixCoreEnabled(ctx) && StackPoolSwitchedOn(pool, rawRules(ctx));
}
// Points one stack of `statusId` adds to its pool in this fight, else 0.
export function FixCoreStackPoolPerStack(ctx, statusId, catalog = featureCatalog)
{
  if (!FixCoreStackPoolOn(ctx, statusId, catalog))
  {
    return 0;
  }
  return StackPoolRulesPerStack(StackPoolPart(statusId, catalog), rawRules(ctx));
}
// The pool points `entity` holds for `statusId` in this fight, else 0.
export function FixCoreStackPoolPoints(ctx, entity, statusId, catalog = featureCatalog)
{
  if (!FixCoreStackPoolOn(ctx, statusId, catalog) || !entity)
  {
    return 0;
  }
  const pool = StackPoolPart(statusId, catalog);
  const perStack = FixCoreStackPoolPerStack(ctx, statusId, catalog);
  return StackPoolPoints(entity, statusId, pool, perStack);
}
// Whole stacks of `statusId` that hold `points` of its pool in this fight, else 0.
export function FixCoreStackPoolStacks(
  ctx,
  statusId,
  points,
)
{
  const perStack = FixCoreStackPoolPerStack(ctx, statusId);
  if (!(perStack > 0))
  {
  return 0;
  }
  return Math.ceil(points / perStack);
}
// Owner, 2026-11-14 (W25): PR (spell damage) is priced from max(INT, WIS). `ratings.prAttributes` lists the attributes PR reads the highest
// of; rules without the key (a run or fight made before this ruling) keep PR on Intelligence alone.
export const FIXCORE_PR_ATTRIBUTE_IDS = DefaultAttributeIds();
/** FixCorePrAttributes(ctx) -> the attribute ids PR reads the highest of, or null for single-attribute PR. */
export function FixCorePrAttributes(ctx) {
  if (!fixCoreEnabled(ctx)) return null;
  const ids = rawRules(ctx).ratings?.prAttributes;
  const active = ActiveAttributeIds(ctx?.registries);
  return Array.isArray(ids) && ids.length > 1 && ids.every(id => active.includes(id)) ? ids : null;
}
/**
 * PrAttributeView(ctx, attributes) -> the attributes PR is priced from: the primary PR attribute
 * replaced by the highest of the listed attributes when `ratings.prAttributes` lists 2+, else untouched.
 */
export function PrAttributeView(ctx, attributes) {
  const ids = FixCorePrAttributes(ctx);
  if (!ids || !attributes) return attributes;
  const primary = PrimaryChannelAttribute('pr', ctx?.registries);
  if (!primary) return attributes;
  return { ...attributes, [primary]: Math.max(...ids.map(id => Number(attributes[id]) || 0)) };
}
const OLD_PERCEPTION_FIELDS = ['levelBaseline','intelligenceBaseline','levelWeight','intelligenceWeight'];
// Pure v1 -> current migration for persisted rules: a perception block saved
// before bonuses[] keeps baseDC, drops the four retired fields and gets
// bonuses: []. Current-shape rules are returned untouched (same object).
// A snapshot older than the 2026-11-14 ruling lacks hitRoll / evadeStacksPerCard / perception.roll; migration must leave them missing (keep rolling), never fill the shipped values.
const OLD_ACCURACY_FIELDS = ['evasionPerStack','precisionPerStack'];
export function normalizeFixCoreRules(rules) {
  let out = rules;
  const p = rules?.perception;
  if (p && typeof p === 'object' && OLD_PERCEPTION_FIELDS.some(key => Object.hasOwn(p, key))) {
    const perception = { ...p };
    for (const key of OLD_PERCEPTION_FIELDS) delete perception[key];
    if (perception.bonuses === undefined) perception.bonuses = [];
    out = { ...out, perception };
  }
  // Retired fields and the shipped unversioned 1 + DEX grant are normalized
  // without changing caller snapshots or intentional version-2 overrides.
  const a = rules?.accuracy;
  if (a && typeof a === 'object' && (a.evasionVersion === undefined || OLD_ACCURACY_FIELDS.some(key => Object.hasOwn(a, key)))) {
    const accuracy = { ...a };
    if (OLD_ACCURACY_FIELDS.some(key => Object.hasOwn(a, key))) {
      for (const key of OLD_ACCURACY_FIELDS) delete accuracy[key];
      for (const [key, value] of Object.entries(defaults.accuracy)) if (accuracy[key] === undefined && !['maneuverPrecision','stanceMinimum','stanceMaximum','stanceAdvantageBonus','hitRoll','evadeStacksPerCard'].includes(key)) accuracy[key] = structuredClone(value);
    }
    if (a.evasionVersion === undefined) {
      if (a.evadeStackBase === 1 && a.evadeStackDex === 1) accuracy.evadeStackDex = 0;
      accuracy.evasionVersion = 2;
    }
    out = { ...out, accuracy };
  }
  return out;
}
const rawRules = ctx => normalizeFixCoreRules(ctx?.fixCoreRules || ctx?.gameProfile?.fixCoreRules || defaults);
// Owner, 2026-11-14 (Wave 2.5): each stance has a natural benefit, in data. A missing block (a fight saved before this ruling) means no benefits.
// Fields per stance: attack/prepared damageMultiplier; smash poiseDamageBonus; sweep splashFraction; counter blockMultiplier + hpReturnFraction;
// defend blockMultiplier + poiseDamageTakenMultiplier + poiseFloorWhileBlock (the Poise a Defend-stance target holding Block keeps against a
// physical hit or Sweep) + poiseFloorWardMagic (1: also against magic while it holds Ward stacks; owner 2026-11-17); neutral extraDrawNextTurn. Stance weaknesses (owner 2026-11-17): prepared meleeDamageTakenMultiplier (melee hits on a Prepared target),
// neutral damageTakenMultiplier (every hit on an Idle target). Logic: src/engine/stanceBenefits.js.
const STANCE_BENEFIT_FIELDS = Object.freeze({ attack: ['damageMultiplier'], prepared: ['damageMultiplier', 'meleeDamageTakenMultiplier'], smash: ['poiseDamageBonus'], sweep: ['splashFraction'],
  counter: ['blockMultiplier', 'hpReturnFraction'], defend: ['blockMultiplier', 'poiseDamageTakenMultiplier', 'poiseFloorWhileBlock', 'poiseFloorWardMagic'], neutral: ['extraDrawNextTurn', 'damageTakenMultiplier'] });
function validateStanceBenefits(rows) {
  if (rows === undefined) return;
  if (typeof rows !== 'object' || rows === null || rows.version !== 1) throw new Error('FixCore stanceBenefits requires version 1');
  for (const [stance, row] of Object.entries(rows)) {
    if (stance === 'version') continue;
    const fields = STANCE_BENEFIT_FIELDS[stance];
    if (!fields || typeof row !== 'object' || row === null || Object.entries(row).some(([key, value]) => !fields.includes(key) || !Number.isFinite(value) || value < 0)) throw new Error(`FixCore stanceBenefits.${stance} requires non-negative numbers for ${(fields || []).join(', ')}`);
  }
}
// elementFlux: multiplier of the next card of the flux element (floored per number). Logic: src/engine/elementFlux.js.
// Owner, 2026-11-15 (W25-BANDS): front and back rows. `bands.rows: true` turns the system on; a fight saved without the block (or with rows:false)
// plays as before. advancedTurnEnds: how many of the player's turn ends an Advance lasts (2 = through the enemy phase and the next turn).
// retreatTag / retreatCardId: a weapon with the tag grants the free Retreat card each turn. formationBlock: Block two enemies of one row gain at their turn start.
// Logic: src/engine/bandRows.js.
const BANDS_FIELDS = Object.freeze(['version', 'rows', 'advancedTurnEnds', 'retreatTag', 'retreatCardId', 'formationBlock']);
function validateBands(row) {
  if (row === undefined) return;
  if (typeof row !== 'object' || row === null || row.version !== 1 || Object.keys(row).some(key => !BANDS_FIELDS.includes(key)) || typeof row.rows !== 'boolean'
    || !Number.isInteger(row.advancedTurnEnds) || row.advancedTurnEnds < 1 || !Number.isInteger(row.formationBlock) || row.formationBlock < 0
    || typeof row.retreatTag !== 'string' || !row.retreatTag || typeof row.retreatCardId !== 'string' || !row.retreatCardId) throw new Error('FixCore bands requires {version:1, rows:boolean, advancedTurnEnds >= 1, formationBlock >= 0, retreatTag, retreatCardId}');
}
/** FixCoreBands(ctx) -> the band rules of a fight, or null when the fight has no `bands.rows: true` (a fight made before the rows ruling). */
export function FixCoreBands(ctx) {
  if (!fixCoreEnabled(ctx)) return null;
  const row = rawRules(ctx).bands;
  return row?.rows === true ? row : null;
}
/** Saved Retreat policy: an existing rules snapshot owns absence and zero. */
export function RetreatRulesActive(ctx) {
  return ctx?.fixCoreRules ? ctx.fixCoreRules.retreatRulesVersion === 1
    : ctx?.gameProfile?.modules?.effects?.retreatRulesVersion === 1;
}
// The one Ward routing a fight may carry: the one that switches on Ward's HP pool (ward.json).
function wardPoolRouting()
{
  const pool = StackPoolPart(WARD_STATUS_ID);
  return pool?.rulesSwitch?.equals;
}

function wardRulesError()
{
  const routingText = `poisePerStack?:whole number, routing?:"${wardPoolRouting()}"`;
  return WARD_RULES_ERROR_HEAD + routingText + WARD_RULES_ERROR_TAIL;
}

function isOptionalWholeNumber(value)
{
  return value === undefined
  || (Number.isInteger(value) && value >= 0);
}

function wardRulesValid(ward)
{
  if (typeof ward !== 'object' || ward === null || typeof ward.enabled !== 'boolean')
  {
  return false;
  }
  const unknownKey = Object.keys(ward).some(key => !WARD_RULE_KEYS.has(key));
  const wholeNumbers = WARD_WHOLE_NUMBER_KEYS.every(key => isOptionalWholeNumber(ward[key]));
  const breakFlagValid = ward.breaksAtZeroPoise === undefined
  || typeof ward.breaksAtZeroPoise === 'boolean';
  const routingValid = ward.routing === undefined
  || ward.routing === wardPoolRouting();
  return !unknownKey && wholeNumbers && breakFlagValid && routingValid;
}

function validateWardRules(ward)
{
  if (ward === undefined)
  {
  return;
  }
  if (!wardRulesValid(ward))
  {
  throw new Error(wardRulesError());
  }
}
function validateElementFlux(row) {
  if (row === undefined) return;
  if (typeof row !== 'object' || row === null || row.version !== 1 || Object.keys(row).some(key => !['version', 'multiplier'].includes(key)) || !(Number.isFinite(row.multiplier) && row.multiplier >= 1)) throw new Error('FixCore elementFlux requires {version:1, multiplier:number >= 1}');
}
export function validateFixCoreRules(rules) {
  if (rules?.version !== 1 || typeof rules.enabled !== 'boolean') throw new Error('FixCore rules require version 1 and enabled');
  if (rules.spellTraditionsVersion !== undefined && ![0, 1].includes(rules.spellTraditionsVersion)) throw new Error('FixCore spellTraditionsVersion must be 0 or 1');
  if (rules.retreatRulesVersion !== undefined && ![0, 1].includes(rules.retreatRulesVersion)) throw new Error('FixCore retreatRulesVersion must be 0 or 1');
  const known = new Set(['retreatRulesVersion','spellTraditionsVersion','version','enabled','statusCaps','range','ward','poise','staggered','smashVsDefensive','pierce','counter','reaction','defaultTags','protectionParameters','ratings','stanceBenefits','elements','bands','spellCosts','elementFlux',...families.filter(id=>id!=='actionCosts'),'enemyHealBlockCost']);
  validateWardRules(rules.ward);
  if (rules.statusCaps !== undefined && rules.statusCaps !== 'none') throw new Error('FixCore statusCaps requires "none" (or no key: the old caps)');
  if (rules.range !== undefined && rangePolicyProblems(rules.range).length) throw new Error('FixCore range requires a valid versioned range policy');
  const poise = rules.poise, stag = rules.staggered;
  if (poise !== undefined && (typeof poise !== 'object' || poise === null || poise.drain !== 'prevented' || Object.keys(poise).some(key => !FIXCORE_POISE_KEYS.has(key))
    || (poise.breakRule !== undefined && poise.breakRule !== 'broken') || (poise.brokenDamageMultiplier !== undefined && !(Number.isFinite(poise.brokenDamageMultiplier) && poise.brokenDamageMultiplier >= 1))
    || (poise.breakStatusStacks !== undefined && !(Number.isInteger(poise.breakStatusStacks) && poise.breakStatusStacks >= 0))
    || (poise.weaponPoiseEnabled !== undefined && typeof poise.weaponPoiseEnabled !== 'boolean')
    || (poise.defaultWeaponPoise !== undefined && !(Number.isFinite(poise.defaultWeaponPoise) && poise.defaultWeaponPoise >= 0))
    || (poise.enemyWeaponPoise !== undefined && !(Number.isFinite(poise.enemyWeaponPoise) && poise.enemyWeaponPoise >= 0))
    || (poise.smashPoiseMultiplier !== undefined && !(Number.isFinite(poise.smashPoiseMultiplier) && poise.smashPoiseMultiplier >= 0))
    || (poise.smashVsGuardingPoiseMultiplier !== undefined && !(Number.isFinite(poise.smashVsGuardingPoiseMultiplier) && poise.smashVsGuardingPoiseMultiplier >= 0))
    || (poise.mitigationPoiseFraction !== undefined && !(Number.isFinite(poise.mitigationPoiseFraction) && poise.mitigationPoiseFraction >= 0))
    || (poise.mitigationDrainDamageFraction !== undefined && !(Number.isFinite(poise.mitigationDrainDamageFraction) && poise.mitigationDrainDamageFraction >= 0))
    || (poise.mitigationDrainFlat !== undefined && !(Number.isFinite(poise.mitigationDrainFlat) && poise.mitigationDrainFlat >= 0))
    || (poise.mitigationStances !== undefined && !(Array.isArray(poise.mitigationStances) && poise.mitigationStances.every(s => typeof s === 'string' && s.length > 0)))
    || (poise.weaponTypePoiseMultiplier !== undefined && (typeof poise.weaponTypePoiseMultiplier !== 'object' || poise.weaponTypePoiseMultiplier === null || Object.values(poise.weaponTypePoiseMultiplier).some(v => !Number.isFinite(v) || v < 0))))) {
    throw new Error('FixCore poise requires {drain:"prevented", breakRule?:"broken", brokenDamageMultiplier?:number >= 1, breakStatusStacks?:whole number, weaponPoiseEnabled?:boolean, ...}');
  }
  if (stag !== undefined && (typeof stag !== 'object' || stag === null || typeof stag.stance !== 'boolean' || typeof stag.extendOnly !== 'boolean' || !Number.isInteger(stag.staminaLoss) || stag.staminaLoss < 0 || !Number.isInteger(stag.vulnerableStacks) || stag.vulnerableStacks < 0 || Object.keys(stag).some(key => !['stance','staminaLoss','vulnerableStacks','extendOnly'].includes(key)))) throw new Error('FixCore staggered requires {stance:boolean, staminaLoss:int, vulnerableStacks:int, extendOnly:boolean}');
  const fractions = (name, row, keys) => { if (row !== undefined && (typeof row !== 'object' || row === null || Object.keys(row).some(key => !keys.includes(key) || !Number.isFinite(row[key]) || row[key] < 0))) throw new Error(`FixCore ${name} requires non-negative numbers for ${keys.join(', ')}`); };
  const counterFractions = rules.counter && Object.fromEntries(
    Object.entries(rules.counter)
      .filter(([key]) => !COUNTER_STACK_KEYS.includes(key) && !isNoteKey(key)),
  );
  fractions('counter', counterFractions, Object.keys(FIXCORE_COUNTER_DEFAULTS));
  validateCounterStacks(rules.counter);
  if (rules.reaction !== undefined && (typeof rules.reaction !== 'object' || rules.reaction === null || Object.keys(rules.reaction).some(key => key !== 'handCostDiscount') || !Number.isInteger(rules.reaction.handCostDiscount) || rules.reaction.handCostDiscount < 0)) throw new Error('FixCore reaction requires {handCostDiscount:int >= 0}');
  const pr = rules.ratings;
  if (pr !== undefined && (typeof pr !== 'object' || pr === null || Object.keys(pr).some(key => key !== 'prAttributes')
    || (pr.prAttributes !== undefined && !(Array.isArray(pr.prAttributes) && pr.prAttributes.every(id => FIXCORE_PR_ATTRIBUTE_IDS.includes(id)))))) throw new Error('FixCore ratings requires {prAttributes?:attribute ids}');
  const pierce = rules.pierce;
  if (pierce !== undefined && (typeof pierce !== 'object' || pierce === null || Array.isArray(pierce)
    || Object.keys(pierce).some(key => !Object.hasOwn(FIXCORE_PIERCE_DEFAULTS, key))
    || (pierce.blockBypassFraction !== undefined && !(Number.isFinite(pierce.blockBypassFraction) && pierce.blockBypassFraction >= 0 && pierce.blockBypassFraction <= 1))
    || (pierce.blockIgnoredPerStack !== undefined && !(Number.isInteger(pierce.blockIgnoredPerStack) && pierce.blockIgnoredPerStack >= 0))
    || (pierce.builtInElements !== undefined && !(Array.isArray(pierce.builtInElements) && pierce.builtInElements.every(id => typeof id === 'string' && id.length > 0)))
    || ['skinStatus', 'earthSource'].some(key => pierce[key] !== undefined && pierce[key] !== null && !(typeof pierce[key] === 'string' && pierce[key].length > 0)))) throw new Error('FixCore pierce requires optional fraction, non-negative integer Block per stack, element strings and nullable status/source strings');
  validateStanceBenefits(rules.stanceBenefits);
  ValidateSpellCostRules(rules.spellCosts);
  validateElementFlux(rules.elementFlux);
  validateBands(rules.bands);
  const smash = rules.smashVsDefensive;
  if (smash !== undefined && (typeof smash !== 'object' || smash === null || Object.keys(smash).some(key => !['damageMultiplier','defendDamageMultiplier','blockFraction','poiseFraction'].includes(key))
    || ![smash.damageMultiplier,smash.poiseFraction].every(v => typeof v === 'number' && Number.isFinite(v)) || smash.damageMultiplier < 1 || smash.poiseFraction < 0
    || (smash.blockFraction !== undefined && (typeof smash.blockFraction !== 'number' || !Number.isFinite(smash.blockFraction) || smash.blockFraction < 0))
    || (smash.defendDamageMultiplier !== undefined && (typeof smash.defendDamageMultiplier !== 'number' || !Number.isFinite(smash.defendDamageMultiplier) || smash.defendDamageMultiplier < 1)))) throw new Error('FixCore smashVsDefensive requires {damageMultiplier>=1, optional defendDamageMultiplier>=1, poiseFraction>=0}');
  if (rules.elements !== undefined && (typeof rules.elements !== 'object' || rules.elements === null || rules.elements.version !== 1)) throw new Error('FixCore elements requires {version:1}');
  for(const key of Object.keys(rules)) if(!known.has(key)) throw new Error(`FixCore unknown configuration field ${key}`);
  for (const tag of rules.defaultTags || []) if (!behaviorTags.has(tag)) throw new Error(`FixCore unknown behavior tag ${tag}`);
  compileBindings({mechanics,moduleParameters:fixCoreModuleParameters(rules),attachments:[{
    ownerId:'rules',sourceInstanceId:'rules',kind:'run',tags:families.map(id=>`combat:${id}`)}]});
  return rules;
}
validateFixCoreRules(defaults);
// Only active sources enter this adapter: worn mounts, current status instances,
// an actor and an optional card's play window. Inventory is never consulted.
export function fixCoreAttachments(ctx,entity,carrier=null) {
  if (!entity) return [];
  const rules=rawRules(ctx), ownerId=ctx?.playerIdForEntity?.(entity) || entity.id;
  const table=entity.kind==='enemy' ? ctx?.registries?.enemies : null;
  const definitionId=entity.enemyId || entity.classId;
  const definition=table?.has?.(definitionId) ? table.get(definitionId) : {};
  const rows=[{ownerId,sourceInstanceId:ownerId,kind:'entity',tags:entity.mechanicTags ?? definition.mechanicTags ?? (fixCoreWardEnabled(rules) ? rules.defaultTags : (rules.defaultTags || []).filter(tag => tag !== 'defense:wardProtection')),
    mechanicBindings:entity.mechanicBindings ?? definition.mechanicBindings ?? []}];
  for(const [id,mount] of Object.entries(ctx?.propertyMounts?.[ownerId] || {})) rows.push({ownerId,sourceInstanceId:id,
    kind:({armour:'gear',armament:'gear',sigil:'gear',class:'character',feat:'character',companion:'entity'})[mount.kind] || mount.kind,
    label:mount.name,tags:mount.mechanicTags || mount.scopeTags || [],mechanicBindings:mount.mechanicBindings || []});
  for(const [id,instance] of Object.entries(entity.statuses || {})) {
    if (!(instance.stacks>0 || instance.meter?.value>0)) continue;
    const def=ctx?.registries?.statuses?.get(id);
    if(def?.mechanicTags || def?.mechanicBindings) rows.push({ownerId,sourceInstanceId:`status:${id}`,kind:'status',tags:def.mechanicTags || [],mechanicBindings:def.mechanicBindings || []});
  }
  if(carrier && (carrier.mechanicTags || carrier.mechanicBindings)) rows.push({ownerId,sourceInstanceId:`card:${carrier.instanceId || carrier.cardId || carrier.moveId || 'active'}`,kind:'card',tags:carrier.mechanicTags || [],mechanicBindings:carrier.mechanicBindings || []});
  return rows;
}
export function fixCoreRules(ctx,entity=null,carrier=null) {
  const raw=rawRules(ctx), moduleParameters=fixCoreModuleParameters(raw);
  if(raw!==defaults) validateFixCoreRules(raw);
  const bindings=compileBindings({mechanics,moduleParameters,attachments:[{ownerId:'rules',sourceInstanceId:'rules',kind:'run',tags:families.map(id=>`combat:${id}`)},...fixCoreAttachments(ctx,entity,carrier)]});
  const result={...raw};
  for(const family of families) {
    const candidates=bindings.filter(binding=>binding.mechanicId===`combat.${family}`);
    const attached=candidates.filter(binding=>binding.ownerId!=='rules');
    // Config queries are exclusive replacements. Ambiguous equipped sources
    // are rejected instead of silently taking an object iteration winner.
    if(attached.length>1) throw new Error(`Conflicting ${family} rule attachments: ${attached.map(row=>row.sourceInstanceId).join(', ')}`);
    const value=queryBinding(attached[0] || candidates[0],'parameters');
    if(family==='actionCosts') result.enemyHealBlockCost=value.enemyHealBlockCost;else result[family]=value;
  }
  return result;
}
export function fixCoreEnabled(ctx) { return ctx?.combatExpansionVersion === 2 && (ctx?.fixCoreRules?.version === 1 || ctx?.gameProfile?.modules?.effects?.fixCoreVersion === 1) && rawRules(ctx).enabled; }

/**
 * Owner, 2026-11-15: "nothing should have a max stack count". True when this fight's rules lift every cap on how many stacks a combatant
 * can HOLD (the expanded-status caps of 3, Shock's 10, Reflect's 10). A fight saved without `statusCaps: "none"` keeps its caps; a per-grant
 * amount (what a card adds) is never a cap. Safety ceilings that only keep garbage out of a save are not caps and stay.
 */
export const StatusCapsLifted = ctx => fixCoreEnabled(ctx) && ctx?.fixCoreRules?.statusCaps === 'none';
/** True when FixCore is active and the data toggle has switched Ward off. */
export function fixCoreWardDisabled(ctx) { return fixCoreEnabled(ctx) && !fixCoreWardEnabled(rawRules(ctx)); }
export function protectionBindings(ctx, entity, carrier=null) {
  return compileBindings({ mechanics, attachments:fixCoreAttachments(ctx,entity,carrier), moduleParameters:fixCoreModuleParameters(rawRules(ctx)) });
}
export function protectionReceipt(ctx, entity, kind, amount) {
  // Detached preview targets may omit inactive pools. Normalize only the
  // read model; live entities and strict mechanic reference validation stay intact.
  const owner = entity ? {...entity, persistentWard: entity.persistentWard ?? {value:0,max:0},
    persistentPoise: entity.persistentPoise ?? {value:0,max:0}} : entity;
  const ownerId = ctx?.playerIdForEntity?.(entity) || entity?.id;
  const receipt = evaluateModifiers({ bindings: fixCoreEnabled(ctx) && amount > 0 ? protectionBindings(ctx, entity) : [],
    phase: 'damage.mitigation', subjectId: ownerId, context: { owner, damageKind: kind }, amount, quantity: true });
  const sources = [...receipt.sources];
  if (receipt.rounding) sources.push({ id: 'rounding', label: 'Final damage rounding', stage: 'rounding', operation: 'add', amount: receipt.rounding });
  // Poise cannot absorb more than it holds (owner, 2026-10-18 20:09): the rest of the hit gets through.
  const held = kind === 'physical' && owner?.persistentPoise ? Math.max(0, owner.persistentPoise.value) : Infinity;
  let reduced = Math.max(0, amount - receipt.amount), taken = receipt.amount;
  if (reduced > held) { taken += reduced - held; sources.push({ id: 'poise-cap', label: 'Poise cannot absorb more than it holds', stage: 'mitigation', operation: 'add', amount: reduced - held }); reduced = held; }
  return { ...receipt, amount: taken, reduced, sources };
}
export function damageReceipt(targetId, hits) {
  return { version: 1, targetId, hits, totalDamage: hits.reduce((sum, hit) => sum + hit.hpLoss, 0) };
}

// Read-only status projection for cards, PIPs, logs and inspectors. The base
// registry is explicit so UI facades cannot recursively query themselves.
/** The off-combat phrase for Evade's configured (and card-scoped) stack grant. */
export function evadeStackGainPhrase(ctx, carrier = null, per = 1) {
  const accuracy = fixCoreRules(ctx, { id: 'card-face' }, carrier).accuracy;
  // `per` is the card's multiplier on the configured gain (an upgraded Evade card reads per 2).
  if (FixCoreHitRollOff({ accuracy })) return String(Math.floor((accuracy.evadeStacksPerCard ?? 1) * per));
  const base = accuracy.evadeStackBase * per, dex = accuracy.evadeStackDex * per;
  return dex === 0 ? String(base) : `${base} plus ${dex === 1 ? '' : dex + '× '}DEX`;
}
/** A card whose whole authored rule is its configured self Evade grant. */
export const evadeGrantOnlyCard = def => def.effects?.length === 1 && def.effects[0].op === 'applyStatus'
  && def.effects[0].status === 'evade' && def.effects[0].target === 'self'
  && Object.keys(def.effects[0]).every(key => ['op', 'target', 'status', 'stacks'].includes(key))
  && def.effects[0].stacks?.f === 'metric' && def.effects[0].stacks.metric === 'evadeStackGain'
  && def.effects[0].stacks.of === 'self'
  && Object.keys(def.effects[0].stacks).every(key => ['f', 'metric', 'of'].includes(key));
export function fixCoreStatusDefinition(ctx, id, baseDefinition, holder = null) {
  const base = baseDefinition ?? ctx?.registries?.statuses?.get(id);
  if (!fixCoreEnabled(ctx)) return base;
  const rules = fixCoreRules(ctx, holder), overrides = rules.statuses.overrides?.[id];
  const row = overrides ? {...base,...overrides} : {...base};
  const facts = {
    evade: FixCoreHitRollOff(rules) ? 'The next attack against you misses.' : `Each stack adds ${rules.accuracy.baseAC} + DEX to fixed Evasion. Only attacks roll.`,
  };
  // A feature with a coreStatus part words its status under Core (games/ashenspire/content/features/);
  // its {rules.…} tokens read this run's Core rules, not the feature file.
  if (CORE_STATUS_PARTS.has(id))
  {
    const template = CORE_STATUS_PARTS.get(id).tooltip;
    row.tooltip = row.description = template === undefined
      ? row.tooltip
      : FillTemplate(template, { rules });
  }
  else if (facts[id]) row.tooltip = row.description = `${facts[id]} Applications add stacks. Lose ${rules.statuses.decayAmount} stack at the start of the owner's turn each round.`;
  return row;
}

export function fixCoreProtectionDescription(ctx,entity,kind) {
  if (!fixCoreEnabled(ctx) || !entity) return null;
  const damageKind = kind === 'ward' || kind === 'magical' ? 'magical' : 'physical';
  // A deep pool, so the percentages shown are the uncapped absorbed shares.
  const shadow = {...entity,persistentWard:{...entity.persistentWard,value:1000},persistentPoise:{...entity.persistentPoise,value:1000}};
  const receipt = protectionReceipt(ctx,shadow,damageKind,100);
  const restores = fixCoreWardDisabled(ctx) ? 'Poise' : 'both Poise and Ward';
  // Owner, 2026-10-18 20:09: Poise absorbs a share of each hit and loses exactly what it absorbed.
  const broken = FixCoreBrokenRules(ctx);
  // Owner, 2026-11-18 (3a): a break no longer multiplies damage; it applies Staggered, Vulnerable, Weak and Frail stacks instead.
  const brokenByStatuses = broken && broken.damageMultiplier === 1 && broken.statusStacks > 0;
  const spends = brokenByStatuses ? tFull('poise.broken.statuses', { stacks: broken.statusStacks }) : broken ? `The damage it absorbs is taken off the pool, and when the pool is empty the owner is Broken: it loses its next action and takes ×${broken.damageMultiplier} damage until then, and its Poise refills to full.`
    : 'The damage it absorbs is taken off the pool, and when the pool is empty the owner is Staggered.';
  const weaponPoise = FixCoreWeaponPoiseRules(ctx);
  if (weaponPoise) {
    const pct = Math.round((weaponPoise.mitigationPoiseFraction ?? 0.5) * 100);
    return `While Countering, Preparing, or Smashing, Poise reduces incoming damage by ${pct}% of current Poise and loses half the damage + ${weaponPoise.mitigationDrainFlat ?? 1}. Weapons inflict inherent Poise damage (Sceptres, Bows, and Staves +20%; Smash ×${weaponPoise.smashPoiseMultiplier ?? 1.25}, or ×${weaponPoise.smashVsGuardingPoiseMultiplier ?? 2} vs Guarding). ${spends} Block cards restore Poise by their Block amount, up to its maximum.`;
  }
  if (fixCoreWardDisabled(ctx)) {
    const poise = protectionReceipt(ctx,shadow,'physical',100);
    return `While active, Poise takes ${poise.reduced}% off each hit (you take the rest, rounded down) and loses what it absorbed. ${spends} Block cards restore Poise by their Block amount, up to its maximum.`;
  }
  return `While active, absorbs ${receipt.reduced}% of ${damageKind} damage. ${spends} Block cards restore ${restores} by their Block amount, up to each maximum.`;
}

export function snapshotFixCoreRules(ctx) {
  const rules=structuredClone(fixCoreRules(ctx));
  rules.protectionParameters=Object.fromEntries(fixCoreProtection.filter(([id])=>id.startsWith('defense.')).map(([id,row])=>[id,{...parameterDefaults(row.manifest.parameters),...(rules.protectionParameters?.[id] || {})}]));
  return validateFixCoreRules(rules);
}

/** The combat stance a Staggered owner stands in until its next turn begins (shared by live play and previews). */
// It carries the resolved costs so the inspector row reads the profile's numbers, not hard-coded ones.
export const fixCoreStaggeredStance = (entity, rules = FIXCORE_STAGGERED_DEFAULTS) => ({ maneuver: 'staggered', camp: 'physical', range: 'melee', staggered: true,
  staminaLoss: rules.staminaLoss, vulnerableStacks: rules.vulnerableStacks, expiresOnOwnerCycle: (entity.combatOwnerCycle || 0) + 1 });
