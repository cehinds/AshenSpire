// Rendering quality is independent of combat rules and saved motion choices.
//
// ONE SWITCH (owner, 2026-10-30): the General → Combat "Effects" toggle (default in
// balance.ui.effects.default). On renders everything (quality 'full'); off is the light, still, fully
// informative game (quality 'lite'). The older Rendering quality row
// (`performanceMode`) folded into it: a profile that had explicitly chosen
// 'full' keeps its animated look as `effects: true`; a profile that never chose
// reads the authored default, balance.ui.effects.default.

import { balance } from '../content/balance.js';

const EFFECTS_DEFAULT = balance.ui.effects.default;

/** The fighter-motion sub-options, each default ON, each independent of Effects. */
export const MOTION_KEYS = Object.freeze(['motionAttack', 'motionHit', 'motionIdle', 'motionDefeat']);

/** motionFlags(settings) → { attack, hit, idle, defeat } booleans: true when that fighter motion plays. */
export function motionFlags(settings = {}) {
  return Object.fromEntries(MOTION_KEYS.map(key => [key.slice(6).toLowerCase(),
    key === 'motionIdle' ? resolveMotionIdle(settings) : settings[key] !== false]));
}

/**
 * The Effects sub-switches (owner, 2026-11-19), each default ON and each read only
 * while the Effects master is on. Kind → settings key.
 */
export const FX_KEYS = Object.freeze({ glow: 'fxGlow', sparks: 'fxSparks', flash: 'fxFlash', hitstop: 'fxHitStop' });

/** FxFlags(settings) → { glow, sparks, flash, hitstop } booleans: true when that effect plays (master on and sub-switch on). */
export function FxFlags(settings = {}) {
  const master = effectsEnabled(settings);
  return Object.fromEntries(Object.entries(FX_KEYS).map(([kind, key]) => [kind, master && settings[key] !== false]));
}

/** FxOff(kind) → true when Effects is off or that sub-switch is off (root `data-fx-<kind>="off"`); kind is glow|sparks|flash|hitstop. */
export function FxOff(kind) {
  if (effectsOff()) return true;
  return typeof document !== 'undefined' && document.documentElement?.dataset[`fx${kind[0].toUpperCase()}${kind.slice(1)}`] === 'off';
}

/**
 * Blur and shadows (owner, 2026-11-20): two device-local choices, each 'auto', 'on'
 * or 'off', independent of the Effects master. Auto keeps the phones-only rule
 * (styles/perf-lite.css strips them on a phone with Effects off); on keeps them and
 * off strips them on any device. Kind → settings key.
 */
export const SURFACE_KEYS = Object.freeze({ blur: 'fxBlur', shadows: 'fxShadows' });
export const SURFACE_CHOICES = Object.freeze(['auto', 'on', 'off']);

/** SurfaceFlags(settings) → { blur, shadows }: 'on' or 'off' when the player forced it, null for Auto (no root flag). */
export function SurfaceFlags(settings = {}) {
  return Object.fromEntries(Object.entries(SURFACE_KEYS).map(([kind, key]) =>
    [kind, settings[key] === 'on' || settings[key] === 'off' ? settings[key] : null]));
}

/**
 * EffectsSummary(settings) → { on, count, total }: the Effects master and how many of
 * its visual sub-switches are on (the four FX_KEYS, screen shake and ambient).
 * The Settings button reads it ("On · 5 of 6").
 */
export function EffectsSummary(settings = {}) {
  const parts = [...Object.values(FX_KEYS).map(key => settings[key] !== false),
    settings.screenShake !== false, settings.ambient !== 'off'];
  return { on: effectsEnabled(settings), count: parts.filter(Boolean).length, total: parts.length };
}

/** coarsePointer() → true on a touch-first device. The one matchMedia read, here so tests can stub it. */
export function coarsePointer() {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/** resolveMotionIdle(settings) → idle motion: an explicit saved boolean wins; else off on touch devices (battery), on elsewhere. */
export function resolveMotionIdle(settings = {}) {
  return typeof settings.motionIdle === 'boolean' ? settings.motionIdle : !coarsePointer();
}

/** effectsEnabled(settings) → the saved Effects choice; else Full quality reads as on; else the authored default. */
export function effectsEnabled(settings = {}) {
  if (typeof settings.effects === 'boolean') return settings.effects;
  if (settings.performanceMode === 'full') return true;
  return EFFECTS_DEFAULT;
}

/**
 * migrateEffectsSetting(settings) → true when it changed `settings`. The one-time
 * migration: a saved explicit `performanceMode: 'full'` becomes `effects: true`
 * and the retired key is dropped. Idempotent.
 */
export function migrateEffectsSetting(settings) {
  if (!settings || !Object.hasOwn(settings, 'performanceMode')) return false;
  if (typeof settings.effects !== 'boolean' && settings.performanceMode === 'full') settings.effects = true;
  delete settings.performanceMode;
  return true;
}

/** liteRendering() → true when Effects is off (root `data-effects="off"`); the old Lite quality is that same state. */
export function liteRendering() {
  return typeof document !== 'undefined' && document.documentElement?.dataset.effects === 'off';
}

/** OutlineTargetSilhouette() → true when a target silhouette must be drawn as an outline, not a filter-tinted copy:
 * under Lite, or when Shadows is forced Off (its filter reset would strip the tint and leave an uncoloured copy). */
export function OutlineTargetSilhouette() {
  return liteRendering() || (typeof document !== 'undefined' && document.documentElement?.dataset.fxShadows === 'off');
}

/** effectsOff() → true when the Effects switch is off (root `data-effects="off"`, set at boot by main.js; absent in bare test DOMs reads as on). */
export function effectsOff() {
  return typeof document !== 'undefined' && document.documentElement?.dataset.effects === 'off';
}

/** motionOff(kind) → true when that fighter-motion option is off; kind is attack|hit|idle|defeat. */
export function motionOff(kind) {
  return typeof document !== 'undefined' && !!document.body?.classList.contains(`motion-${kind}-off`);
}

// PACING IS NOT EFFECTS (owner review, 2026-10-30): Auto pace is Fast on a touch screen and Normal elsewhere,
// whatever the Effects switch says, so action words and callouts last as long as they always did.
export function resolveCombatPacing(settings = {}, coarse = false) {
  return ['slow', 'normal', 'fast', 'instant'].includes(settings.animSpeed)
    ? settings.animSpeed : coarse ? 'fast' : 'normal';
}
