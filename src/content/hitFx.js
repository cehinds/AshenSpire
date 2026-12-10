// src/content/hitFx.js — how a struck figure flashes, squashes and recoils, as data.
// The numbers are authored in games/ashenspire/content/combatFeel.json (see CONTENT-NOTES.md,
// "Combat feel"); this file freezes them, turns them into CSS custom properties and checks them.
import { combatFeel } from './generated/combatFeel.js';

const { cssVars, issues: issueText, limits, squashClass } = combatFeel.hitFxInternals;
const PLACEHOLDER = /\{(\w+)\}/g;
const MIN_EXCLUSIVE = 0;
const NO_SQUASH = 1;

const { style, ms, heavyMs, tintEnd, filters } = combatFeel.hitFlash;

export const HIT_FLASH = Object.freeze({
  style,
  ms,
  heavyMs,
  tintEnd,
  filters: Object.freeze({ ...filters }),
});

const { scaleX, scaleY, origin } = combatFeel.squash;

export const SQUASH = Object.freeze({ scaleX, scaleY, origin });

export const SQUASH_CLASS = squashClass;

// A squash of 1 by 1 changes nothing, so the figure keeps its own transform origin.
export function isSquashed(squash = SQUASH)
{
  return squash.scaleX !== NO_SQUASH || squash.scaleY !== NO_SQUASH;
}

function fill(text, values)
{
  return text.replace(PLACEHOLDER, (match, key) => values[key]);
}

/** hitFxCssVars(flash?) → the custom properties the hit keyframes read, as { name: value }. */
export function hitFxCssVars(flash = HIT_FLASH, squash = SQUASH)
{
  return {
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

/** hitFxIssues(flash?, squash?) → a list of problems with the hit-feel rows; [] is valid. */
export function hitFxIssues(flash = HIT_FLASH, squash = SQUASH)
{
  const issues = [];
  const styleNames = Object.keys(flash.filters ?? {});
  const checks = [
    [styleNames.includes(flash.style), issueText.style],
    [Number.isFinite(flash.ms) && flash.ms > MIN_EXCLUSIVE, issueText.ms],
    [Number.isFinite(flash.heavyMs) && flash.heavyMs >= flash.ms, issueText.heavyMs],
    [
      Number.isFinite(flash.tintEnd) && flash.tintEnd > MIN_EXCLUSIVE && flash.tintEnd <= 1,
      issueText.tintEnd,
    ],
    [scaleInRange(squash.scaleX), issueText.squashX],
    [scaleInRange(squash.scaleY), issueText.squashY],
    [Boolean(squash.origin), issueText.squashOrigin],
  ];
  const values = { names: styleNames.join(), min: limits.scaleMin, max: limits.scaleMax };
  for (const [valid, text] of checks)
  {
    if (!valid)
    {
      issues.push(fill(text, values));
    }
  }
  return issues;
}
