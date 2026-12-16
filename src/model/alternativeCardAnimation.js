import { cardPreparationCategory } from './cardClassification.js';
import { combatProfileFor } from './combatCardProfile.js';
import { isPureDodge } from '../framework/importer.js';
import { cardKind } from './tree.js';

const ZERO = 0;

export const CARD_ACTION_CLASSES = Object.freeze(['reaver', 'rogue', 'starseer', 'herald']);
export const CARD_ACTIONS = Object.freeze(['attack', 'smash', 'sweep', 'counter', 'defend', 'spell', 'ranged', 'rangedMagic']);

/** A card whose only work is Evade stacks (and moving between rows), like Dodge Roll; Block, damage or draws make it mixed. */
export function IsPureEvadeCard(card = {}) {
  const effects = card.effects || [];
  return effects.some(effect => effect.op === 'applyStatus' && effect.status === 'evade')
    && effects.every(effect => effect.op === 'moveEngagement' || (effect.op === 'applyStatus' && effect.status === 'evade'));
}

/** Class defaults: equipment and damage colour do not select choreography. */
export function cardActionFor(card = {}, classId) {
  if (!CARD_ACTION_CLASSES.includes(classId)) return null;
  const resolved = card.cardTags ?? card.tags;
  const ids = resolved?.map(t => typeof t === 'string' ? t : t.id);
  const profile = combatProfileFor(ids ? { ...card, cardTags: ids } : card);
  const tags = new Set(ids || []);
  if (cardPreparationCategory(card)) return 'spell';
  if (profile.maneuver === 'ranged') return profile.camp === 'spell' || tags.has('source:spell') ? 'rangedMagic' : 'ranged';
  if (profile.camp === 'physical' && (isPureDodge(card) || IsPureEvadeCard(card))) return 'evade';
  if (profile.maneuver === 'counter' || profile.maneuver === 'defend') return profile.maneuver;
  if (profile.camp === 'spell' || tags.has('source:spell')) return 'spell';
  if (['attack', 'smash', 'sweep'].includes(profile.maneuver)) return profile.maneuver;
  // Old/custom content without a maneuver keeps a meaningful base action.
  if (tags.has('ranged') || tags.has('bow')) return 'ranged';
  if (tags.has('guard') || tags.has('block')) return 'defend';
  return cardKind(card) === 'attack' ? 'attack' : 'spell';
}

export function cardActionPlan(card, classId) {
  const technique = cardActionFor(card, classId);
  if (!technique) return null;
  const ranged = technique.startsWith('ranged');
  const guard = technique === 'defend' || technique === 'counter' || technique === 'evade';
  const cast = technique === 'spell';
  return { technique, group: guard ? 'defend' : cast ? 'cast' : 'attack',
    family: ranged ? 'projectile' : guard ? 'guard' : cast ? 'spell' : 'strike',
    motion: ranged ? 'release' : guard ? 'brace' : cast ? 'cast' : 'impact',
    rest: guard ? technique : null, alternative: true };
}

export function durationFor(sequence, speed) {
  if (!speed) return 0;
  const base = sequence.durations.reduce((sum, ms) => sum + ms, 0);
  const contact = sequence.durations.slice(0, sequence.impact).reduce((sum, ms) => sum + ms, 0);
  const scale = Math.min(speed.lungeMs / 260, contact ? speed.impactCapMs / contact : Infinity);
  return base * scale;
}

function sequenceTimeline(sequence)
{
    let boundary = ZERO;
    const boundaries = sequence.durations.map(duration =>
    {
        boundary += duration;
        return boundary;
    });
    return { base: boundary, boundaries };
}

/**
 * Reads the exact stock sampler's effective frame intervals without override normalization.
 * @param {object} sequence Stock sequence weights.
 * @param {number} duration Native total duration from cardSequenceTiming.
 * @returns {number[]} Fractional frame intervals whose boundaries match stock sampling.
 */
export function SequenceFrameDurations(sequence, duration)
{
    const { base, boundaries } = sequenceTimeline(sequence);
    let previous = ZERO;
    return boundaries.map(boundary =>
    {
        const next = duration * boundary / base;
        const interval = next - previous;
        previous = next;
        return interval;
    });
}

export function sampleSequence(sequence, elapsed, duration, { reduced = false } = {})
{
    const { base, boundaries } = sequenceTimeline(sequence);
    if (reduced || duration <= ZERO)
    {
        return {
            index: sequence.hold ? sequence.poses.length - 1 : ZERO,
            x: ZERO,
            progress: 1,
            finished: true,
        };
    }
    const progress = Math.max(ZERO, Math.min(1, elapsed / duration));
    let index = ZERO;
    while (index < sequence.poses.length - 1 && progress * base >= boundaries[index])
    {
        index++;
    }
    const phase = (progress * base - boundaries[index] + sequence.durations[index])
        / sequence.durations[index];
    const x = sequence.travel[index]
        + ((sequence.travel[index + 1] ?? ZERO) - sequence.travel[index])
            * Math.max(ZERO, Math.min(1, phase));
    return {
        index,
        x: progress === 1 ? ZERO : x,
        progress,
        finished: progress === 1,
    };
}

/**
 * Red hit tint for a hurt reaction: a strobe over the hurt clip. Frames 2, 4
 * and 6 of seven return the mask opacity; the other frames return 0. `progress`
 * is a 0..1 fraction; pass `{ duration }` (ms) to give `progress` as elapsed
 * milliseconds instead.
 */
export function hitFlashOpacity(action, progress, { reduced = false, duration } = {}) {
  if (reduced || action !== 'hurt') return 0;
  const t = duration > 0 ? progress / duration : progress;
  if (!(t >= 0) || t >= 1) return 0;
  return hurtClipFrame(t).red ? HURT_RED_OPACITY : 0;
}

/** The hurt clip is seven equal frames; frames 2, 4 and 6 (indices 1, 3, 5) are red. */
export const HURT_CLIP_FRAMES = 7;

/**
 * Which hurt-clip frame a 0..1 reaction progress falls in. Pure: the stage
 * draws the hurt pose and, on `red` frames only, the red mask over it.
 */
export function hurtClipFrame(progress) {
  const p = progress > 0 ? Math.min(1, progress) : 0;
  const index = Math.min(HURT_CLIP_FRAMES - 1, Math.floor(HURT_CLIP_FRAMES * p));
  return { index, red: index % 2 === 1 };
}

export const HURT_RED_OPACITY = .85;
export const HURT_CLIP_MIN_MS = 280;

export const HIT_RECOIL_PX = -14;
export const HIT_RECOIL_PEAK = .3;

/**
 * Horizontal knock-back (px, negative = left, away from enemies) for a 0..1
 * hit reaction: ease-out to `distance` (default HIT_RECOIL_PX) at 30%, ease-out back to 0 at 100%.
 * hitRecoilX(progress, 1) is the 0..1 weight the squash follows.
 */
export function hitRecoilX(progress, distance = HIT_RECOIL_PX) {
  if (!(progress > 0) || progress >= 1) return 0;
  if (progress <= HIT_RECOIL_PEAK) {
    const s = progress / HIT_RECOIL_PEAK;
    return distance * (1 - (1 - s) ** 2);
  }
  const s = (progress - HIT_RECOIL_PEAK) / (1 - HIT_RECOIL_PEAK);
  return distance * (1 - s) ** 2;
}
