// Live stats (owner, 2026-11-14, W25-L): an attribute change in a fight takes effect at once on everything derived from it, for the
// player and for enemies, and every attribute and derived value returns to its pre-fight value when the fight ends.
//
// ONE FORMULA. Nothing here restates a stat rule: each derived stat is priced by the same row formula the fight start and the
// character sheet use (model/derivedStats.js `statRowValue`, rows read through model/statRows.js `statRow`, so a run's own snapshot is
// the authority). The change is applied as a DELTA: the stat's value at the new attributes minus its value at the fight-start
// attributes, added to the value the fight began with. Equipment, relics, statuses and level terms therefore stay exactly as they
// were, and the whole recompute runs once per change, never per frame.
//
// STATE (plain JSON, so a saved fight keeps its boosts): `entity.liveStats = { base, boosts, turnBoosts }`.
//   base        what the entity started the fight with (attributes, ratings, pools, Poise and Ward maxima, hand and draw)
//   boosts      net attribute change, by attribute, for the rest of the fight (turn boosts included)
//   turnBoosts  the part of `boosts` that leaves again at the end of the owner's turn
// The run's own attributes are never written: combat holds its own copies.
import { persistentPoiseMaximum } from '../model/combatRatings.js';
import { PoiseEnabled } from '../model/simpleCombatFlags.js';
import { ChannelRowValue } from '../model/channelRowValue.js';
import { SpellScalingValue, SpellTraditionsActive } from '../model/spellTraditions.js';
import { turnStaminaAliasData } from '../model/turnStamina.js';
import { handRow, scaledCards } from '../model/handRules.js';
import { ActiveAttributeIds, AttributeHeir, PrimaryChannelAttribute } from '../model/attributeCatalog.js';
import { configuredCombat, profileHandSize } from './gameProfileCombat.js';
import { AttributeIdsOf, DefaultAttributeIds } from '../model/attributeIds.js';
import { DerivedStatValues } from '../model/derivedStatValues.js';
import { ApplyEntityModifiers, ApplyPoolModifiersToEntity, StatModifierTarget } from '../model/entityModifiers.js';

export const LIVE_ATTRIBUTE_IDS = DefaultAttributeIds();
const RATING_IDS = ['ar', 'dr', 'pr', 'ward', 'poise'];

export function LiveAttributeIds(ctx = null) {
  const dynamic = ActiveAttributeIds(ctx?.registries);
  return dynamic.length ? dynamic : LIVE_ATTRIBUTE_IDS;
}

/** Dynamic element stat scaling read from current attributes/spellTraditions. */
export const ELEMENT_STAT_SCALING = Object.freeze({
  fire: Object.freeze({ channel: 'pr', mode: 'sum' }),
  lightning: Object.freeze({ channel: 'pr', mode: 'max' }),
  frost: Object.freeze({ channel: 'pr', mode: 'sum' }),
  divine: Object.freeze({ channel: 'pr', mode: 'sum' }),
  necrotic: Object.freeze({ channel: 'pr', mode: 'sum' }),
  force: Object.freeze({ channels: ['ar', 'pr'], mode: 'sum' }),
});

/** LiveAttribute(entity, id, ctx) -> the entity's attribute as it stands now in the fight (boosts & conditional modifiers included). */
export function LiveAttribute(entity, id, ctx = null) {
  const value = Number(entity?.attributes?.[id]);
  const base = Number.isFinite(value) ? value : 0;
  if (!ctx) return base;
  const check = ctx.evalPredicate ? (pred) => ctx.evalPredicate(pred, { owner: entity }) : null;
  return ApplyEntityModifiers(ctx, entity, StatModifierTarget(id), base, check);
}

/** StatScaledNumber(entity, ids, mode) -> the sum (or the highest) of the entity's CURRENT attributes `ids`: the one reader every stat-scaled number uses. */
export function StatScaledNumber(entity, ids, mode = 'sum') {
  const values = ids.map(id => LiveAttribute(entity, id));
  return mode === 'max' ? Math.max(0, ...values) : values.reduce((sum, value) => sum + value, 0);
}

/** ElementStatScale(entity, element) -> the attacker's live stat number an element's rule scales by (0 for an element with no stat scale). */
export function ElementStatScale(entity, element, ctx = null) {
  const rule = ELEMENT_STAT_SCALING[element];
  if (!rule) return 0;
  if (SpellTraditionsActive(ctx)) return SpellScalingValue(entity?.attributes || {}, { school: element });
  const ids = rule.ids
    ? rule.ids
    : (rule.channels || [rule.channel])
      .map(channel => PrimaryChannelAttribute(channel, ctx?.registries))
      .filter(Boolean);
  return StatScaledNumber(entity, [...new Set(ids)], rule.mode);
}

