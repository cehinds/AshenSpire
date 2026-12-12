// The same neutral, attributed card-face baseline used by playingCardModel.
// Reference profiles/runs are initialized only on the first headless request.
import { contentBundle } from '../content/index.js';
import { CardUpgradeRules } from './cardUpgradeRules.js';
import * as Registries from './registries.js';
import * as State from './state.js';
import * as Profile from './gameProfile.js';
// Card power is tuned on the pre-element figure; only faces add the element stages.
import {
    staticCardTokens,
    PrepareStaticCardTokenReader,
    PRE_ELEMENT_TOKENS
} from './playingCard.js';
import { computeTokenBindings } from './validate/tokenBindings.js';
import { EffectFaceScale } from './features/statusFace.js';
import { ApplyGearCardRules, GearAlwaysOn } from './gearEffects.js';
import { CardChargeRules } from './chargedCost.js';
import { gameProfileEffectiveAttributes } from './gameProfileGear.js';
import { gameProfileAttributes } from './gameProfileRun.js';
import { CONTENT_KEYS } from './simpleCombatFlags.js';

const probeScopes = new WeakMap();
const referencesByRegistry = new WeakMap();
const contextCaches = new WeakMap();
const projectedDefinitions = new WeakMap();
const frozenPlainSubtrees = new WeakMap();
let defaultRegistries;
let defaultProfile;
const transient = new Set([
  '_edited',
  '_custom',
  '_generated',
  '_cpMiss',
  'scoringOverride',
  '_autoName',
  '_autoNameCore',
  '_autoNameBudget',
  '_nameRoll',
  '_upgradeEdited',
]);
// Neutral-face inputs only; piles, enemy state and stance receipts never change the baseline.
const contextFields = [
  'class',
  'classId',
  'attributes',
  'allocatedAttributes',
  'faceAttributes',
  'loadout',
  'deck',
  'relics',
  'itemUpgradeLevels',
  'itemUpgradePicks',
  'itemCategories',
  'itemRanks',
  'itemProps',
  'gearRules',
  'gearState',
  'level',
  'levelRewardRuleSnapshot',
  'classLevelBonusVersion',
  'classUnequipped',
  'equipmentProfileRuleSnapshot',
  'derivedStatRuleSnapshot',
  'combatExpansionVersion',
  'core2ActionRulesVersion',
  'fixCoreRules',
];

// An opaque handle for one synchronous upgrade operation; its records stay private.
export function CreateCardUpgradeProjectionScope()
{
  const scope = Object.freeze({});
  probeScopes.set(scope, { records: new WeakMap(), definitions: new WeakMap() });
  return scope;
}

// A deeply frozen plain subtree cannot change, so its objects are listed once and
// replayed into `seen`; shared references are still caught.
function replayFrozenSubtree(nodes, seen)
{
  for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += 1)
  {
    const node = nodes[nodeIndex];
    if (seen.has(node))
    {
      return true;
    }
    seen.add(node);
  }
  return false;
}

// The subtree's objects when it and every object below it is frozen; null otherwise.
function frozenSubtreeNodes(value, objectChildren)
{
  if (!Object.isFrozen(value))
  {
    return null;
  }
  const nodes = [value];
  for (let childIndex = 0; childIndex < objectChildren.length; childIndex += 1)
  {
    const child = objectChildren[childIndex];
    const childNodes = frozenPlainSubtrees.get(child);
    if (!childNodes)
    {
      return null;
    }
    nodes.push(...childNodes);
  }
  return nodes;
}

// True when only native cloning can copy the value: functions, accessors, $comment,
// shared or cyclic references, or non-plain prototypes.
function needsNativeNormalization(value, seen = new Set())
{
  if (typeof value === 'function' || typeof value === 'symbol')
  {
    return true;
  }
  if (!value || typeof value !== 'object')
  {
    return false;
  }
  const knownNodes = frozenPlainSubtrees.get(value);
  if (knownNodes)
  {
    return replayFrozenSubtree(knownNodes, seen);
  }
  if (seen.has(value))
  {
    return true;
  }
  seen.add(value);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== Array.prototype && prototype !== null)
  {
    return true;
  }
  const objectChildren = [];
  const ownKeys = Object.keys(value);
  for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1)
  {
    const key = ownKeys[keyIndex];
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (key === '$comment' || !Object.hasOwn(descriptor, 'value') || needsNativeNormalization(descriptor.value, seen))
    {
      return true;
    }
    if (descriptor.value && typeof descriptor.value === 'object')
    {
      objectChildren.push(descriptor.value);
    }
  }
  const nodes = frozenSubtreeNodes(value, objectChildren);
  if (nodes)
  {
    frozenPlainSubtrees.set(value, nodes);
  }
  return false;
}

