// src/content/hitSparks.js — the sparks a hit throws and the checks on their numbers, as data.
// The numbers are authored in games/ashenspire/content/combatFeel.json (see CONTENT-NOTES.md,
// "Combat feel"); this file freezes them, turns each spark into CSS custom properties and checks them.
import { combatFeel } from './generated/combatFeel.js';
import { fill } from './hitFx.js';

const { cssVars, issues: issueText, limits, pxUnit, msUnit } = combatFeel.hitFxInternals;
const { enemyDirection, playerDirection, halfShare, halfTurnDeg } = combatFeel.hitFxInternals;
const { colorPattern } = combatFeel.hitFxInternals;
const MIN_INCLUSIVE = 0;
const RADIANS_PER_DEGREE = Math.PI / halfTurnDeg;

const { count, spreadDeg, lifeMs, distancePx, sizePx, color } = combatFeel.sparks;

export const SPARKS = Object.freeze({ count, spreadDeg, lifeMs, distancePx, sizePx, color });

export const SPARK_INTERNALS = Object.freeze({
  className: combatFeel.hitFxInternals.sparkClass,
  selector: combatFeel.hitFxInternals.sparkSelector,
  tag: combatFeel.hitFxInternals.sparkTag,
  enemySelector: combatFeel.hitFxInternals.enemySelector,
  originShare: combatFeel.hitFxInternals.sparkOriginShare,
  fxKind: combatFeel.hitFxInternals.fxKind,
  reduceFlashesClass: combatFeel.hitFxInternals.reduceFlashesClass,
  pxUnit,
  msUnit,
});

/** sparkDirection(victimIsEnemy) → 1 for a spark that flies right (away from the player), else -1. */
export function sparkDirection(victimIsEnemy)
{
  return victimIsEnemy
    ? enemyDirection
    : playerDirection;
}

/**
 * sparkOffsets(sparks?, direction?, random?) → { dx, dy } in px for each spark.
 * The fan is split into one slot per spark; each spark flies at a random angle inside its slot.
 */
export function sparkOffsets(sparks = SPARKS, direction = enemyDirection, random = Math.random)
{
  const slot = sparks.spreadDeg / sparks.count;
  const start = -sparks.spreadDeg * halfShare;
  return Array.from({ length: sparks.count }, (unused, index) =>
  {
    const angle = (start + (index + random()) * slot) * RADIANS_PER_DEGREE;
    return {
      dx: Math.cos(angle) * sparks.distancePx * direction,
      dy: Math.sin(angle) * sparks.distancePx,
    };
  });
}

/** sparkCssVars(offset, sparks?) → the custom properties one spark's keyframes read. */
export function sparkCssVars(offset, sparks = SPARKS)
{
  return {
    [cssVars.sparkDx]: `${offset.dx}${pxUnit}`,
    [cssVars.sparkDy]: `${offset.dy}${pxUnit}`,
    [cssVars.sparkMs]: `${sparks.lifeMs}${msUnit}`,
    [cssVars.sparkSize]: `${sparks.sizePx}${pxUnit}`,
    [cssVars.sparkColor]: sparks.color,
  };
}

const inRange = (value, max, min = MIN_INCLUSIVE) => Number.isFinite(value)
  && value >= min
  && value <= max;

const isColor = (text) => new RegExp(colorPattern).test(text);

/** sparkIssues(sparks?) → problems with the sparks row; [] is valid. */
export function sparkIssues(sparks = SPARKS)
{
  const checks = [
    [
      Number.isInteger(sparks.count) && inRange(sparks.count, limits.sparkCountMax),
      fill(issueText.sparkCount, { max: limits.sparkCountMax }),
    ],
    [inRange(sparks.spreadDeg, limits.spreadMaxDeg), fill(issueText.sparkSpread, { max: limits.spreadMaxDeg })],
    [
      inRange(sparks.lifeMs, limits.lifeMaxMs) && sparks.lifeMs > MIN_INCLUSIVE,
      fill(issueText.sparkLife, { max: limits.lifeMaxMs }),
    ],
    [
      inRange(sparks.distancePx, limits.distanceMaxPx),
      fill(issueText.sparkDistance, { max: limits.distanceMaxPx }),
    ],
    [
      inRange(sparks.sizePx, limits.sizeMaxPx) && sparks.sizePx > MIN_INCLUSIVE,
      fill(issueText.sparkSize, { max: limits.sizeMaxPx }),
    ],
    [isColor(sparks.color), issueText.sparkColor],
  ];
  return checks.filter(([valid]) => !valid).map(([, message]) => message);
}