const whole = value => Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));

const rowValue = ChannelRowValue;

function attributeRow(entity) {
  return (entity.ratingSources || []).find(row => row.kind === 'attribute') || null;
}

function snapshot(ctx, entity) {
  const isPlayer = entity === ctx.player;
  return {
    attributes: { ...(entity.attributes || {}) },
    ratings: { ...(entity.ratings || {}) },
    attributeRow: attributeRow(entity) ? Object.fromEntries(RATING_IDS.map(id => [id, Number(attributeRow(entity)[id]) || 0])) : null,
    maxHp: entity.maxHp, maxStamina: entity.maxStamina, maxMana: entity.maxMana, energyMax: entity.energyMax,
    drawPerTurn: entity.drawPerTurn,
    appliedPoolDeltas: { ...(entity._appliedPoolDeltas || {}) },
    persistentPoiseMax: Number.isFinite(entity.persistentPoise?.max) ? Math.max(0, entity.persistentPoise.max - (entity.persistentPoise.barrierBonus || 0)) : entity.persistentPoise?.max, persistentWardMax: entity.persistentWard?.max, poiseMeterMax: entity.poiseMeter?.max,
    ...(isPlayer ? { handMax: ctx.handMax, combatDrawPerTurn: ctx.drawPerTurn } : {}),
  };
}

function ensure(ctx, entity) {
  if (!entity.liveStats) entity.liveStats = { base: snapshot(ctx, entity), boosts: {}, turnBoosts: {} };
  return entity.liveStats;
}

const clamp = (value, max) => Math.max(0, Math.min(max, value));

// The live Poise maximum after a stat change.
// stagger.poise off keeps every pool at 0, bonus and all.
function livePoiseMaximum(
  ctx,
  entity,
  base,
  poiseDelta,
)
{
  if (!PoiseEnabled(ctx))
  {
    return 0;
  }
  const bonus = entity.persistentPoise.barrierBonus || 0;
  const rated = entity.ratings && ctx.combatExpansionVersion === 2;
  const max = rated
    ? persistentPoiseMaximum(ctx, entity)
    : whole(base.persistentPoiseMax + poiseDelta);
  return max + bonus;
}

function resize(entity, field, max, currentFields) {
  if (!Number.isFinite(max)) return;
  const before = entity[field];
  entity[field] = max;
  if (max < before) {
    for (const current of currentFields) if (Number.isFinite(entity[current])) entity[current] = clamp(entity[current], max);
  }
}

function liveAttributes(permanent, boosts) {
  const attributes = Object.fromEntries(Object.entries(permanent).map(([id, value]) => [id, Math.max(0, value + (boosts[id] || 0))]));
  for (const id of Object.keys(boosts)) if (!(id in attributes)) attributes[id] = Math.max(0, boosts[id]);
  return attributes;
}

/**
 * RecomputeLiveStats(ctx, entity) — re-derive every attribute-driven value of `entity` from its fight-start values and its current
 * boosts. Called when a boost changes and when the fight ends (with no boosts left, which restores the fight-start values).
 * HP, Stamina and Mana keep their current values unless a falling maximum clamps them.
 */
