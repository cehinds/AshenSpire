// The combat screen's and the counter's hit tables (SPEC §4.9, §5): accuracy, evasion, the stance advantage
// table and the stance outline. Pure: no DOM, no randomness. Formerly the resolver of the combat-rounds preview,
// whose round, timeline and momentum halves were removed in cleanup 3i-A.

import {
    AttributeBonus as attributeBonus,
    ATTACK_TAG_ACCURACY,
    AccuracyFor as accuracyFor,
    ParseEvasionArmor as parseEvasionArmor,
    SHIELD_EVASION,
    EvasionFor as evasionFor,
} from '../../model/combatRoundRules.js';
export { attributeBonus };
export { ATTACK_TAG_ACCURACY };
export { accuracyFor };
export { parseEvasionArmor };
export { SHIELD_EVASION };
export { evasionFor };

// Parses stance-advantage.csv text into a Map from 'attacker>defender' to a
// bonus. A blank bonus cell means the default, 1 (DESIGN.md, Momentum).
export function parseStanceAdvantage(text) {
  const lines = String(text).split('\n').map((l) => l.trim()).filter(Boolean);
  const header = (lines.shift() ?? '').split(',').slice(0, 3).join(',');
  if (header !== 'attacker_stance,defender_stance,bonus') {
    throw new TypeError('stance-advantage.csv: unexpected header');
  }
  const table = new Map();
  for (const line of lines) {
    const [attacker, defender, bonusCell] = line.split(',');
    const bonus = bonusCell === undefined || bonusCell.trim() === '' ? 1 : Number(bonusCell);
    if (!Number.isFinite(bonus)) throw new TypeError(`stance-advantage.csv: bad bonus in "${line}"`);
    table.set(`${attacker}>${defender}`, bonus);
  }
  return table;
}

// The bonus a stance earns against the opposing stance. 0 if none.
export function stanceBonus(table, stance, opposing) {
  if (!table || !stance || !opposing) return 0;
  return table.get(`${stance}>${opposing}`) ?? 0;
}

export const PERCEPTION_MAX = 3;

// Perception stage 0..3, clamped. Anything not a finite number counts as 0.
export function clampStage(stage) {
  const n = Number(stage);
  // NaN counts as 0. +-Infinity clamp to the ends, like any other out-of-range number.
  if (Number.isNaN(n)) return 0;
  return Math.min(PERCEPTION_MAX, Math.max(0, Math.trunc(n)));
}

// The target outline (owner decision 2026-10-12): the stance alone. Green when the card's stance beats the foe's
// revealed stance, red when the foe's beats the card's, and none when neutral, unrevealed (stage below 2) or
// aimed at the card's own side.
export function stanceOutline({ card, foe, stage = 3, stanceTable = null } = {}) {
  if (!card || typeof card !== 'object') throw new TypeError('card must be an object');
  if (!foe || typeof foe !== 'object') throw new TypeError('foe must be an object');
  if (card.target === 'self' || clampStage(stage) < 2) return null;
  if (stanceBonus(stanceTable, card.stance, foe.stance) > 0) return 'green';
  if (stanceBonus(stanceTable, foe.stance, card.stance) > 0) return 'red';
  return null;
}
