// src/content/hitFx.js — how a struck figure flashes, squashes and recoils, as data.
// The numbers are authored in games/ashenspire/content/combatFeel.json (see CONTENT-NOTES.md,
// "Combat feel"); this file freezes them, turns them into CSS custom properties and checks them.
import { combatFeel } from './generated/combatFeel.js';

const { cssVars, issues: issueText } = combatFeel.hitFxInternals;
const PLACEHOLDER = /\{(\w+)\}/g;
const MIN_EXCLUSIVE = 0;

const { style, ms, heavyMs, tintEnd, filters } = combatFeel.hitFlash;

export const HIT_FLASH = Object.freeze({
  style,
  ms,
  heavyMs,
  tintEnd,
  filters: Object.freeze({ ...filters }),
});

function fill(text, values)
{
  return text.replace(PLACEHOLDER, (match, key) => values[key]);
}

/** hitFxCssVars(flash?) → the custom properties the hit keyframes read, as { name: value }. */
export function hitFxCssVars(flash = HIT_FLASH)
{
  return {
    [cssVars.tintFilter]: flash.filters[flash.style],
    [cssVars.tintEnd]: String(flash.tintEnd),
  };
}

/** hitFxIssues(flash?) → a list of problems with the hit-feel rows; [] is valid. */
export function hitFxIssues(flash = HIT_FLASH)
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
  ];
  for (const [valid, text] of checks)
  {
    if (!valid)
    {
      issues.push(fill(text, { names: styleNames.join() }));
    }
  }
  return issues;
}
