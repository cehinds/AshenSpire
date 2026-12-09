import { objectTagIds, resolve } from '../content/tags.js';
import { tagService } from './tagService.js';
import { withCoreSmashBlurb } from './smashBlurb.js';
import { RANGES, normalizeRange, displayRange } from './combatRanges.js';
import { dominantDamageType } from './attackTags.js';
import { ResolveTagConflict } from './tagConflicts.js';

const CAMP = new Set(['physical', 'spell']);
const BASE_MANEUVERS = Object.freeze(['attack', 'defend', 'counter', 'sweep', 'ranged', 'smash', 'casting']);
export const MANEUVER = new Set(BASE_MANEUVERS);

/** Updates known maneuver:* values with custom stance maneuvers from live Stance rules. */
export function SetCustomManeuvers(ids = null)
{
  MANEUVER.clear();
  for (const id of BASE_MANEUVERS)
  {
    MANEUVER.add(id);
  }
  if (!Array.isArray(ids))
  {
    return;
  }
  for (const id of ids)
  {
    if (id)
    {
      MANEUVER.add(id);
    }
  }
}
export const SCHOOL = new Set(['frost', 'fire', 'lightning', 'force', 'alteration', 'illusion', 'divine', 'decay', 'earth']);
const COUNTER = new Set(['melee', 'ranged', 'spell']);
const RANGE = new Set(RANGES);
const TARGETING = new Set(['single', 'area']);

export function ScaleCardBaseDamage(base, multiplier) {
  return Number.isFinite(multiplier) && multiplier !== 1 ? Math.max(0, Math.ceil(base * multiplier)) : base;
}

/**
 * The physical-damage cut (`effects.physicalDamageMultiplier`, owner 2026-11-18): scales only the physical share of `amount` (a fraction 0..1),
 * leaving the magical share untouched. A positive physical part never rounds below 1 while the multiplier is above 0. Full precision; the caller floors.
 */
export function ScalePhysicalDamage(amount, physicalFraction, multiplier) {
  if (!(amount > 0) || !Number.isFinite(multiplier) || multiplier < 0 || multiplier === 1 || !(physicalFraction > 0)) return amount;
  const physical = amount * Math.min(1, physicalFraction);
  const scaled = multiplier > 0 ? Math.max(Math.min(1, physical), physical * multiplier) : 0;
  return amount - physical + scaled;
}

const CampPrefix = 'camp:';
const ManeuverPrefix = 'maneuver:';
const SchoolPrefix = 'school:';
const CounterPrefix = 'counter:';
const RangePrefix = 'range:';
const ReachPrefix = 'reach:';
const TargetingPrefix = 'targeting:';
const DamagePrefix = 'damage:';
const TraitPrefix = 'trait:';
const IdentityPrefixes = [
  CampPrefix,
  ManeuverPrefix,
  SchoolPrefix,
  CounterPrefix,
  RangePrefix,
  TargetingPrefix,
];
const IdentityPrefixIndex = new Map(IdentityPrefixes.map((prefix, index) => [prefix, index]));
const PrefixSeparator = ':';
const CopiedProfileKeys = [
  'range',
  'defenseRange',
  'targeting',
  'traits',
  'projectile',
  'counterCoverage',
  'counterPayload',
  'contest',
  'evade',
  'upcast',
  'stanceTrigger',
  'mirrors',
  'stanceExpiry',
  'schoolEffect',
  'caster',
  'breakPoiseBonus',
  'pronePoiseBonus',
  'traitValues',
];

function addDistinct(values, value)
{
  if (!values.includes(value))
  {
    values.push(value);
  }
}

// A legacy `reach:` tag reads as its normalized `range:` tag.
function identityTag(tag)
{
  return tag.startsWith(ReachPrefix)
    ? `${RangePrefix}${normalizeRange(tag.slice(ReachPrefix.length))}`
    : tag;
}

function recordIdentityTag(collected, tag)
{
  const identityText = identityTag(tag);
  const separator = identityText.indexOf(PrefixSeparator);
  if (separator < 0)
  {
    return;
  }
  const prefix = identityText.slice(0, separator + 1);
  const value = identityText.slice(separator + 1);
  const identityIndex = IdentityPrefixIndex.get(prefix);
  if (identityIndex !== undefined)
  {
    addDistinct(collected.identities[identityIndex], value);
  }
  else if (prefix === DamagePrefix)
  {
    collected.damageTypes.push(value);
  }
  else if (prefix === TraitPrefix)
  {
    addDistinct(collected.traits, value);
  }
}

// Every prefixed tag in one pass, each family's values distinct and in tag order.
function collectTags(tags)
{
  const identities = IdentityPrefixes.map(() => []);
  const collected = { identities, damageTypes: [], traits: [] };
  for (let tagIndex = 0; tagIndex < tags.length; tagIndex += 1)
  {
    const tag = tags[tagIndex];
    recordIdentityTag(collected, tag);
  }
  return collected;
}