// True when JSON.stringify would merge this value with a different one: undefined,
// a non-finite number, -0 or an array hole. Only plain data reaches this check.
function hasLossyJson(value)
{
  if (value === undefined)
  {
    return true;
  }
  if (typeof value === 'number')
  {
    return !Number.isFinite(value) || Object.is(value, NegativeZero);
  }
  if (!value || typeof value !== 'object')
  {
    return false;
  }
  const keys = Object.keys(value);
  if (Array.isArray(value) && keys.length !== value.length)
  {
    return true;
  }
  return keys.some(key => hasLossyJson(value[key]));
}

// An own `__proto__` field stays an own field, so the kernel still refuses it.
function CopyOwnField(target, key, value)
{
  if (key !== PrototypeKey)
  {
    target[key] = value;
    return;
  }
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

// The definition without its editor-only fields, as a fresh top-level copy.
function AuthoredFields(def)
{
  const authored = {};
  const definitionKeys = Object.keys(def || {});
  for (let keyIndex = 0; keyIndex < definitionKeys.length; keyIndex += 1)
  {
    const key = definitionKeys[keyIndex];
    if (!transient.has(key))
    {
      CopyOwnField(authored, key, def[key]);
    }
  }
  return authored;
}

function contextSignature(rules)
{
  return JSON.stringify([
    ...contextFields.map(key => rules[key]),
    rules.player?.liveStats?.base?.attributes ?? rules.player?.attributes,
    rules.player?.allocatedAttributes,
  ]);
}

function freeze(value)
{
  if (value && typeof value === 'object' && !Object.isFrozen(value))
  {
    const items = Object.values(value);
    for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1)
    {
      const item = items[itemIndex];
      freeze(item);
    }
    Object.freeze(value);
  }
  return value;
}

const ReferenceCompletedRunIds = ['a', 'b', 'c'];
const MaxCachedProjections = 512;
const WholeNumberText = /^\d+$/;
const NegativeZero = -0;
const PrototypeKey = '__proto__';

function DefaultReferenceRegistries()
{
  if (!defaultRegistries)
  {
    defaultProfile = Profile.resolveGameProfile('default');
    const content = Profile.applyGameProfileToContent(contentBundle, defaultProfile);
    defaultRegistries = Profile.bindGameProfileRegistries(Registries.createRegistries(content), defaultProfile);
  }
  return defaultRegistries;
}

function PreferredReferenceClassId(def, scoreReference)
{
  if (scoreReference.classes.includes(def?.class))
  {
    return def.class;
  }
  const magic = def?.tags?.includes(scoreReference.magicTag)
    || def?.damageSchool && def.damageSchool !== scoreReference.physicalSchool;
  return magic
    ? scoreReference.magicClass
    : scoreReference.martialClass;
}

// A project that dropped the preferred class still gets a run: its first class the profile gives
// attributes to, read through the same door the run's creation uses.
function ReferenceClassId(def, scoreReference, registries)
{
  const preferred = PreferredReferenceClassId(def, scoreReference);
  const profile = registries.gameProfile;
  if (gameProfileAttributes(profile, preferred))
  {
    return preferred;
  }
  const authored = Object.keys(Profile.gameContent(profile, CONTENT_KEYS.classAttributes) ?? {});
  const candidates = [...registries.classes.all().map((row) => row.id), ...authored];
  return candidates.find((id) => gameProfileAttributes(profile, id)) ?? preferred;
}

