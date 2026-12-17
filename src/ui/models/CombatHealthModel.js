import { ChannelLabel } from '../../model/damageChannels.js';
import { t, UiFullText } from '../strings.js';
import { activeCombatStance } from '../../model/combatTacticsDisplay.js';
import { ACTION_SIGILS } from '../../content/combatSigils.js';
import { stanceRatingBonus } from '../../model/stanceRules.js';
import { mechanics } from '../../framework/data/mechanics.js';
import { reflectReducePct, reflectReturnPct } from '../../engine/guardStacks.js';
import { CounterStackPercent } from './CounterStackPercentModel.js';
import { healthGuardTone } from '../../model/blockPresentation.js';
import { HeldStanceLook } from '../../model/stanceLook.js';
// Presentation only: callers supply the live protection values. HP fill
// always represents health, never protection added to the health numerator.
// Defense badges read Block (the Defense badge, owner 2026-10-18), Poise, Evade, Ward, Precision, Counter and Reflect before HP. Poise also
// retains its gold HP trim and value/max accessible label.
/** The Poise bar shows Poise LEFT. A `drains` bar (the Core pool) already is Poise left; a fill-up meter is inverted so the bar starts full and drains. Display only: cur and max are untouched, a 0/0 bar stays an empty trough. */
export const PoiseBarRemaining = bar => bar.drains
  ? { ...bar, shownCur: bar.cur }
  : { ...bar, pct: bar.max > 0 ? Math.max(0, Math.min(100, 100 - bar.pct)) : 0, shownCur: Math.max(0, bar.max - bar.cur) };
/** The near-break pulse: a fill-up bar at 75% or more, a draining bar at 25% or less. */
export const PoiseNearBreak = bar => bar.id === 'poise' && bar.max > 0 && (bar.drains ? bar.cur > 0 && bar.cur <= bar.max * 0.25 : bar.cur >= bar.max * 0.75);
/** Poise left { value, max } for the inspector rows: the Core pool when present, else the fill-up meter inverted. */
export const PoiseLeft = (v, entity) => {
  const pool = v?.persistentPoise || entity?.persistentPoise;
  if (pool && typeof pool === 'object') return Number.isFinite(pool.max) && pool.max > 0 ? { value: Math.max(0, pool.value || 0), max: pool.max } : { value: 0, max: 0 };
  const max = v?.poiseMeter?.max || entity?.poiseMeter?.max || 0;
  return { value: Math.max(0, max - (v?.poiseMeter?.value || 0)), max };
};
const count = value => Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

/**
 * Bonus Poise (Owner, 2026-11-15): Poise above the base maximum (Barrier stacks, "Gain N Poise") shown apart from it. `pool` is a Core Poise pool
 * ({ value, max, barrierBonus }); `max` includes the bonus maximum. Returns { base, shown, bonus, max, value } while the current Poise
 * is above the base maximum, else null (the bar and number read as usual).
 */
export function PoiseBonusView(pool) {
  const bonusMax = count(pool?.barrierBonus);
  if (!(bonusMax > 0)) return null;
  const max = count(pool.max), value = count(pool.value), base = Math.max(0, max - bonusMax);
  const bonus = Math.max(0, value - base);
  return bonus > 0 ? Object.freeze({ base, shown: Math.min(value, base), bonus, max, value }) : null;
}

/**
 * Ward health buffer (Owner, 2026-11-24): Ward points sit on the HP bar past current HP (`+N` in blue).
 * Returns { hp, maxHp, ward, totalMax, hpPct, wardFromPct, wardWidthPct } while wardHp > 0, else null.
 */
export function HealthWardView(hp, maxHp, wardHp) {
  const ward = count(wardHp);
  if (!(ward > 0)) return null;
  const curHp = count(hp);
  const baseMax = Math.max(1, count(maxHp));
  const totalMax = Math.max(baseMax, curHp + ward);
  const hpPct = Math.round(1000 * curHp / totalMax) / 10;
  const wardWidthPct = Math.round(1000 * ward / totalMax) / 10;
  return Object.freeze({ hp: curHp, maxHp: baseMax, ward, totalMax, hpPct, wardFromPct: hpPct, wardWidthPct });
}

