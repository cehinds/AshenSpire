// src/content/hitFx.js — the squash pivot maths a canvas figure shares with the CSS hit keyframes.
// What a hit does is authored as reaction rules (games/ashenspire/content/combatFeel.json); see
// src/content/hitReactions.js. This file holds only the engine names and the box maths.
import { combatFeel } from './generated/combatFeel.js';

const { squashClass, percentScale } = combatFeel.hitFxInternals;
const PERCENT = /(-?[\d.]+)%/g;
const NO_SQUASH = 1;

export const SQUASH_CLASS = squashClass;
export const FLOATER_SCALE_VAR = combatFeel.hitFxInternals.cssVars.floaterScale;
export const PARTICLE = combatFeel.hitFxInternals.particle;
export const BODY_CLASS = combatFeel.hitFxInternals.bodyClass;
export const BODY_ANIM_VAR = combatFeel.hitFxInternals.cssVars.bodyAnim;

// The squash pivot as fractions of the figure box, from the origin text ("50% 100%").
function originFractions(origin)
{
  const text = String(origin ?? '');
  const [across, down] = [...text.matchAll(PERCENT)].map((match) => Number(match[1]) / percentScale);
  return { across, down };
}

/** resizeBox(box, { scaleX, scaleY, origin }) → the box { left, top, width, height } scaled toward the pivot. */
export function resizeBox(box, { scaleX, scaleY, origin })
{
  if (scaleX === NO_SQUASH && scaleY === NO_SQUASH)
  {
    return box;
  }
  const { across, down } = originFractions(origin);
  if (!Number.isFinite(across) || !Number.isFinite(down))
  {
    return box;
  }
  const width = box.width * scaleX;
  const height = box.height * scaleY;
  return {
    left: box.left + (box.width - width) * across,
    top: box.top + (box.height - height) * down,
    width,
    height,
  };
}