function identityValues(collected, prefix)
{
  return collected.identities[IdentityPrefixIndex.get(prefix)];
}

function assertKnownValues(values, prefix, allowed, name)
{
  if (!allowed)
  {
    return;
  }
  const unknown = values.find(value => !allowed.has(value));
  if (unknown !== undefined)
  {
    throw new Error(`${name} carries unknown ${prefix} tag '${unknown}'`);
  }
}

// Two values of one family never throw: the family's JSON precedence list picks the identity.
function identity(values, prefix, allowed, name)
{
  assertKnownValues(values, prefix, allowed, name);
  const family = prefix.slice(0, -PrefixSeparator.length);
  return ResolveTagConflict(values, family);
}

const PlainValueTypes = new Set([
  'string',
  'number',
  'boolean',
  'bigint',
]);

// Plain values need no clone; anything else keeps structuredClone and its errors.
function copyPayload(value)
{
  return value === null || PlainValueTypes.has(typeof value)
    ? value
    : structuredClone(value);
}

/**
 * THE ONE SPELL TEST: a Spell is the spell CAMP, nothing else. Mana cost and
 * magical school do not make a card a Spell; only its camp does. Gainers of
 * Barrier (actions.js gainBarrier) and the card face ("Gain N Ward") both read it.
 */
export function isSpellCard(card) {
  if (!card) return false;
  const tags = card.tags || card.cardTags;
  return card.combatProfile?.camp === 'spell' || (Array.isArray(tags) && tags.includes('camp:spell'));
}

/**
 * spellCostSurcharge(entity) → the extra Stamina (SP) a spell-camp action costs
 * this entity: one per Silenced stack (owner, 2026-10-13, expanded combat).
 * The one helper every SP pricing reads; spellCardCostSurcharge applies it to a card or move.
 */
export function spellCostSurcharge(entity) {
  return silencedStacks(entity);
}

/** silencedStacks(entity) → the Silenced stacks an entity carries (0 without the status). */
export function silencedStacks(entity) {
  const stacks = Number(entity?.statuses?.silenced?.stacks);
  return Number.isFinite(stacks) && stacks > 0 ? Math.floor(stacks) : 0;
}

/** The surcharge on one card or enemy move: spell camp only; a strike or technique pays none. */
export function spellCardCostSurcharge(entity, card) {
  if (!card) return 0;
  const spell = card.combatProfile ? card.combatProfile.camp === 'spell' : (isSpellCard(card) || combatProfileFor(card).camp === 'spell');
  return spell ? spellCostSurcharge(entity) : 0;
}

/** Resolve authored identity; card names and spell damage never choose a camp. */
export function combatProfileFor(carrier = {}) {
  carrier ??= {};
  if (typeof carrier === 'string') carrier = { id: carrier };
  const enemyId = carrier.enemyId || carrier.enemyDefinitionId;
  const id = carrier.moveId || carrier.cardId || carrier.id || carrier.abilityFamily || '';
  // Resolved tags need no junction lookup. Keep its existing coercion/error
  // order for malformed keys before reading any caller-provided tag getters.
  const plainKey = typeof id === 'string' && (!enemyId || typeof enemyId === 'string');
  const authored = plainKey ? undefined : objectTagIds(enemyId ? 'enemyMove' : 'card', id, enemyId || '');
  // Resolved registries and equipment projections remain authoritative,
  // including an explicitly empty tag list in a custom content bundle.
  // Equipment projections retain the base definition's tags alongside their
  // replacement cardTags. The replacement is the resolved action identity.
  const tags = carrier.cardTags ?? carrier.tags ?? authored ?? objectTagIds(enemyId ? 'enemyMove' : 'card', id, enemyId || '');
  const collected = collectTags(tags);
  const camp = identity(identityValues(collected, CampPrefix), CampPrefix, CAMP, id);
  const maneuverValues = identityValues(collected, ManeuverPrefix);
  const maneuver = identity(maneuverValues, ManeuverPrefix, MANEUVER, id);
  const school = identity(identityValues(collected, SchoolPrefix), SchoolPrefix, SCHOOL, id);
  const counterModeValues = identityValues(collected, CounterPrefix);
  const counterMode = identity(counterModeValues, CounterPrefix, COUNTER, id);
  const components = carrier.attack?.components;
  const types = [...new Set((components?.map(component => component.type)
    || (carrier.attack?.damageType ? [carrier.attack.damageType] : collected.damageTypes))
    .filter(Boolean))];
  const profile = { camp, maneuver, school, damageType: types.length === 1 ? types[0] : null, counterMode };
  // A mixed hit keeps its weighted parts; its label is the heaviest part.
  if (components && types.length > 1) {
    profile.damageType = dominantDamageType(components);
    profile.damageComponents = components.map(({ type, weight }) => ({ type, weight }));
  }
  // `range:` is the family; a legacy `reach:contact|near|far` tag still reads, normalized.
  const range = identity(identityValues(collected, RangePrefix), RangePrefix, RANGE, id);
  const targetingValues = identityValues(collected, TargetingPrefix);
  const targeting = identity(targetingValues, TargetingPrefix, TARGETING, id);
  if (range) profile.range = range;
  if (targeting) profile.targeting = targeting;
  const traits = collected.traits;
  if (traits.length) profile.traits = traits;
  // These are authored payloads, not guessed from a card's name or damage type.
  if (typeof carrier.reach === 'string' && carrier.range === undefined && RANGE.has(normalizeRange(carrier.reach))) profile.range = normalizeRange(carrier.reach);
  for (let keyIndex = 0; keyIndex < CopiedProfileKeys.length; keyIndex += 1)
  {
    const key = CopiedProfileKeys[keyIndex];
    if (carrier[key] !== undefined)
    {
      profile[key] = copyPayload(carrier[key]);
    }
  }
  return profile;
}

