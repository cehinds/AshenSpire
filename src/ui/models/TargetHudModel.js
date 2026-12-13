import { UiPaint } from '../../content/uiPaint.js';
import { uiConfig } from '../../config/generated/ui.js';

export const targetHudConfig = () => uiConfig.components.combatTargetHud;
export function targetHudEnabled({ formFactor, layout = 'formation' }, config = targetHudConfig()) {
  return layout === 'formation' && config.behavior.formFactors.includes(formFactor);
}
const clamp = (value, low, high) => Math.min(Math.max(low, high), Math.max(low, value));
// ---- Fixed mini HUD placement (owner, 2026-11-06) ----------------------------------------------------------
// "Keep enemy mini HUDs above them in a fixed position. Keep player hud anchored to the right and fixed." Each mini HUD
// is placed from its own figure alone, once per layout pass: no avoidance, no packing, no movement on select, hover,
// intent or damage. The only clamp is the screen edge. Physical pixels, like the rest of this model.
const miniHudConfig = () => uiConfig.presentation.combatFormationModel.positioning.perspectiveGrid.miniHud;

/** miniHudScale({ cellWidth }): the font scale that fits the HUD's contents to a cell-wide box, never below the readable
 *  minimum font. `scale` multiplies the HUD's design sizes (font, bars, badges); `fontPx` is the base text size at it. */
export function miniHudScale({ cellWidth, config = miniHudConfig() }) {
  const { designWidthPx, baseFontPx, minFontPx, maxScale } = config;
  const floor = minFontPx / baseFontPx;
  const scale = Math.min(maxScale, Math.max(floor, cellWidth / designWidthPx));
  return { scale, fontPx: baseFontPx * scale };
}

/** enemyHudPlacement: centred on the figure, its bottom edge at `bottom` (the head), grown upward; clamped to `bounds`. */
export function enemyHudPlacement({ centerX, bottom, width, height, bounds }) {
  return { left: clamp(centerX - width / 2, bounds.left, bounds.left + bounds.width - width),
    top: Math.max(bounds.top, bottom - height) };
}

/** playerHudPlacement: a gap right of the figure, vertically centred on its body (owner 2026-11-07), clamped to `bounds`. */
export function playerHudPlacement({ anchor, width, height, gap, bounds }) {
  return { left: clamp(anchor.left + anchor.width + gap, bounds.left, bounds.left + bounds.width - width),
    top: clamp(anchor.top + anchor.height / 2 - height / 2, bounds.top, bounds.top + bounds.height - height) };
}

// One stable-target clock, including leave grace. Updating content for the
// same IDs does not restart dwell; a switch is one delay, never exit+enter.
// Owner 2026-11-07: "Disable select HUD and just do mini HUD ... Bring back the player's health bar and disable the mini select HUD."
// The player's figure carries only its overhead mini HUD (HP bar + intent), like an enemy before it is selected; it is never
// pinned and never gets a selected panel; since 2026-11-07 neither does any enemy. (Supersedes the 2026-11-05 always-selected rule.)
export const targetHudPinnedIds = () => [];
// Owner 2026-11-07: "the current hud is fine, just remove the selected hud." No selected target-HUD panel opens for any
// combatant (selected, hovered, focused or targeted); every combatant keeps only its overhead mini HUD.
export function targetHudDesiredIds() { return []; }
// Nothing is pinned any more, so no frame is "pinned only"; kept for callers.
export const targetHudPinnedOnly = () => false;
// The floor tint marks a target being acted on or read.
export function targetHudTintIds({ entries: all, shown = [], eligible = [], focused = null }) {
  void all;
  return [...new Set([...shown, ...eligible, focused].filter(Boolean))];
}

