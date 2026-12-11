// src/content/hitFx.js — how a struck figure flashes, squashes and recoils, as data.
// The numbers are authored in games/ashenspire/content/combatFeel.json (see CONTENT-NOTES.md,
// "Combat feel"); this file freezes them, turns them into CSS custom properties and checks them.
import { combatFeel } from './generated/combatFeel.js';

const { cssVars, issues: issueText, limits, squashClass, pxUnit, percentScale } = combatFeel.hitFxInternals;
const PLACEHOLDER = /\{(\w+)\}/g;
const MIN_EXCLUSIVE = 0;
const MIN_INCLUSIVE = 0;
const NO_SQUASH = 1;
const MIN_HEAVY_HP = 1;

const { style, ms, heavyMs, heavyMinHp, tintEnd, filters, maskColors, maskOpacity } = combatFeel.hitFlash;

export const HIT_FLASH = Object.freeze({
  style,
  ms,
  heavyMs,
  heavyMinHp,
  tintEnd,
  filters: Object.freeze({ ...filters }),
  maskColors: Object.freeze({ ...maskColors }),
  maskOpacity: Object.freeze({ ...maskOpacity }),
});

/** HitFlashMaskColor(flash?) → the colour the player figure's canvas tint is painted in. */
export function HitFlashMaskColor(flash = HIT_FLASH)
{
  return flash.maskColors[flash.style];
}

const { scaleX, scaleY, origin } = combatFeel.squash;

export const SQUASH = Object.freeze({ scaleX, scaleY, origin });

export const SQUASH_CLASS = squashClass;

// A squash of 1 by 1 changes nothing, so the figure keeps its own transform origin.
export function IsSquashed(squash = SQUASH)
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
 * ShakeAllowed(hpLost, targetMaxHp?, crit?, minShare?) → whether a hit shakes the screen at all.
 * A hit on a broken target (crit) always shakes; so does any hit while the max HP is unknown.
 */
export function ShakeAllowed(hpLost, targetMaxHp = 0, crit = false, minShare = SHAKE_MIN_SHARE)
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

function fill(text, values)
{
  return text.replace(PLACEHOLDER, (match, key) => values[key]);
}

/** HitFxCssVars(flash?, squash?, knockback?) → the custom properties the hit keyframes read, as { name: value }. */
export function HitFxCssVars(flash = HIT_FLASH, squash = SQUASH, knockback = KNOCKBACK_PX)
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
    [styleNames.every((name) => isShare(flash.maskOpacity?.[name])), issueText.maskOpacity],
    [Number.isFinite(flash.ms) && flash.ms > MIN_EXCLUSIVE, issueText.ms],
    [Number.isFinite(flash.heavyMs) && flash.heavyMs >= flash.ms, issueText.heavyMs],
    [Number.isInteger(flash.heavyMinHp) && flash.heavyMinHp >= MIN_HEAVY_HP, issueText.heavyMinHp],
    [isShare(flash.tintEnd), issueText.tintEnd],
  ];
}

const PERCENT = /(-?[\d.]+)%/g;

// The squash pivot as fractions of the figure box, from the origin text ("50% 100%").
function originFractions(origin)
{
  const text = String(origin ?? '');
  const [across, down] = [...text.matchAll(PERCENT)].map((match) => Number(match[1]) / percentScale);
  return { across, down };
}

// Only two percentages ("50% 100%") draw on canvas; keywords such as center would give no pivot.
function originIsValid(origin)
{
  const { across, down } = originFractions(origin);
  return Number.isFinite(across) && Number.isFinite(down);
}

function squashChecks(squash)
{
  const range = { min: limits.scaleMin, max: limits.scaleMax };
  return [
    [scaleInRange(squash.scaleX), fill(issueText.squashX, range)],
    [scaleInRange(squash.scaleY), fill(issueText.squashY, range)],
    [originIsValid(squash.origin), issueText.squashOrigin],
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

/** HitFxIssues(flash?, squash?, knockback?, shakeMinShare?) → problems with the hit-feel rows; [] is valid. */
export function HitFxIssues(
  flash = HIT_FLASH,
  squash = SQUASH,
  knockback = KNOCKBACK_PX,
  shakeMinShare = SHAKE_MIN_SHARE,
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
    shareCheck,
  ];
  return checks.filter(([valid]) => !valid).map(([, message]) => message);
}

/**
 * HitSquashBox(box, weight, squash?) → the box { left, top, width, height } squashed toward the
 * pivot. weight is 0..1 (0 = untouched, 1 = the full squash); 1 by 1 leaves the box as it was.
 */
export function HitSquashBox(box, weight, squash = SQUASH)
{
  const scaleX = 1 + (squash.scaleX - 1) * weight;
  const scaleY = 1 + (squash.scaleY - 1) * weight;
  if (!originIsValid(squash.origin))
  {
    return box;
  }
  const { across, down } = originFractions(squash.origin);
  const width = box.width * scaleX;
  const height = box.height * scaleY;
  return {
    left: box.left + (box.width - width) * across,
    top: box.top + (box.height - height) * down,
    width,
    height,
  };
}

/** HitRecoilDistance(heavy, knockback?) → the canvas knock-back in px, negative = away from enemies. */
export function HitRecoilDistance(heavy, knockback = KNOCKBACK_PX)
{
  const distance = heavy ? knockback.playerHeavy : knockback.player;
  return 0 - distance;
}

/** HitFlashMaskOpacity(flash?) → how solid the canvas tint is for the chosen style. */
export function HitFlashMaskOpacity(flash = HIT_FLASH)
{
  return flash.maskOpacity[flash.style];
}

/** HitTintActive(progress, flash?) → whether the tint is still on at this 0..1 point of the reaction. */
export function HitTintActive(progress, flash = HIT_FLASH)
{
  return progress < flash.tintEnd;
}

/** IsHeavyHit(hpLost, flash?) → whether a hit that cost this much HP recoils and flashes as heavy. */
export function IsHeavyHit(hpLost, flash = HIT_FLASH)
{
  return hpLost >= flash.heavyMinHp;
}