// Range (owner, 2026-10-11): Melee / Reach / Ranged, the card's own range
// (src/model/combatRanges.js). An untagged spell attack takes its delivery
// (projectile Ranged, melee Melee, else Reach) through the player card's
// combat default. Offense names its range separately from its stance subtype.
// A card with no offensive payload shows no range. Version-two Counter replies
// include HP, Ward and Poise damage; local Poise protection is not a return.
const ATTACKING = new Set(['attack', 'smash', 'sweep', 'ranged', 'counter']);
const dealsDamage = (def) => (def.effects || []).some(effect => effect.op === 'damage')
  || (def.counterPayload?.hp > 0 || def.counterPayload?.ward > 0)
  || (def.defenseRulesVersion === 2 && def.counterPayload?.poise > 0);

/** The one default range (owner, 2026-11-06: most spells are Reach unless specifically Melee): an explicit `range`
 * wins; else a spell-camp card, a projectile or a Ranged maneuver is Reach; everything else is Melee. The card face
 * (combatCardRange) and the Advance math (rangeSourceContact) both read it, so they cannot disagree. */
export function defaultRangeFor(profile = {}) {
  return profile.range || (profile.camp === 'spell' || profile.delivery === 'projectile' || profile.maneuver === 'ranged' ? 'reach' : 'melee');
}

/** The range a combat definition shows: 'melee' | 'reach' | 'ranged', or null when it shows none. `maxRange` is the
 * fight's cap (owner, 2026-11-05): a range past it reads as the cap. */
export function combatCardRange(def = {}, maxRange = undefined) {
  const profile = combatProfileFor(def);
  const attacking = ATTACKING.has(profile.maneuver) || (profile.camp === 'spell' && def.type === 'attack');
  if (!attacking || !dealsDamage(def)) return null;
  const range = defaultRangeFor(profile);
  return RANGES.includes(range) ? displayRange(range, maxRange) : null;
}

/** Reaction rules v2: the Impact and Flux chips read "Impact 2" and "Flux 1". */
export function numberedTraitRow(row, traitValues = null) {
  const values = traitValues || {};
  const n = row.id === 'trait:impact' ? values.impact : row.id === 'trait:flux' ? values.flux : undefined;
  return n ? { ...row, label: `${row.label} ${n}` } : row;
}

/** The face's trait line, e.g. "Reaction. Counterstrike. Impact 2." ('' when no trait applies). */
export function traitLine(traitValues = null) {
  const values = traitValues || {};
  const parts = [values.reaction && 'Reaction', values.counterstrike && 'Counterstrike',
    values.impact && `Impact ${values.impact}`, values.flux && `Flux ${values.flux}`].filter(Boolean);
  return parts.length ? `${parts.join('. ')}.` : '';
}

/** The tag ids a resolved combat profile carries, in the order combatProfileTags lists them. */
export function CombatProfileTagIds(profile)
{
  const traits = profile?.traits || [];
  return [
    profile?.camp && `${CampPrefix}${profile.camp}`,
    profile?.maneuver && `${ManeuverPrefix}${profile.maneuver}`,
    profile?.school && `${SchoolPrefix}${profile.school}`,
    profile?.damageType && `${DamagePrefix}${profile.damageType}`,
    profile?.counterMode && `${CounterPrefix}${profile.counterMode}`,
    profile?.range && `${RangePrefix}${profile.range}`,
    profile?.targeting && `${TargetingPrefix}${profile.targeting}`,
    ...traits.map(trait => `${TraitPrefix}${trait}`),
  ].filter(Boolean);
}

/** Registry labels and blurbs stay shared across card chips and enemy intents. */
export function combatProfileTags(carrier = {}, registries = null) {
  carrier ??= {};
  const profile = carrier.camp ? carrier : combatProfileFor(carrier);
  const ids = CombatProfileTagIds(profile);
  // Runtime surfaces must describe the active bundle, including intentionally
  // absent metadata. Static authoring callers can still use shipped labels.
  const rows = registries ? tagService(registries).resolve(ids) : resolve(ids);
  return rows.map(row => withCoreSmashBlurb(numberedTraitRow(row, profile.traitValues), registries));
}
