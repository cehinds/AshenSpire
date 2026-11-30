// Leaf: the stance a carrier plays under a configured profile. smashClause.js and engine/gameProfileCombat.js both read it
// from here, so model text never imports the engine adapter (and its stanceRules -> combatCardProfile -> smashClause cycle).
import { cardPreparationCategory } from './cardClassification.js';
import { configuredModule } from './profileModule.js';
import { TriangleRules, TriangleStance, TriangleTag } from './stanceTriangle.js';

const NEUTRAL_STANCE = 'neutral';
const LEGACY_ALIASES = Object.freeze({
  casting: 'prepared',
  cast: 'prepared',
  spell: 'prepared',
  ranged: 'attack',
  evade: 'defend',
});

export const MIRRORED_TYPES = new Set(['attack', 'smash', 'sweep', 'defend', 'counter']);
// A Spell that mirrors a basic card (owner 2026-10-18) takes that basic's maneuver; it stays a Spell. Only Core 2 content sets `mirrors`.
export function mirroredManeuver(carrier) {
  const mirrors = carrier?.combatProfile?.mirrors ?? carrier?.mirrors;
  return MIRRORED_TYPES.has(mirrors) && (carrier?.combatProfile?.camp ?? 'spell') === 'spell' ? mirrors : null;
}
// A Spell that mirrors a basic card (owner 2026-10-18) keeps that basic's stance; it is still a Spell.
export const mirroredStance = mirroredManeuver;
// The maneuver a carrier authors, before any ruleset reads it; null when it names none.
function legacyStance(carrier)
{
  if (mirroredStance(carrier)) return mirroredStance(carrier);
  if (cardPreparationCategory(carrier)) return 'prepared';
  const trigger = carrier?.stanceTrigger?.stance;
  const raw = (trigger === 'evade' && carrier?.combatProfile?.maneuver === 'counter' ? 'counter' : trigger) || carrier?.combatProfile?.maneuver || carrier?.maneuver
    || (carrier?.cardTags || carrier?.tags || []).map(tag => typeof tag === 'string' ? tag : tag.id).find(tag => tag.startsWith('maneuver:'))?.slice(9);
  // Owner 2026-11-01: Evade is a tag, not a stance, so an authored 'evade' stance trigger (core.evade and kin) stands in Defend.
  return LEGACY_ALIASES[raw] || raw || null;
}
/** The stance a carrier plays; under a `subject` on the triangle ruleset, its triangle stance. */
export function configuredStance(carrier, subject = null)
{
  const legacy = legacyStance(carrier);
  // No carrier is no stance under either ruleset.
  if (carrier && TriangleRules(subject))
  {
    return TriangleStance(subject, carrier, legacy);
  }
  return legacy || NEUTRAL_STANCE;
}
/** The tag a carrier keeps under the triangle for its old maneuver (triangle.tags), else null. */
export function StanceTag(carrier, subject = null)
{
  const rules = TriangleRules(subject);
  if (!carrier || !rules)
  {
    return null;
  }
  return TriangleTag(rules, legacyStance(carrier));
}
/** The stance whose bonus row a carrier reads: its triangle tag when it has one, else its stance. */
export function BenefitStance(carrier, subject = null)
{
  return StanceTag(carrier, subject) ?? configuredStance(carrier, subject);
}
// A Spell that carries Counter coverage (frostCounter and its school siblings) is a Counter in Core (owner 2026-10-19):
// its effective maneuver is counter (profile or maneuver tag) and it authors counterCoverage. It keeps the prepared stance.
export function isSpellCounter(card) {
  const profile = card?.combatProfile || {};
  const tags = (card?.cardTags || card?.tags || []).map(tag => typeof tag === 'string' ? tag : tag?.id);
  const maneuver = card?.stanceTrigger?.stance || profile.maneuver || card?.maneuver || tags.find(tag => tag?.startsWith('maneuver:'))?.slice(9);
  const camp = profile.camp ?? (tags.includes('camp:spell') ? 'spell' : null);
  return maneuver === 'counter' && camp === 'spell' && !!(card?.counterCoverage || profile.counterCoverage);
}
// The ONE predicate for "this card arms as a Core Counter" (live preparedCounter, the preview, the card face and the
// inspector help): the run's stances module includes Counter and the card is a Counter by stance, or is a spell Counter
// with coverage. A spell Counter arms but stands in the prepared stance it enters today (owner 2026-10-19).
export function armsAsCoreCounter(subject, card) {
  const rule = configuredModule(subject, 'stances');
  if (!rule?.include?.includes('counter')) return false;
  if (configuredStance(card) === 'counter') return true;
  // The spell branch also needs the stance it stands in (prepared) available: setProfileStance turns an unavailable one into Neutral, which cannot hold the charge.
  // Under the triangle the card stands in its triangle stance, from the triangle's own list.
  const standing = TriangleRules(subject) || rule;
  return isSpellCounter(card) && standing.include.includes(configuredStance(card, subject));
}
