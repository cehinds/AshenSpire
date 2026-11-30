// Categorized attack identity. Tags select authored properties; they never
// manufacture buildup, penetration, resource costs, or presentation effects.
import {
  AuthoredAttackWins,
  ResolveTagConflict,
} from './tagConflicts.js';

const SourceFamily = 'source';
const DamageFamily = 'damage';
const FamilySeparator = ':';

function tagValues(tags, family)
{
  const prefix = `${family}${FamilySeparator}`;
  return tags
    .filter((tag) => tag.startsWith(prefix))
    .map((tag) => tag.slice(prefix.length));
}

// An authored source and its source: tags may disagree; identityConflicts picks the winner.
function resolvedSource(authoredSource, taggedSources)
{
  const tagged = ResolveTagConflict(taggedSources, SourceFamily);
  if (!tagged || !authoredSource)
  {
    return authoredSource || tagged || undefined;
  }
  return AuthoredAttackWins()
    ? authoredSource
    : tagged;
}

function declaredTypes(attack)
{
  if (attack.components)
  {
    return attack.components.map((component) => component.type);
  }
  return attack.damageType
    ? [attack.damageType]
    : [];
}

// Damage tags fill an unauthored type and never throw on a mismatch with authored components.
function resolvedDamage(attack, types)
{
  if (!types.length)
  {
    return attack;
  }
  const declared = declaredTypes(attack);
  const tagType = ResolveTagConflict(types, DamageFamily);
  if (!declared.length)
  {
    return {
      ...attack,
      damageType: tagType,
    };
  }
  const agrees = types.every((type) => declared.includes(type));
  if (agrees || AuthoredAttackWins())
  {
    return attack;
  }
  const { components: _components, ...withoutComponents } = attack;
  return {
    ...withoutComponents,
    damageType: tagType,
  };
}

export function attackDescriptor(carrier = {})
{
  const tags = carrier.tags || carrier.cardTags || [];
  const attack = { ...(carrier.attack || {}) };
  attack.source = resolvedSource(attack.source, tagValues(tags, SourceFamily));
  return resolvedDamage(attack, tagValues(tags, DamageFamily));
}

/**
 * The type a mixed-damage hit is labelled by where one type must stand for
 * the whole hit (Counter coverage, the hit's event label): the heaviest
 * component, the first listed on a tie (owner #23/#24).
 */
export function dominantDamageType(components) {
  let best = null;
  for (const c of components || []) if (!best || c.weight > best.weight) best = c;
  return best?.type || null;
}

/**
 * The damage type a weapon-typed card deals through a piece of `family` whose
 * own type is `damageType`. A card with `attack.weaponDamage` ({ families,
 * types }) keeps the piece's type only when the piece is of one of those
 * families and its type is one of those types; otherwise it deals types[0]
 * (Blood Tithe: a blade's slashing or piercing, a piercing shield or bow's
 * piercing, else slashing — owner #19, #24).
 */
export function weaponDamageType(attack, family, damageType) {
  const rule = attack?.weaponDamage;
  if (!rule || !damageType) return damageType;
  return rule.families.includes(family) && rule.types.includes(damageType) ? damageType : rule.types[0];
}

/**
 * A mixed card's components with its weapon part (the one component whose
 * type is a weaponDamage type) dealt as weaponDamageType resolves it; the
 * other parts are fixed (Blood Tithe: weapon part + Necrotic, owner #24).
 */
export function weaponDamageComponents(attack, family, damageType) {
  if (!attack?.components || !attack.weaponDamage) return attack?.components;
  const type = weaponDamageType(attack, family, damageType);
  if (!type) return attack.components;
  return attack.components.map((c) => (attack.weaponDamage.types.includes(c.type) ? { ...c, type } : c));
}

/** Effective tags belong to this resolved attack, never the stored card row. */
export function resolvedAttackTags(cardTags, source, attack, damageTypes) {
  const hasDelivery = cardTags.some((tag) => ['delivery:melee', 'delivery:projectile'].includes(tag));
  const inherited = (source.tags || []).filter((tag) => !hasDelivery || !['delivery:melee', 'delivery:projectile'].includes(tag));
  const passive = (tag) => !/^(source:|damage:|fx:|item:)/.test(tag);
  const components = attack.components || [{ type: attack.damageType || source.damageType }];
  return [...new Set([
    ...cardTags.filter(passive), ...inherited.filter(passive),
    `source:${attack.source || source.sourceType || 'weapon'}`,
    ...components.map((c) => damageTypes[c.type].tag),
  ])];
}