export function combatHealthModel({ defense = 0, ward = 0, barrier = 0, wardStacks = 0, maxHp = 0, poise = 0, poiseMax = 0, wardPool, wardBlock = 0, evasion = null, precision = null, counterStacks = 0, counterDecay = mechanics.counter.decayPerTurn, enemyCounter = false, reflectStacks = 0 } = {}) {
  const shield = count(defense);
  const arcaneWard = count(ward);
  const warded = count(wardBlock);
  const charged = count(barrier);
  const poised = count(poise);
  // Ward status (SPEC 4.1a): the Poise badge turns purple, and Poise is drawn over the HP bar in HP points (10 Poise on a 50 HP bar = 20%).
  const wardActive = count(wardStacks) > 0;
  const poiseOverlayPct = wardActive && poised > 0 && count(maxHp) > 0 ? Math.min(100, Math.round(1000 * poised / count(maxHp)) / 10) : 0;
  // Without the Barrier-free pool, the badge total less Barrier is the Ward pool.
  const pool = wardPool === undefined ? Math.max(0, arcaneWard - charged) : count(wardPool);
  return Object.freeze({
    shield, ward: arcaneWard, barrier: charged, poise: poised, poiseMax: Math.max(poised, count(poiseMax)),
    guard: healthGuardTone({ barrier: charged, defense: shield, wardPool: pool }),
    protected: shield > 0,
    warded: arcaneWard > 0,
    poised: poised > 0,
    wardActive, wardStacks: count(wardStacks), poiseOverlayPct,
    poiseLabel: poised > 0 ? t('combat.protection.poiseValue', { value: poised, max: Math.max(poised, count(poiseMax)) }) : null,
    badges: [
      // Row order (owner 2026-11-01): Block, Poise, Evasion, then the status-like stacks (Ward, Precision, Counter, Reflect).
      ...(shield > 0 ? [{ kind: 'shield', label: t('combat.protection.block'), value: shield }] : []),
      ...(poised > 0 ? [{ kind: 'poise', label: t('combat.protection.poise'), value: poised, ...(wardActive ? { ward: true, wardStacks: count(wardStacks) } : {}) }] : []),
      ...(Number.isFinite(evasion) && count(evasion) > 0 ? [{ kind: 'evade', label: t('card.tags.evade'), value: count(evasion) }] : []),
      ...(arcaneWard > 0 ? [{ kind: 'ward', label: t('combat.protection.ward'), value: arcaneWard, barrier: charged, wardBlock: warded }] : []),
      ...(Number.isFinite(precision) && count(precision) > 0 ? [{ kind: 'precision', label: t('card.tags.precision'), value: count(precision) }] : []),
      // Counter and Reflect stacks (owner 2026-10-31): plain counts on the entity, shown only while above zero.
      ...(count(counterStacks) > 0 ? [{ kind: 'counter', glyph: 'riposte', label: t('combat.protection.counter'), value: count(counterStacks),
        // An enemy's Counter badge (theme B, 2026-11-17) counts the uses of its armed Counter; its stacks add nothing to the return.
        help: enemyCounter ? UiFullText('combat.protection.counterEnemy', { stacks: count(counterStacks), decay: counterDecay })
          : UiFullText('combat.protection.counter', { stacks: count(counterStacks), stackPercent: CounterStackPercent(), decay: counterDecay }) }] : []),
      ...(count(reflectStacks) > 0 ? [{ kind: 'reflect', label: t('combat.protection.reflect'), value: count(reflectStacks),
        help: UiFullText('combat.protection.reflect', { reduce: reflectReducePct(count(reflectStacks)), back: reflectReturnPct(count(reflectStacks)) }) }] : []),
    ],
  });
}

export const BADGE_SLOTS = 3;

/**
 * Which badges a row draws (owner 2026-11-01): at most 3 slots. With 3 or fewer, all show; with more, the first 2 show and the
 * third slot is a `+N` overflow badge (N = total - 2) whose text lists the hidden badges as "label value". Pure; `badges` stays whole.
 * Returns { shown, overflow } where overflow is null or { kind: 'overflow', label: '+N', value: '', count, hidden, text }.
 */
export function visibleBadges(badges, slots = BADGE_SLOTS) {
  const list = Array.isArray(badges) ? badges : [];
  if (list.length <= slots) return { shown: list, overflow: null };
  const shown = list.slice(0, slots - 1);
  const hidden = list.slice(slots - 1);
  const names = hidden.map(b => `${b.label}${b.value === '' || b.value == null ? '' : ` ${b.value}`}`);
  const label = `+${hidden.length}`;
  return { shown, overflow: { kind: 'overflow', label, value: label, count: hidden.length, hidden, names, text: names.join(', ') } };
}

/**
 * A fighter's stance summary (the badge is gone, owner 2026-11-05; this data builder has no caller in the UI now and is covered by tests only), or null (no stance, or not Core 2): { maneuver, label, help } with
 * help "Stance: Counter · +1 STR, +3 DEX" built from the same rating bonuses the card inspector words.
 * `ctx` carries { registries, combatExpansionVersion: 2, stanceRules } as the card inspector builds it.
 */
export function stanceBadgeFor(entity, ctx) {
  const stance = activeCombatStance(entity);
  if (!stance || stance.staggered || ctx?.combatExpansionVersion !== 2) return null;
  const triangleLabel = HeldStanceLook(ctx?.registries, stance)?.label;
  const sigilId = stance.maneuver === 'evade' ? 'defense' : stance.maneuver;
  const capitalised = String(stance.maneuver).replace(/^\w/, c => c.toUpperCase());
  const label = triangleLabel || ACTION_SIGILS[sigilId]?.label || capitalised;
  const bonuses = ['ar', 'pr', 'dr', 'ward'].map(id => [id, stanceRatingBonus(ctx, { combatStance: stance }, id)])
    .filter(([, amount]) => amount > 0).map(([id, amount]) => `+${amount} ${id === 'ward' ? 'Ward' : ChannelLabel(id)}`);
  return { maneuver: stance.maneuver, label, help: `Stance: ${label}${bonuses.length ? ` · ${bonuses.join(', ')}` : ''}` };
}