export function createTargetHudDwell({ onChange, delay = targetHudConfig().motion.dwellMs, schedule = setTimeout, cancel = clearTimeout }) {
  let current = [], pending = [], timer = null, disposed = false;
  const key = ids => [...ids].sort().join('\u0000');
  return {
    request(ids) {
      if (disposed || key(ids) === key(pending)) return;
      pending = [...ids];
      if (timer !== null) cancel(timer);
      timer = null;
      if (key(pending) === key(current)) return;
      timer = schedule(() => { timer = null; if (disposed) return; current = [...pending]; onChange(current); }, delay);
    },
    get current() { return [...current]; },
    reset() { if (timer !== null) cancel(timer); timer = null; current = []; pending = []; },
    dispose() { disposed = true; if (timer !== null) cancel(timer); timer = null; },
  };
}

export const TARGET_HUD_AURA = Object.freeze({ advantage: UiPaint.TargetHudModel.advantage, neutral: UiPaint.TargetHudModel.neutral, disadvantage: UiPaint.TargetHudModel.disadvantage });
/** Whether the player can read this intent; an unread one shows no matchup aura. */
export function IntentReadable(intent)
{
  return !!intent && !intent.hidden && intent.revealed !== false;
}
export function targetHudMatchup(action, intent, rules = {}) {
  if (!action || !IntentReadable(intent)) return 'neutral';
  const normalize = value => ({ casting: 'prepared', preparing: 'prepared', cast: 'prepared', ranged: 'attack', attacking: 'attack', smashing: 'smash', sweeping: 'sweep', defending: 'defend', countering: 'counter', evading: 'evade', block: 'defend' })[value] || value;
  const attack = normalize(action.maneuver || 'prepared'), defense = normalize(intent.profile?.maneuver || intent.stance);
  const table = rules?.matchups || {};
  if (table[attack]?.includes(defense)) return 'advantage';
  if (table[defense]?.includes(attack)) return 'disadvantage';
  return 'neutral';
}

// Body landmarks exclude raised weapons and transparent stage canvas. Both
// readouts retain a fixed physical gap when a true pose changes its head.
// `drop` lowers the rack that fraction of the way from its place above the head toward the head itself (0 keeps it
// wholly above; the player's 0.5 sets it halfway, playtest 2026-11-17).
// The player's HUD beside the figure (owner, 2026-11-17): it stands `gap` right of the drawn art, its top `topFraction` of
// the body's height below the head, and takes the room to the field's right edge (less `margin`) up to `maxWidth`. Where
// that room is under `minWidth` (the rightmost lane) it stands left of the art instead, taking the room to the field's
// left edge; where neither side has `minWidth`, it returns null and the caller keeps the HUD above the head. Inputs are
// screen px (the authored ones scaled by the caller); the result is the frame's local px.
export function PlayerHudBeside({ body, frame, fieldLeft = -Infinity, fieldRight, gap = 10, topFraction = 0.15, maxWidth = 320, minWidth = 140, margin = 8, zoom = 1 })
{
  const head = Number.isFinite(body.headY) ? body.headY : body.top;
  const height = Math.max(0, body.bottom - head);
  const top = (head + height * topFraction - frame.top) / zoom;
  const rightRoom = fieldRight - margin - (body.right + gap);
  if (rightRoom >= minWidth)
  {
    return { side: 'right', left: (body.right + gap - frame.left) / zoom, top, width: Math.min(maxWidth, rightRoom) / zoom };
  }
  const leftRoom = body.left - gap - (fieldLeft + margin);
  if (leftRoom >= minWidth)
  {
    const width = Math.min(maxWidth, leftRoom);
    return { side: 'left', left: (body.left - gap - width - frame.left) / zoom, top, width: width / zoom };
  }
  return null;
}

export function targetBodyHudPlacement({ body, frame, groupHeight = 61, intentHeight = 37, gap = 5, zoom = 1, drop = 0 }) {
  const head = Number.isFinite(body.headY) ? body.headY : body.top;
  const lowered = (gap + groupHeight) * Math.min(1, Math.max(0, drop));
  return { miniTop: (head - frame.top - gap - groupHeight + lowered) / zoom,
    selectedTop: (head - frame.top - gap - intentHeight + lowered) / zoom,
    center: ((body.left + body.right) / 2 - frame.left) / zoom };
}
