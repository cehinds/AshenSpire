// src/content/hitFx.js — how a struck figure flashes, squashes and recoils, as data.
// The numbers are authored in games/ashenspire/content/combatFeel.json (see CONTENT-NOTES.md,
// "Combat feel"); this file freezes them, turns them into CSS custom properties and checks them.
import { combatFeel } from './generated/combatFeel.js';

const { cssVars, issues: issueText, limits, squashClass, pxUnit } = combatFeel.hitFxInternals;
const { critClass, colorPattern } = combatFeel.hitFxInternals;
const PLACEHOLDER = /\{(\w+)\}/g;
const MIN_EXCLUSIVE = 0;
const MIN_INCLUSIVE = 0;
const NO_SQUASH = 1;

const { style, ms, heavyMs, tintEnd, filters, maskColors } = combatFeel.hitFlash;

export const HIT_FLASH = Object.freeze({
  style,
  ms,
  heavyMs,
  tintEnd,
  filters: Object.freeze({ ...filters }),
  maskColors: Object.freeze({ ...maskColors }),
});

/** hitFlashMaskColor(flash?) → the colour the player figure's canvas tint is painted in. */
export function hitFlashMaskColor(flash = HIT_FLASH)
{
  return flash.maskColors[flash.style];
}

const { scaleX, scaleY, origin } = combatFeel.squash;

export const SQUASH = Object.freeze({ scaleX, scaleY, origin });

export const SQUASH_CLASS = squashClass;

const { color: critColor, scale: critScale } = combatFeel.critNumber;

export const CRIT_NUMBER = Object.freeze({ color: critColor, scale: critScale });

/** critNumberCssVars(crit?) → the custom properties the crit number's CSS reads, as { name: value }. */
export function critNumberCssVars(crit = CRIT_NUMBER)
{
  return {
    [cssVars.critColor]: crit.color,
    [cssVars.critScale]: String(crit.scale),
  };
}

/** critPopBoost(element, crit?) → how much bigger than a normal number this floater pops (1 = same). */
export function critPopBoost(element, crit = CRIT_NUMBER)
{
  return element.classList.contains(critClass)
    ? crit.scale
    : NO_SQUASH;
}

// A squash of 1 by 1 changes nothing, so the figure keeps its own transform origin.
export function isSquashed(squash = SQUASH)
{
  return squash.scaleX !== NO_SQUASH || squash.scaleY !== NO_SQUASH;
}

const KNOCKBACK_VARS = {
  enemy: cssVars.knockbackEnemy,
  player: cssVars.knockbackPlayer,
  enemyHeavy: cssVars.knockbackEnemyHeavy,
  playerHeavy: cssVars.knockbackPlayerHeavy,
};

export const KNOCKBACK_PX = Object.freeze(
  Object.fromEntries(Object.keys(KNOCKBACK_VARS).map((key) => [key, combatFeel.knockbackPx[key]])),
);

export const SHAKE_MIN_SHARE = combatFeel.shakeMinShare;

/**
 * shakeAllowed(hpLost, targetMaxHp?, crit?, minShare?) → whether a hit shakes the screen at all.
 * A hit on a broken target (crit) always shakes; so does any hit while the max HP is unknown.
 */
export function shakeAllowed(hpLost, targetMaxHp = 0, crit = false, minShare = SHAKE_MIN_SHARE)
{
  if (!(hpLost > 0))
  {
    return false;
  }
  if (crit || minShare <= MIN_INCLUSIVE || !(targetMaxHp > 0))
  {
    return true;
  }
  return hpLost / targetMaxHp >= minShare;
}

export function fill(text, values)
{
  return text.replace(PLACEHOLDER, (match, key) => values[key]);
}

/** hitFxCssVars(flash?, squash?, knockback?) → the custom properties the hit keyframes read, as { name: value }. */
export function hitFxCssVars(flash = HIT_FLASH, squash = SQUASH, knockback = KNOCKBACK_PX)
{
  const knockbackVars = Object.entries(KNOCKBACK_VARS).map(
    ([key, name]) => [name, `${knockback[key]}${pxUnit}`],
  );
  return {
    ...Object.fromEntries(knockbackVars),
    [cssVars.tintFilter]: flash.filters[flash.style],
    [cssVars.tintEnd]: String(flash.tintEnd),
    [cssVars.squashX]: String(squash.scaleX),
    [cssVars.squashY]: String(squash.scaleY),
    [cssVars.squashOrigin]: squash.origin,
  };
}

const scaleInRange = (scale) => Number.isFinite(scale)
  && scale >= limits.scaleMin
  && scale <= limits.scaleMax;

const isShare = (value) => Number.isFinite(value) && value > MIN_EXCLUSIVE && value <= 1;

// Each check is [valid, message]; the message may name {names}, {min}, {max} or {key}.
function flashChecks(flash)
{
  const styleNames = Object.keys(flash.filters ?? {});
  return [
    [styleNames.includes(flash.style), fill(issueText.style, { names: styleNames.join() })],
    [styleNames.every((name) => Boolean(flash.maskColors?.[name])), issueText.maskColor],
    [Number.isFinite(flash.ms) && flash.ms > MIN_EXCLUSIVE, issueText.ms],
    [Number.isFinite(flash.heavyMs) && flash.heavyMs >= flash.ms, issueText.heavyMs],
    [isShare(flash.tintEnd), issueText.tintEnd],
  ];
}

function squashChecks(squash)
{
  const range = { min: limits.scaleMin, max: limits.scaleMax };
  return [
    [scaleInRange(squash.scaleX), fill(issueText.squashX, range)],
    [scaleInRange(squash.scaleY), fill(issueText.squashY, range)],
    [Boolean(squash.origin), issueText.squashOrigin],
  ];
}

function critChecks(crit)
{
  const range = { min: limits.critScaleMin, max: limits.critScaleMax };
  const scaleValid = Number.isFinite(crit.scale)
    && crit.scale >= limits.critScaleMin
    && crit.scale <= limits.critScaleMax;
  return [
    [new RegExp(colorPattern).test(crit.color), issueText.critColor],
    [scaleValid, fill(issueText.critScale, range)],
  ];
}

function knockbackChecks(knockback)
{
  return Object.keys(KNOCKBACK_VARS).map((key) =>
  {
    const distance = knockback[key];
    const valid = Number.isFinite(distance)
      && distance >= MIN_INCLUSIVE
      && distance <= limits.knockbackMaxPx;
    return [valid, fill(issueText.knockback, { key, max: limits.knockbackMaxPx })];
  });
}

/** hitFxIssues(flash?, squash?, knockback?, shakeMinShare?, crit?) → problems with the hit-feel rows; [] is valid. */
export function hitFxIssues(
  flash = HIT_FLASH,
  squash = SQUASH,
  knockback = KNOCKBACK_PX,
  shakeMinShare = SHAKE_MIN_SHARE,
  crit = CRIT_NUMBER,
)
{
  const shareCheck = [
    Number.isFinite(shakeMinShare) && shakeMinShare >= MIN_INCLUSIVE && shakeMinShare <= 1,
    issueText.shakeMinShare,
  ];
  const checks = [
    ...flashChecks(flash),
    ...squashChecks(squash),
    ...knockbackChecks(knockback),
    ...critChecks(crit),
    shareCheck,
  ];
  return checks.filter(([valid]) => !valid).map(([, message]) => message);
}