// A neutral run on the registry's own profile, never the player's progressed state.
export function CardScoreReferenceContext(def, { registries } = {})
{
  registries = registries?.gameProfile
    ? registries
    : DefaultReferenceRegistries();
  const profile = registries.gameProfile;
  let entry = referencesByRegistry.get(registries);
  if (!entry || entry.profile !== profile)
  {
    entry = { profile, references: new Map() };
    referencesByRegistry.set(registries, entry);
  }
  const { references } = entry;
  const scoreReference = CardUpgradeRules(registries).scoreReference;
  const classId = ReferenceClassId(def, scoreReference, registries);
  if (!references.has(classId))
  {
    const rules = State.createRunState({
      registries,
      classId,
      seed: scoreReference.seed,
      runId: `score-reference-${classId}`,
      shareFrozenProfile: true,
      ignoreClassLocks: true,
      profileMeta: { gameProfileUnlocks: { [profile.id]: { completedRunIds: [...ReferenceCompletedRunIds] } } },
    });
    rules.relics = [];
    references.set(classId, { registries, rules });
  }
  return references.get(classId);
}

// A profile holding only this card, without resource variants, so edited costs stay authoritative.
// It carries the registries' balance so the card is priced with their charge rules.
function SingleCardSubject(profile, card, registries)
{
  return {
    gameProfile: {
      ...profile,
      content: { ...profile.content, cards: [card], resourceVariants: {} },
    },
    balance: registries?.balance,
  };
}

// Probes reuse one subject per scope; the slot is emptied again so no candidate is kept.
function ProjectProbeCard(scoped, profile, source, registries)
{
  const subject = scoped.probeSubject ||= SingleCardSubject(profile, null, registries);
  const slot = subject.gameProfile.content.cards;
  slot[0] = source;
  try
  {
    return Profile.ProjectGameCardProbe(subject, source.id);
  }
  finally
  {
    slot[0] = null;
  }
}

// The strict probe projection, or a plain copy where the profile has no content.
function ProbeCardFor(scoped, profile, source, registries)
{
  const projected = profile?.content
    ? ProjectProbeCard(scoped, profile, source, registries)
    : null;
  return projected || structuredClone(source);
}

// projectGameCard returns a frozen clone; only its effects are written below.
function ProjectPublicCard(profile, source, registries)
{
  const subject = SingleCardSubject(profile, source, registries);
  const projected = Profile.projectGameCard(subject, source.id);
  if (!projected)
  {
    return null;
  }
  return Array.isArray(projected.effects)
    ? { ...projected, effects: projected.effects.map(effect => ({ ...effect })) }
    : { ...projected };
}

function FaceAttributes(registries, rules)
{
  const playerAttributes = rules.player && !Array.isArray(rules.deck)
    ? rules.player.liveStats?.base?.attributes ?? rules.player.attributes
    : undefined;
  const attributes = rules.faceAttributes ?? playerAttributes;
  if (attributes === undefined && rules.gameProfile && Array.isArray(rules.deck))
  {
    return gameProfileEffectiveAttributes(registries, rules);
  }
  return attributes;
}

function ProjectionContext(registries, rules, signature, profile)
{
  let gear = null;
  if (rules.gearRules)
  {
    gear = { rules: rules.gearRules, state: rules.gearState || {} };
  }
  else if (rules.loadout)
  {
    gear = GearAlwaysOn(registries, rules);
  }
  const attributes = FaceAttributes(registries, rules);
  const tokenRules = { ...rules, gearRules: [], gearState: {}, ...(attributes ? { faceAttributes: attributes } : {}) };
  delete tokenRules.faceDefinition;
  return { cache: new Map(), gear, tokenRules, signature, profile };
}

// Token values per effect field, in mechanic units; symbolic values stay unset.
function MechanicalFieldValues(card, tokens, bindings, registries)
{
  const values = (card.effects || []).map(() => ({}));
  let packetAdded = false;
  for (let bindingIndex = 0; bindingIndex < bindings.length; bindingIndex += 1)
  {
    const binding = bindings[bindingIndex];
    let value = tokens[binding.token];
    // Evade's face may print a whole-number string; keep that count.
    if (typeof value === 'string' && WholeNumberText.test(value))
    {
      value = Number(value);
    }
    if (typeof value !== 'number' || !Number.isFinite(value))
    {
      continue;
    }
    const effect = card.effects[binding.index];
    const scaled = binding.field === 'amount' || binding.field === 'stacks';
    value /= scaled
      ? EffectFaceScale(effect, registries)
      : 1;
    // A packet face prints two channels; CP prices the whole hit.
    if (!packetAdded && effect.op === 'damage' && binding.field === 'amount' && Number.isFinite(tokens.packet))
    {
      value += tokens.packet;
      packetAdded = true;
    }
    values[binding.index][binding.field] = value;
  }
  return values;
}

