// src/ui/hitSparks.js — the sparks a hit throws away from the attacker (content/hitSparks.js).
// Pure CSS animation: each spark is one element that removes itself when its life is over.
import {
  SPARKS,
  SPARK_INTERNALS,
  sparkCssVars,
  sparkDirection,
  sparkOffsets,
} from '../content/hitSparks.js';
import { reducedMotionRequested } from './motion.js';
import { FxOff } from './performance.js';

const {
  className,
  selector,
  tag,
  enemySelector,
  originShare,
  fxKind,
  reduceFlashesClass,
  pxUnit,
} = SPARK_INTERNALS;

/** sparksSuppressed() → true while Effects, Hit sparks, Reduced motion or Reduce flashes is on. */
export function sparksSuppressed()
{
  return FxOff(fxKind)
    || reducedMotionRequested()
    || document.body.classList.contains(reduceFlashesClass);
}

function makeSpark(layer, box, offset, sparks)
{
  const spark = document.createElement(tag);
  spark.className = className;
  spark.style.left = `${box.left + box.width * originShare}${pxUnit}`;
  spark.style.top = `${box.top + box.height * originShare}${pxUnit}`;
  for (const [name, value] of Object.entries(sparkCssVars(offset, sparks)))
  {
    spark.style.setProperty(name, value);
  }
  layer.appendChild(spark);
  setTimeout(() => spark.remove(), sparks.lifeMs);
  return spark;
}

/**
 * spawnHitSparks(layer, anchor, measureBox, sparks?, random?) → the sparks made ([] when none).
 * They fly the way the struck figure is pushed: right for an enemy, left for the player.
 */
export function spawnHitSparks(layer, anchor, measureBox, sparks = SPARKS, random = Math.random)
{
  if (!layer || !anchor || !(sparks.count > 0) || sparksSuppressed())
  {
    return [];
  }
  const box = measureBox(layer, anchor);
  const direction = sparkDirection(Boolean(anchor.closest(enemySelector)));
  return sparkOffsets(sparks, direction, random)
    .map((offset) => makeSpark(layer, box, offset, sparks));
}

/** clearHitSparks(layer) → removes every spark in the layer, as a click-skip does for floaters. */
export function clearHitSparks(layer)
{
  for (const spark of layer?.querySelectorAll?.(selector) ?? [])
  {
    spark.remove();
  }
}
