// Shared presentation pace without effect, audio or DOM initialization.
// The numbers live in content/source/balanceAnimationPace.json; each one's meaning is in its $note.
import { balance } from '../content/balance.js';

// Waits that scale with the Animation pace setting, keyed by setting name.
export const ANIM_SPEEDS = balance.animationPace.speeds;

// Fixed combat waits and fractions that do not change with the setting.
export const COMBAT_TIMING = balance.animationPace.timing;

// The wait a timeline holds after a turn-banner beat. The banner's own display
// time is set from this same value (ui/fx.js), so it is gone when the next beat starts.
export function turnBannerHoldMs(speed) {
  return Math.max(COMBAT_TIMING.turnBannerFloorMs, speed.beatMs);
}

let animSpeed = 'normal';
export function setAnimSpeed(v) {
  animSpeed = ANIM_SPEEDS[v] === undefined ? 'normal' : v;
}
export function getAnimSpeed() {
  return animSpeed;
}

// One presentation-only multiplier for the entire ordered action. The classic
// pace remains a compatibility choice, with ×1 preserving its relative scale.
import { ACTION_PACING, AUTOMATION_DEFAULTS, resolveCombatAutomation } from '../model/autoCombatPolicy.js';
import { FLOATER_STACK } from './floaterStack.js';
// The speed multiplier in force: the manual one, or the auto-combat one while
// auto-combat is on (owner, D11, 2026-10-18). The gap between stages is the
// player's "Pause between steps" row (combatStepPause, ms).
function resolvePacing(settings = {}) {
  const base = resolveCombatAutomation(settings);
  return { ...base, speed: base.enabled ? base.autoSpeed : base.speed, gapMs: base.delayMs };
}
let combatPacing = resolvePacing();
export function setCombatPacing(settings = {}) { combatPacing = resolvePacing(settings); }
// How long a damage/heal/guard number stays on screen, in ms. Reduced motion keeps the same life (it only
// drops the bounce), so a number is never unreadable for lack of motion.
export function floaterLifeMs() {
  if (getAnimSpeed() === 'instant') return COMBAT_TIMING.floaterInstantMs;
  return Math.round(Math.max(COMBAT_TIMING.floaterMinLifeMs, COMBAT_TIMING.floaterLifeMs / combatPacing.speed));
}
// The floater life at the shipped default Combat speed. floaterStack.json's stagger numbers are intervals at this
// life (owner, 2026-11-06: 750 ms between floaters as the player sees them by default), so they scale from it.
function defaultFloaterLifeMs() {
  return Math.round(Math.max(COMBAT_TIMING.floaterMinLifeMs, COMBAT_TIMING.floaterLifeMs / AUTOMATION_DEFAULTS.combatSpeed));
}
// The wait between two floaters spawning over one combatant, in ms (owner, 2026-11-05; content/config floaterStack.json).
// It follows the floater life, so it scales with the Combat speed multiplier and shortens on Instant exactly as
// the life does, never below 1 ms. At the default speed it is the JSON number itself.
export function floaterStaggerMs({ enemy = false } = {}) {
  // The enemies' own interval (content/config actionPacing.json, motion.enemyTurn): the player's row still scales it.
  const base = enemy ? combatPacing.enemyFloaterIntervalMs * ACTION_PACING.enemyTurn.floaterIntervalMs / ACTION_PACING.enemyFloaterIntervalDefaultMs
    : FLOATER_STACK.floaterStaggerMs;
  return Math.max(1, Math.round(base * floaterLifeMs() / defaultFloaterLifeMs()));
}
// The shrunk wait used while more than floaterMaxQueued floaters are waiting over one combatant, so the backlog
// drains and never falls behind the next action. It scales with the floater life like the full stagger.
export function floaterStaggerMinMs({ enemy = false } = {}) {
  return Math.max(1, Math.min(floaterStaggerMs({ enemy }), Math.round(FLOATER_STACK.floaterStaggerMinMs * floaterLifeMs() / defaultFloaterLifeMs())));
}
// How long a callout word stays on screen, in ms. Presentation only: no beat waits on it.
export function calloutLifeMs() {
  if (getAnimSpeed() === 'instant') return COMBAT_TIMING.calloutInstantMs;
  return Math.round(Math.max(COMBAT_TIMING.calloutMinLifeMs, COMBAT_TIMING.calloutLifeMs / combatPacing.speed));
}
// The time one sprite frame is shown, in ms (0 on Instant and Reduced motion). The rate comes from
// COMBAT_TIMING.spriteActionFps; the Combat speed divides it once and the Animation step duration scales it.
function holdFor(fps, reduced, animationMs = combatPacing.animationMs) {
  if (reduced || !ANIM_SPEEDS[getAnimSpeed()]) return 0;
  const hold = 1000 / fps * (animationMs / ACTION_PACING.animationStepDurationMs) / combatPacing.speed;
  return Math.round(Math.min(COMBAT_TIMING.frameHoldMaxMs, Math.max(COMBAT_TIMING.frameHoldMinMs, hold)));
}
export function frameHoldMs({ reduced = false, enemy = false } = {}) { return holdFor(COMBAT_TIMING.spriteActionFps, reduced, enemy ? enemyAnimationMs() : undefined); }
// An enemy's Animation step: its attack length setting (750 ms by default) maps onto the player's default step the
// way the shipped default pairs them, so the default enemy animation equals the default player animation.
function enemyAnimationMs() {
  return combatPacing.enemyAttackMs / ACTION_PACING.enemyAttackDefaultMs * ACTION_PACING.animationStepDefaultMs;
}
// The same for a looping idle (slower than an action).
export function idleFrameMs({ reduced = false } = {}) { return holdFor(COMBAT_TIMING.spriteIdleFps, reduced); }
// The sprite services' timing object: every entry scaled, then the lunge and the reaction (the two a single
// frame is shown for) lifted to the frame hold, so a recoil or hurt pose is never a flicker.
function spriteSpeedFor(pace, spriteScale, minFrameMs) {
  const speed = Object.fromEntries(Object.entries(pace).map(([key, value]) => [key, value * spriteScale]));
  if (minFrameMs > 0) for (const key of ['lungeMs', 'reactionMs']) speed[key] = Math.max(speed[key], minFrameMs);
  return { ...speed, minFrameMs };
}
export function actionPacing({ reduced = false, enemy = false } = {}) {
  const pace = ANIM_SPEEDS[getAnimSpeed()];
  const scale = !pace || reduced ? 0 : (pace.beatMs / ANIM_SPEEDS.normal.beatMs) / combatPacing.speed;
  const scaled = value => Math.max(0, Number(value) || 0) * scale;
  // The enemies act on their own pacing (motion.enemyTurn): a shorter stage gap and a faster sprite clip than the
  // player's own plays, which keep the stages the click-impact probe pins. The player's pause and speed rows still
  // scale both (a pause of 1000 ms doubles the enemy gap too), so a faster setting stays faster.
  const turn = ACTION_PACING.enemyTurn;
  const spriteScale = scale / (enemy ? turn.spritePlaybackRate : ACTION_PACING.spritePlaybackRate)
    * (enemy ? enemyAnimationMs() : combatPacing.animationMs) / ACTION_PACING.animationStepDurationMs;
  const gapMs = scaled(enemy ? combatPacing.gapMs * turn.stageGapMs / ACTION_PACING.stageGapMs : combatPacing.gapMs);
  // D11: the actor's action, its animation, the result word, the sprite
  // reaction, the damage, the reset, then the next item, with one gap at each
  // boundary. The cost and the action word open the beat; the stance follows the word by one gap (intentMs), then the animation.
  return {
    gapMs, intentMs: gapMs, wordMs: gapMs, afterSpriteMs: gapMs, resultMs: gapMs, reactionMs: gapMs, damageMs: gapMs, resetMs: gapMs,
    stepMs: scaled(pace?.stepMs || 0), bannerMs: scaled(pace ? turnBannerHoldMs(pace) * (enemy ? turn.turnBannerScale : 1) : 0),
    // The wait between a floater and the next animation inside a Counter exchange (motion.counter.floaterToAnimMs, ms at the default
    // Combat speed): the player's speed rows and Reduced motion scale it like every other wait.
    counterGapMs: Math.round(scaled(ACTION_PACING.counter.floaterToAnimMs * AUTOMATION_DEFAULTS.combatSpeed)),
    // How long an enemy's wind-up (its telegraph beat) is held before the attack beat takes over; 0 for the player.
    telegraphMs: enemy ? scaled(turn.telegraphMs) : 0,
    // Animation services consume the same lunge/cap duration object as before.
    spriteSpeed: spriteSpeedFor(pace || ANIM_SPEEDS.normal, spriteScale, frameHoldMs({ reduced, enemy })),
    scale,
  };
}

// How long a sprite reaction plays: the same paced sprite speed (frame hold included) the timeline reserves
// the beat with, so playback and reservation never disagree. `stage` is a sprite stage service.
export function reactionPlayMs(stage, kind, { reduced = false, fallbackMs = 280 } = {}) {
  return stage?.reactionTiming?.(kind, actionPacing({ reduced }).spriteSpeed)?.totalMs || fallbackMs;
}