export function RecomputeLiveStats(ctx, entity) {
  const live = entity.liveStats;
  if (!live) return;
  const { base, boosts } = live;
  const heldBefore = heldPools(entity);
  const attributes = liveAttributes(base.attributes, boosts);
  const delta = id => rowValue(ctx, entity, id, attributes) - rowValue(ctx, entity, id, base.attributes);
  const poolBase = base.poolAttributes || base.attributes;
  const poolAttributes = base.poolAttributes ? liveAttributes(poolBase, boosts) : attributes;
  const poolDelta = id => rowValue(ctx, entity, id, poolAttributes) - rowValue(ctx, entity, id, poolBase);
  entity.attributes = attributes;
  if (entity.derivedStats)
  {
    entity.derivedStats = DerivedStatValues(ctx, entity, attributes) || entity.derivedStats;
  }
  if (entity === ctx.player && ctx.attributes) {
    ctx.attributes = { ...ctx.attributes, ...attributes };
  }
  // Ratings, and the attribute row the per-source readers sum.
  if (entity.ratings) for (const id of RATING_IDS) if (Number.isFinite(base.ratings[id])) entity.ratings[id] = whole(base.ratings[id] + delta(id));
  const source = attributeRow(entity);
  if (source && base.attributeRow) for (const id of RATING_IDS) source[id] = whole(base.attributeRow[id] + delta(id));
  if (Number.isFinite(base.poiseMeterMax) && entity.poiseMeter) entity.poiseMeter.max = whole(base.poiseMeterMax + delta('poise'));
  // Live attribute deltas change capacity. Only ordinary resource effects or turn refills can add to the held amount.
  if (Number.isFinite(base.maxHp)) resize(entity, 'maxHp', Math.max(1, whole(base.maxHp + poolDelta('hp'))), ['hp']);
  if (Number.isFinite(base.maxStamina)) resize(entity, 'maxStamina', whole(base.maxStamina + poolDelta('stamina')), ['stamina', 'fixCoreStaminaRemaining']);
  const energyMax = Object.getOwnPropertyDescriptor(entity, 'energyMax');
  if (Number.isFinite(base.energyMax) && energyMax && !turnStaminaAliasData(entity, 'energyMax', energyMax)) {
    const energyStat = ctx.combatExpansionVersion === 2 ? 'stamina' : 'energy';
    resize(entity, 'energyMax', whole(base.energyMax + poolDelta(energyStat)), ['energy']);
  }
  if (Number.isFinite(base.maxMana)) resize(entity, 'maxMana', whole(base.maxMana + poolDelta('mana')), ['mana']);
  // Poise and Ward pools move by the same rating delta their maxima were priced from at the fight start.
  if (entity.persistentPoise && Number.isFinite(base.persistentPoiseMax)) {
    // Barrier and Ward stacks add their Poise on top (persistentPoise.barrierBonus, SPEC 4.1a). With a rating table the maximum comes from the
    // same source syncPoiseMaximum uses (rating maximum + bonus), so the stored base format (a fight saved by 0.7.4.216 holds the bonus in it)
    // no longer matters; otherwise the fight-start base plus the rating delta, plus the bonus.
    const max = livePoiseMaximum(
      ctx,
      entity,
      base,
      delta('poise'),
    );
    entity.persistentPoise.value = clamp(entity.persistentPoise.value + Math.max(0, max - entity.persistentPoise.max), max);
    entity.persistentPoise.max = max;
  }
  if (entity.persistentWard && Number.isFinite(base.persistentWardMax) && base.persistentWardMax > 0) {
    const max = whole(base.persistentWardMax + delta('ward'));
    entity.persistentWard.value = clamp(entity.persistentWard.value + Math.max(0, max - entity.persistentWard.max), max);
    entity.persistentWard.max = max;
  }
  // Hand size and draw (the player's).
  if (entity === ctx.player) {
    if (configuredCombat(ctx)) ctx.handMax = profileHandSize(ctx);
    else if (ctx.handRules) ctx.handMax = scaledCards(handRow(ctx.handRules, 'handSize'), ctx.attributes, ctx.characterLevel);
    if (ctx.registries && Number.isFinite(base.drawPerTurn)) {
      const draw = Math.max(0, base.drawPerTurn + poolDelta('draw'));
      entity.drawPerTurn = draw;
      ctx.drawPerTurn = Number.isFinite(base.combatDrawPerTurn) ? Math.max(0, base.combatDrawPerTurn + poolDelta('draw')) : ctx.drawPerTurn;
    }
  }
  refreshFedPools(ctx, entity, heldBefore);
}

// Held amounts that follow their pool's fed maximum: [pool id, held field, floor].
const FED_HELD_POOLS = [['hp', 'hp', 1], ['stamina', 'stamina', 0], ['mana', 'mana', 0]];
const MAX_FIELD = { hp: 'maxHp', stamina: 'maxStamina', mana: 'maxMana' };

// The held amounts before a recompute resizes anything.
function heldPools(entity)
{
  return Object.fromEntries(FED_HELD_POOLS.map(([id, field]) => [field, entity[field]]));
}

// A custom stat that feeds a pool.* modifier changed with the attributes, so the pools follow it now.
// The maxima were just reset from the fight-start base, which holds the deltas applied back then, so
// the recorded deltas are rewound to those for the reapply; held amounts move by the real change.
function refreshFedPools(ctx, entity, held)
{
  if (!entity.derivedStats)
  {
    return;
  }
  const check = ctx.evalPredicate
    ? pred => ctx.evalPredicate(pred, { owner: entity })
    : null;
  const recorded = entity._appliedPoolDeltas;
  const baseline = entity.liveStats?.base?.appliedPoolDeltas;
  if (!recorded || !baseline)
  {
    ApplyPoolModifiersToEntity(ctx, entity, check);
    return;
  }
  entity._appliedPoolDeltas = { ...recorded, ...baseline };
  ApplyPoolModifiersToEntity(ctx, entity, check);
  for (const [id, field, floor] of FED_HELD_POOLS)
  {
    const gained = (entity._appliedPoolDeltas[id] || 0) - (recorded[id] || 0);
    if (Number.isFinite(held[field]) && Number.isFinite(entity[MAX_FIELD[id]]))
    {
      entity[field] = Math.min(entity[MAX_FIELD[id]], Math.max(floor, held[field] + gained));
    }
  }
  if (Number.isFinite(entity.stamina))
  {
    entity.energy = entity.stamina;
  }
}

