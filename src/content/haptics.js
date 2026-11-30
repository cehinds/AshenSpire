// src/content/haptics.js — the vibration patterns, as data (FINISH wave 13).
//
// A haptic is a semantic moment, not a sound: the ids below are named by the
// call sites that MEAN them (ui/haptics.js `haptic.play(id)`), never by the
// sfx id that happens to sound there. That is deliberate (review of #1517):
// the `cardPlay` SOUND is also played by equipping and armament swaps, so a
// haptic keyed on sound ids buzzed for non-card actions. Each id maps to a
// `navigator.vibrate` pattern — milliseconds, alternating vibrate / pause. An
// id with no row makes no vibration; there is no default row on purpose,
// because an unasked buzz is worse than none.
//
// Who plays them:
//   cardPlay    — a card actually played: combat.js's playCard.
//   damageTaken — the player loses HP, attack or not (Guilt, Herald, Gorefire,
//                 Venom's hpLost too): ui/fx.js playBeatCues, once per beat.
//   turnStart   — the player's turn begins: ui/fx.js playBeatCues.
//   bigHit      — the player's hit takes an enemy down by 20% of its max HP or
//                 more: ui/fx.js playBeatHaptics, once per beat.
//   poiseBreak  — an enemy's Poise breaks and its stagger starts: ui/fx.js
//                 playBeatHaptics, on the engine's poiseBroken receipt.
//   victory     — the run is won: ui/screens/gameover.js mountGameOver.
//
// Retuning a buzz is an edit to content/source/balanceHaptics.json and one call site.
// HAPTICS_DEFAULT_ON is the default of the Settings → Audio `haptics` row that turns them off.
import { balance } from './balance.js';

const hapticRules = balance.haptics;

export const HAPTICS_DEFAULT_ON = hapticRules.defaultOn;

export const HAPTIC_PATTERNS = hapticRules.patterns;

// Cues asked for in one tick play as one pattern: a second navigator.vibrate call aborts the first.
// The batch stops growing past the batch maximum, so a long replay is a short rumble.
export const HAPTIC_BATCH_GAP_MS = hapticRules.batch.gapMs;
export const HAPTIC_BATCH_MAX_MS = hapticRules.batch.maxMs;

/** hapticPatternIssues(table?) → a list of problems, each naming its id; [] is valid. */
export function hapticPatternIssues(table = HAPTIC_PATTERNS) {
  const issues = [];
  for (const [id, pattern] of Object.entries(table)) {
    if (!Array.isArray(pattern) || pattern.length === 0) { issues.push(`${id}: pattern must be a non-empty array of ms`); continue; }
    pattern.forEach((ms, i) => {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) issues.push(`${id}[${i}]: ${JSON.stringify(ms)} is not a non-negative number of ms`);
    });
  }
  return issues;
}