// Frozen projected card, per-effect mechanic values and the visible token map.
// No combat stance, enemy mitigation or invented CP pins.
/**
 * A list of effects the card does not carry itself (a trigger's `do`), valued as the card's own
 * effects are: formula amounts become their numbers.
 */
export function ProjectEffectsLikeCard(def, effects, options = {})
{
  const { triggers: ownTriggers, ...withoutTriggers } = def;
  return ProjectCardMechanicalValues({ ...withoutTriggers, effects }, options).card.effects;
}

export function ProjectCardMechanicalValues(def, { registries, rules, projectionScope } = {})
{
  const operation = probeScopes.get(projectionScope);
  const probeDefinitions = operation?.definitions;
  const probe = !!operation;
  const previous = projectedDefinitions.get(def) || probeDefinitions?.get(def);
  if (previous)
  {
    def = previous.source;
  }
  if (!registries || !rules)
  {
    const reference = CardScoreReferenceContext(def, { registries });
    registries ||= reference.registries;
    rules ||= reference.rules;
  }
  let byRules = contextCaches.get(registries);
  if (!byRules)
  {
    byRules = new WeakMap();
    contextCaches.set(registries, byRules);
  }
  const profile = rules.gameProfile || registries.gameProfile;
  // Only a plan's scope may reuse a fingerprint; ordinary calls always recompute it.
  let scoped = operation?.records.get(rules);
  if (!scoped || scoped.profile !== profile || scoped.registries !== registries)
  {
    scoped = { signature: contextSignature(rules), profile, registries };
    operation?.records.set(rules, scoped);
  }
  const signature = scoped.signature;
  const previousStillValid = previous
    && previous.registries === registries
    && previous.rules === rules
    && previous.signature === signature
    && previous.profile === profile;
  if (previousStillValid)
  {
    return previous.result;
  }
  let context = byRules.get(rules);
  if (!context || context.signature !== signature || context.profile !== profile)
  {
    context = ProjectionContext(registries, rules, signature, profile);
    byRules.set(rules, context);
  }
  const { gear, tokenRules } = context;
  const cache = probe
    ? scoped.probeCache ||= new Map()
    : context.cache;
  const authored = AuthoredFields(def);
  const key = JSON.stringify(authored);
  let data = cache.get(key);
  let probeSource;
  let probeCard;
  if (probe)
  {
    const native = needsNativeNormalization(authored);
    probeSource = native
      ? structuredClone(authored)
      : authored;
    // A lossless key proves this exact source already projected; a merged key re-checks it.
    const keyIsExact = data && !native && !hasLossyJson(authored);
    if (!keyIsExact)
    {
      probeCard = ProbeCardFor(scoped, profile, probeSource, registries);
    }
  }
  if (!data)
  {
    const source = probe
      ? probeSource
      : structuredClone(authored);
    let card = probeCard;
    if (!probe && profile?.content)
    {
      card = ProjectPublicCard(profile, source, registries) || card;
    }
    card ||= structuredClone(source);
    // Always-on gear applies once, as staticCardTokens does, so its effects are bound too.
    if (gear?.rules?.length)
    {
      card = ApplyGearCardRules(gear.rules, card, gear.state, CardChargeRules(registries));
    }
    if (probe && !scoped.tokenReader)
    {
      scoped.tokenReader = PrepareStaticCardTokenReader(registries, tokenRules, PRE_ELEMENT_TOKENS);
    }
    const tokens = probe
      ? scoped.tokenReader(card)
      : staticCardTokens(card, registries, tokenRules, PRE_ELEMENT_TOKENS);
    const bindings = computeTokenBindings(card.effects || []);
    const values = MechanicalFieldValues(card, tokens, bindings, registries);
    for (let index = 0; index < values.length; index += 1)
    {
      Object.assign(card.effects[index], values[index]);
    }
    data = freeze({ card, values, tokens, bindings });
    const definitions = probe
      ? probeDefinitions
      : projectedDefinitions;
    definitions.set(card, { source, registries, rules, profile, signature, result: data });
    cache.set(key, data);
    if (cache.size > MaxCachedProjections)
    {
      cache.delete(cache.keys().next().value);
    }
  }
  return data;
}