// Equipment changes move the permanent vessel alongside the active vessel.
export function ShiftLiveEquipmentPools(entity, before, after) {
  const base = entity.liveStats?.base;
  if (!base) return;
  const staminaDelta = (after.maxStamina || 0) - (before.maxStamina || 0);
  base.maxHp = Math.max(1, base.maxHp + (after.maxHp || 0) - (before.maxHp || 0));
  base.maxMana = Math.max(0, base.maxMana + (after.maxMana || 0) - (before.maxMana || 0));
  base.maxStamina = Math.max(0, base.maxStamina + staminaDelta);
  if (Number.isFinite(base.energyMax)) base.energyMax = Math.max(0, base.energyMax + staminaDelta);
  if (after.drawPerTurn !== undefined) {
    const drawDelta = after.drawPerTurn - before.drawPerTurn;
    base.drawPerTurn += drawDelta;
    if (Number.isFinite(base.combatDrawPerTurn)) base.combatDrawPerTurn += drawDelta;
  }
  if (after.attributes) {
    const priorPoolAttributes = base.poolAttributes || base.attributes;
    base.poolAttributes = Object.fromEntries(Object.entries(priorPoolAttributes).map(([id, value]) => [
      id, value + (after.attributes[id] || 0) - (before.attributes[id] || 0),
    ]));
  }
}

export function LiveEquipmentPoolMaximum(ctx, entity, field, nextMax) {
  const live = entity.liveStats;
  if (!live) return nextMax;
  const stat = { maxHp: 'hp', maxMana: 'mana', maxStamina: 'stamina' }[field];
  const permanent = live.base.poolAttributes || live.base.attributes;
  const attributes = liveAttributes(permanent, live.boosts);
  const delta = rowValue(ctx, entity, stat, attributes) - rowValue(ctx, entity, stat, permanent);
  return Math.max(field === 'maxHp' ? 1 : 0, whole(live.base[field] + delta));
}

/**
 * ChangeAttribute(ctx, entity, id, amount, { thisTurn }) — add `amount` (negative lowers) to one attribute of `entity` for the rest of
 * the fight, or until the end of its turn with `thisTurn`, and re-derive everything that reads it at once. Stacks per call.
 */
export function ChangeAttribute(ctx, entity, authoredId, amount, { thisTurn = false } = {})
{
  const validIds = AttributeIdsOf(ctx);
  // A card or save authored on a retired attribute raises the heir its migration names.
  const id = validIds.includes(authoredId)
    ? authoredId
    : AttributeHeir(authoredId, ctx?.registries);
  if (!entity || !validIds.includes(id) || !Number.isFinite(amount) || amount === 0) return false;
  const live = ensure(ctx, entity);
  live.boosts[id] = (live.boosts[id] || 0) + amount;
  if (thisTurn) live.turnBoosts[id] = (live.turnBoosts[id] || 0) + amount;
  RecomputeLiveStats(ctx, entity);
  ctx.emit?.('attributeChanged', { targetId: entity.id, attribute: id, amount, value: LiveAttribute(entity, id), thisTurn });
  return true;
}

/** ClearTurnAttributeBoosts(ctx, entity) — the end of the owner's turn takes back the boosts made `thisTurn`. */
export function ClearTurnAttributeBoosts(ctx, entity) {
  const live = entity?.liveStats;
  if (!live || !Object.keys(live.turnBoosts).length) return;
  for (const [id, amount] of Object.entries(live.turnBoosts)) live.boosts[id] = (live.boosts[id] || 0) - amount;
  live.turnBoosts = {};
  RecomputeLiveStats(ctx, entity);
}

/**
 * RestoreLiveStats(ctx) — the fight is over: every entity's attributes and derived values return to what the fight began with
 * (HP keeps the damage taken but is trimmed to the restored maximum). Idempotent.
 */
export function RestoreLiveStats(ctx) {
  for (const entity of [ctx.player, ...(ctx.enemies || [])]) {
    if (!entity?.liveStats) continue;
    entity.liveStats.boosts = {};
    entity.liveStats.turnBoosts = {};
    RecomputeLiveStats(ctx, entity);
    delete entity.liveStats;
  }
}
