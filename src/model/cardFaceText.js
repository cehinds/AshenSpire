// src/model/cardFaceText.js — the text a playing card's face says, as lines.
//
// ONE MODEL FOR EVERY CARD FACE. It reads the same context combatCardSummary
// reads (cardSummaryContext in playingCard.js), so a number on the face comes
// from the same preview the engine executes (SPEC §3.13) and never from a
// second formula. Output objects, op phrasing rules, guard rules, and segment
// pipelines are driven by games/ashenspire/content/cardFaceTextConfig.json.
//
// Returns null for a card with an effect it cannot phrase (the same cases as
// combatCardSummary). The caller then keeps the authored text.

import { uiStrings } from '../content/generated/uiStrings.js';
import { cardFaceTextConfig } from '../content/generated/cardFaceTextConfig.js';
import { effectiveD20Percent } from './d20Chance.js';
import { coreSmashClause } from './smashClause.js';
import { stanceEntryBonuses, stanceRulesFor, stanceOf } from './stanceRules.js';
import { fixCoreEnabled, evadeGrantOnlyCard } from './fixCoreMechanics.js';
import { armsAsCoreCounter } from './profileStance.js';
import { EffectiveCostGrowth } from './combatMechanics.js';
import {
  cardSummaryContext,
  combatCardDamageLabel,
  splitOf,
  AllEnemySpread,
  CardHpLossWording,
  PlayConditionPhrase,
  PoiseFaceClauseHidden,
} from './playingCard.js';
import { EffectFaceScale, StatusFaceScale, StatusFaceWord } from './features/statusFace.js';
import { spellDefenseSplit } from './spellDefense.js';
import { tagService } from './tagService.js';
import { resolve as resolveTags } from '../content/tags.js';
import { combatExpansionMatchups } from '../content/combatMatchups.js';
import { WitherRemaining } from './wither.js';

const {
  defaultOptions: DEFAULT_OPTIONS,
  templates: TEMPLATES,
  rules: RULES,
  rampMatch: RAMP_MATCH,
  kinds: KINDS,
  opRules: OP_RULES,
  segmentPipeline: SEGMENT_PIPELINE,
  specialOps: SPECIAL_OPS,
  targets: TARGETS,
  statuses: STATUSES,
  predicates: PREDICATES,
  fields: FIELDS,
  prefixes: PREFIXES,
  types: TYPES,
  lineOrder: LINE_ORDER,
  conciseCounterLeadKind: CONCISE_COUNTER_LEAD_KIND,
  keywords: KEYWORDS,
  enemyTargets: ENEMY_TARGETS,
  statusNeverPhrased: STATUS_NEVER_PHRASED,
  mechanicStatuses: MECHANIC_STATUSES,
  cardChangeWords: CARD_CHANGE_WORDS,
  attributeAbbreviations: ATTRIBUTE_ABBREVIATION,
  costGrowthPools: COST_GROWTH_POOLS,
  uncappedDisplayThreshold: UNCAPPED_DISPLAY_THRESHOLD,
  chanceBounds: CHANCE_BOUNDS,
  counterModes: COUNTER_MODES,
  counterPayloadRows: COUNTER_PAYLOAD_ROWS,
  breakFields: BREAK_FIELDS,
  chargeBonusLabels: CHARGE_BONUS_LABELS,
  entryFallbackWords: ENTRY_FALLBACK_WORDS,
  areaSuffixByTarget: AREA_SUFFIX_BY_TARGET,
  removeStatusSuffixByTarget: REMOVE_STATUS_SUFFIX_BY_TARGET,
  moveEngagement: MOVE_ENGAGEMENT,
  tagRiderSegmentKinds: TAG_RIDER_SEGMENT_KINDS,
  coreCounterStringId: CORE_COUNTER_STRING_ID,
  valClass: VAL_CLASS,
  phrases: PHRASES,
} = cardFaceTextConfig;

const UNPHRASEABLE = Symbol('unphraseable');
const fail = () =>
{
  throw UNPHRASEABLE;
};

function cloneTemplateValue(value)
{
  if (Array.isArray(value))
  {
    return value.map(cloneTemplateValue);
  }
  if (value && typeof value === TYPES.object)
  {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneTemplateValue(item)]),
    );
  }
  return value;
}

function createFromTemplate(template, overrides = null)
{
  const instance = cloneTemplateValue(template);
  if (!overrides)
  {
    return instance;
  }
  for (const [key, value] of Object.entries(overrides))
  {
    if (value !== undefined)
    {
      instance[key] = value;
    }
  }
  return instance;
}

function fillTemplate(template, tokens)
{
  return String(template).replace(/\{(\w+)\}/g, (match, key) =>
  {
    if (!Object.hasOwn(tokens, key))
    {
      return match;
    }
    const resolved = typeof tokens[key] === 'function'
      ? tokens[key]()
      : tokens[key];
    return String(resolved);
  });
}

function formatValSpan(cls, text)
{
  return fillTemplate(TEMPLATES.valSpan, { cls, text });
}

function isExpandedDefense(def)
{
  return RULES.expandedDefenseMatchers.some(
    matcher => def[matcher.field] === matcher.equals,
  );
}

function matchesCardGuard(def, guard)
{
  const value = def[guard.field];
  if (guard.truthy)
  {
    return Boolean(value);
  }
  if (guard.equals !== undefined)
  {
    return value === guard.equals;
  }
  if (guard.inList)
  {
    return Boolean(cardFaceTextConfig[guard.inList]?.includes(value));
  }
  if (guard.nonEmptyArray)
  {
    return Boolean(value?.length);
  }
  return false;
}

// A chance note shows only a partial 5% step: a sure (100) or sure-failure (0) rolled chance prints nothing.
export const partialChance = chance => (
  effectiveD20Percent(chance) > CHANCE_BOUNDS.min
  && effectiveD20Percent(chance) < CHANCE_BOUNDS.max
);

const canonical = value => JSON.stringify(
  value,
  (key, item) => (
    item && typeof item === TYPES.object && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item
  ),
);

function counterModeOf(def, profile)
{
  const defaults = combatExpansionMatchups.counter.defaultCoverage;
  if (!def.counterCoverage)
  {
    return profile.counterMode || (profile.camp === RULES.spellCamp ? RULES.spellCamp : RULES.meleeMode);
  }
  return Object.keys(defaults).find(
    mode => canonical(defaults[mode]) === canonical(def.counterCoverage),
  ) || null;
}

function esc(value)
{
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Wither count shown on face: remaining plays in live combat, else authored N. */
export function WitherFaceCount(cardDef, rules = null, instanceId = null)
{
  const hasValidWither = Number.isSafeInteger(cardDef?.wither) && cardDef.wither >= RULES.minWither;
  const hasExhaustKeyword = Boolean(cardDef?.keywords?.includes(FIELDS.exhaustKeyword));
  if (!hasValidWither || hasExhaustKeyword)
  {
    return null;
  }
  const hasLiveInstance = Boolean(rules?.player?.abilityRiders && instanceId);
  return hasLiveInstance
    ? WitherRemaining(rules.player, { instanceId }, cardDef)
    : cardDef.wither;
}

/** Rising-cost text from the costGrowth the engine charges under `ctx`, or null when cost does not rise. */
export function CostGrowthFaceText(authoredGrowth, ctx = null)
{
  const growth = authoredGrowth
    ? EffectiveCostGrowth({ costGrowth: authoredGrowth }, ctx)
    : null;
  if (!growth)
  {
    return null;
  }
  const activePools = COST_GROWTH_POOLS.filter(({ key }) => Number(growth[key]) > RULES.minPositive);
  if (!activePools.length)
  {
    return null;
  }
  const perUse = growth.perUse > RULES.minPerUse ? growth.perUse : RULES.minPerUse;
  const isSharedScope = growth.scope === RULES.sharedCostScope || growth.perCard === true;
  const timingPhrase = isSharedScope
    ? (perUse > RULES.minPerUse
      ? fillTemplate(PHRASES.costGrowthEveryNCard, { perUse })
      : PHRASES.costGrowthEachCard)
    : (perUse > RULES.minPerUse
      ? fillTemplate(PHRASES.costGrowthEveryNPlay, { perUse })
      : PHRASES.costGrowthEachPlay);
  const maxSteps = growth.uncapped ? Infinity : growth.max;
  const isMultiPool = activePools.length > RULES.singleCount;
  const formatCap = ({ key, unit }) =>
  {
    const unitSuffix = isMultiPool ? `${PHRASES.space}${unit}` : '';
    return `${PHRASES.plusSign}${growth[key] * maxSteps}${unitSuffix}`;
  };
  const capText = maxSteps < UNCAPPED_DISPLAY_THRESHOLD
    ? fillTemplate(PHRASES.costGrowthCap, {
      caps: activePools.map(formatCap).join(PHRASES.listJoin),
    })
    : '';
  const stepText = activePools
    .map(({ key, unit }) => fillTemplate(PHRASES.costGrowthStep, {
      amount: growth[key],
      unit,
    }))
    .join(PHRASES.listJoin);
  return fillTemplate(PHRASES.costGrowthLine, {
    step: stepText,
    timing: timingPhrase,
    cap: capText,
  });
}

/** Rule rider lines appended to any face: Wither and rising cost. */
export function CardRuleRiderLines(cardDef, rules = null, instanceId = null)
{
  const lines = [];
  const witherCount = WitherFaceCount(cardDef, rules, instanceId);
  if (witherCount !== null)
  {
    lines.push(createFromTemplate(TEMPLATES.line, {
      kind: KINDS.detail,
      html: fillTemplate(PHRASES.wither, {
        count: formatValSpan(VAL_CLASS.base, witherCount),
      }),
    }));
  }
  const growthText = CostGrowthFaceText(cardDef?.costGrowth, rules);
  if (growthText)
  {
    lines.push(createFromTemplate(TEMPLATES.line, {
      kind: KINDS.detail,
      html: esc(growthText),
    }));
  }
  return lines;
}

export function withChargedEffects(def, preview = null)
{
  return Array.isArray(preview?.chargedEffects) && preview.chargedEffects !== def.effects
    ? { ...def, effects: preview.chargedEffects }
    : def;
}

/** The card-face lines for `def`, or null when a part of it cannot be phrased. */
export function cardFaceLines(def, preview = null, registries = null, rules = null, options = {})
{
  const resolvedOptions = createFromTemplate(DEFAULT_OPTIONS, options);
  try
  {
    return buildLines(def, preview, registries, rules, resolvedOptions);
  }
  catch (error)
  {
    if (error === UNPHRASEABLE)
    {
      return null;
    }
    throw error;
  }
}

// Ramp (SPEC §4.3): the face shows the number the card deals now and says what grows it,
// so the per-play formula the engine evaluates is read back as its plain amount here.
const isRampedAmount = amount => (
  amount?.f === RAMP_MATCH.op
  && amount.args?.[RAMP_MATCH.metricArgIndex]?.f === RAMP_MATCH.metricOp
  && amount.args[RAMP_MATCH.metricArgIndex].metric === RAMP_MATCH.metricName
);

function rampFace(def)
{
  if (!def.ramp || !def.effects?.some(effect => isRampedAmount(effect.amount)))
  {
    return createFromTemplate(TEMPLATES.rampResult, { def, line: null });
  }
  const { scope, stat, per } = def.ramp;
  const plain = {
    ...def,
    effects: def.effects.map(effect => (
      isRampedAmount(effect.amount)
        ? { ...effect, amount: effect.amount.args[RAMP_MATCH.baseArgIndex] }
        : effect
    )),
  };
  return createFromTemplate(TEMPLATES.rampResult, {
    def: plain,
    line: fillTemplate(RAMP_MATCH.template, {
      per: formatValSpan(VAL_CLASS.base, per),
      stat: RAMP_MATCH.stats[stat] ?? RAMP_MATCH.stats.default,
      scope: RAMP_MATCH.scopes[scope] ?? RAMP_MATCH.scopes.default,
    }),
  });
}

function makeFrag(cat, text, tagged = false)
{
  return createFromTemplate(
    tagged ? TEMPLATES.tagFrag : TEMPLATES.frag,
    { cat, text },
  );
}

function collectDependentStatusesFromEffects(effects)
{
  const dependent = new Set();
  const walk = predicate =>
  {
    if (!predicate || typeof predicate !== TYPES.object)
    {
      return;
    }
    if (predicate.p === PREDICATES.hasStatus && predicate.of === TARGETS.self)
    {
      dependent.add(predicate.status);
    }
    walk(predicate.pred);
    for (const child of predicate.preds || [])
    {
      walk(child);
    }
  };
  for (const effect of effects || [])
  {
    walk(effect.if);
  }
  return dependent;
}

function matchesVariantCondition(when, effect, def)
{
  if (!when)
  {
    return true;
  }
  if (when.field && when.truthy && !effect[when.field])
  {
    return false;
  }
  if (when.fieldEqualsCardId && effect[when.fieldEqualsCardId] !== def.id)
  {
    return false;
  }
  if (when.fieldEquals)
  {
    for (const [key, expected] of Object.entries(when.fieldEquals))
    {
      if (effect[key] !== expected)
      {
        return false;
      }
    }
  }
  return true;
}

function resolveRuleCategory(rule, effect, ctx)
{
  let cat = rule.cat;
  if (rule.allyCat && effect.target === TARGETS.ally)
  {
    cat = rule.allyCat;
  }
  for (const branch of rule.catBranches || [])
  {
    const matched = branch.equals !== undefined
      ? effect[branch.field] === branch.equals
      : Boolean(effect[branch.field]);
    if (matched)
    {
      cat = branch.cat;
    }
  }
  if (
    rule.dependentSelfCat
    && effect.target === TARGETS.self
    && ctx.dependentStatuses.has(effect.status)
  )
  {
    cat = rule.dependentSelfCat;
  }
  return cat;
}

function renderOpRule(rule, effect, index, ctx)
{
  if (
    rule.skipWhen === 'counterStackGrantPreview'
    && ctx.counter
    && ctx.preview?.counterStackGrant > RULES.minPositive
  )
  {
    return [];
  }
  const variant = rule.variants
    ? rule.variants.find(entry => matchesVariantCondition(entry.when, effect, ctx.def))
    : null;
  if (rule.variants && (!variant || variant.fail))
  {
    fail();
  }
  const template = variant?.template ?? rule.template;
  const branches = variant?.branches ?? rule.branches ?? [];
  if (rule.recordChance && effect.chance !== undefined && partialChance(effect.chance))
  {
    ctx.chances.push(createFromTemplate(TEMPLATES.chanceEntry, {
      name: ctx.title(effect.status),
      chance: effectiveD20Percent(effect.chance),
    }));
  }
  const tokens = {
    amount: () => ctx.num(ctx.n, ctx.base),
    signedAmount: () => `${ctx.n >= RULES.minPositive ? PHRASES.plusSign : ''}${ctx.num(ctx.n, ctx.base)}`,
    optionalAmount: () => (
      effect.amount === undefined
        ? rule.missingAmountText
        : ctx.num(ctx.n, ctx.base)
    ),
    allyPrefix: () => (effect.target === TARGETS.ally ? (rule.allyPrefix || '') : ''),
    area: () => ctx.area,
    statusTitle: () => esc(ctx.title(effect.status)),
    attrLabel: () => ATTRIBUTE_ABBREVIATION[effect.attribute] || esc(ctx.title(effect.attribute)),
    removeSuffix: () => REMOVE_STATUS_SUFFIX_BY_TARGET[effect.target] ?? ctx.area,
    stanceName: () => esc(
      ctx.registries?.stances?.has(effect.stance)
        ? ctx.registries.stances.get(effect.stance).name
        : effect.stance,
    ),
  };
  for (const field of rule.escapedFields || [])
  {
    tokens[field] = () => esc(effect[field]);
  }
  for (const branch of branches)
  {
    tokens[branch.token] = () =>
    {
      const matched = branch.equals !== undefined
        ? effect[branch.field] === branch.equals
        : Boolean(effect[branch.field]);
      return matched ? branch.truthy : branch.falsy;
    };
  }
  const cat = resolveRuleCategory(rule, effect, ctx);
  return [makeFrag(cat, fillTemplate(template, tokens))];
}

function phraseDamageEffect(effect, index, ctx)
{
  const { def, preview, registries, profile, ratings, n, base, area, counter, concise, conciseCounter } = ctx;
  const live = preview?.values?.[index];
  const hits = live?.hits ?? effect.hits ?? RULES.singleHit;
  if (typeof hits !== TYPES.number)
  {
    fail();
  }
  if (counter && preview?.counterReturn && live && hits === RULES.minPositive && live.totalDamage === RULES.minPositive)
  {
    return [];
  }
  const sequence = live?.faceHitDamages && hits > RULES.minPositive ? live.faceHitDamages : live?.hitDamages;
  const sequenceTotal = sequence === live?.hitDamages
    ? live?.totalDamage
    : sequence?.reduce((sum, amount) => sum + amount, RULES.minPositive);
  const unequal = sequence?.length > RULES.singleHit && sequence.some(amount => amount !== sequence[RULES.firstEffectIndex]);
  const spread = AllEnemySpread(live);
  const type = combatCardDamageLabel(def, preview, registries, index).split(PHRASES.damageLabelSeparator)[RULES.firstEffectIndex];
  const word = `${type ? `${esc(type)}${PHRASES.space}` : ''}${PHRASES.damageWord}`;
  const split = !unequal && !spread ? splitOf(def, profile, n, ratings, live) : null;
  const baseHits = typeof effect.hits === TYPES.number ? effect.hits : undefined;
  let text;
  if (spread)
  {
    const shown = spread.map(range => (
      range[0] === range[1]
        ? ctx.num(range[0], base)
        : `${ctx.num(range[0], base)}${PHRASES.rangeDash}${ctx.num(range[1], base)}`
    ));
    const same = shown.every(part => part === shown[RULES.firstEffectIndex]);
    text = same
      ? `${shown[RULES.firstEffectIndex]}${PHRASES.space}${word}${ctx.hitsSuffix(spread.length, baseHits)}`
      : `${shown.join(PHRASES.sumJoin)}${PHRASES.space}${word}`;
  }
  else if (split)
  {
    const baseSplit = typeof base === TYPES.number ? splitOf(def, profile, base, ratings) : null;
    text = `${ctx.typed(ctx.num(split.physical, baseSplit?.physical), ctx.typeWord(split.types.physical))}${PHRASES.listJoin}${ctx.typed(ctx.num(split.magic, baseSplit?.magic), ctx.typeWord(split.types.magic))}${PHRASES.space}${PHRASES.damageWord}${ctx.hitsSuffix(hits, baseHits)}`;
  }
  else if (unequal)
  {
    text = fillTemplate(PHRASES.unequalHitsTotal, {
      parts: sequence.map(amount => ctx.num(amount, base)).join(PHRASES.sumJoin),
      word,
      total: ctx.num(sequenceTotal, typeof base === TYPES.number ? base * sequence.length : undefined),
      count: sequence.length,
    });
  }
  else
  {
    text = `${ctx.num(n, base)}${PHRASES.space}${word}${ctx.hitsSuffix(hits, baseHits)}`;
  }
  const damageFrags = [
    makeFrag(KINDS.damage, conciseCounter && hits === RULES.singleHit ? ctx.num(n, base) + area : text + area),
  ];
  if (!counter && !ctx.hasExplicitPoiseDamage && live?.weaponPoise > RULES.minPositive)
  {
    const wp = live.weaponPoise;
    const wpBase = live.weaponPoiseBase ?? wp;
    const poiseText = `${ctx.num(wp, wpBase)}${PHRASES.space}${PHRASES.poiseWord}${concise ? '' : PHRASES.damageSuffix}${ctx.hitsSuffix(hits, baseHits)}`;
    damageFrags.push(makeFrag(KINDS.damage, poiseText + area));
  }
  const breaks = BREAK_FIELDS
    .filter(({ key }) => effect[key] > RULES.minPositive)
    .map(({ key, label }) => makeFrag(
      KINDS.break,
      `${ctx.num(effect[key], effect[key])}${PHRASES.space}${label}`,
    ));
  return [...breaks, ...damageFrags];
}

function phraseMeterDamageEffect(effect, index, ctx)
{
  const { def, preview, n, base, area, counter, concise, poiseMerge, state } = ctx;
  if (counter && preview?.counterReturn && !(n > RULES.minPositive))
  {
    return [];
  }
  const extraWp = effect.op === SPECIAL_OPS.poiseDamage
    && !counter
    && !state.weaponPoiseFolded
    && ctx.previewWeaponPoiseTotal > RULES.minPositive
    ? ctx.previewWeaponPoiseTotal
    : RULES.minPositive;
  const extraWpBase = extraWp > RULES.minPositive ? ctx.previewWeaponPoiseBaseTotal : RULES.minPositive;
  if (extraWp > RULES.minPositive)
  {
    state.weaponPoiseFolded = true;
  }
  const merged = poiseMerge?.get(index);
  if (merged)
  {
    if (!merged.leader)
    {
      return [];
    }
    const live = merged.indices.map(i => ctx.value(def.effects[i], i));
    const authored = merged.indices.map(i => ctx.baseOf(def.effects[i], i, FIELDS.amount));
    const sum = list => list.reduce((total, amount) => total + amount, RULES.minPositive);
    const mergedBase = authored.every(amount => typeof amount === TYPES.number)
      ? sum(authored) + extraWpBase
      : undefined;
    return [makeFrag(
      KINDS.damage,
      `${ctx.num(sum(live) + extraWp, mergedBase)}${PHRASES.space}${PHRASES.poiseWord}${concise ? '' : PHRASES.damageSuffix}${area}`,
    )];
  }
  const shownPoise = typeof n === TYPES.number ? n + extraWp : n;
  const basePoise = typeof base === TYPES.number ? base + extraWpBase : base;
  const meterWord = effect.op === SPECIAL_OPS.poiseDamage ? PHRASES.poiseWord : PHRASES.wardWord;
  return [makeFrag(
    KINDS.damage,
    `${ctx.num(shownPoise, basePoise)}${PHRASES.space}${meterWord}${concise ? '' : PHRASES.damageSuffix}${area}`,
  )];
}

function phraseBlockEffect(effect, index, ctx)
{
  const { def, profile, ratings, n, base } = ctx;
  const defense = isExpandedDefense(def)
    ? (ctx.defenseValue(effect, index) || spellDefenseSplit({ ...def, combatProfile: profile }, n))
    : null;
  if (defense)
  {
    const baseSplit = typeof base === TYPES.number
      ? spellDefenseSplit({ ...def, combatProfile: profile }, base)
      : null;
    const allyPrefix = effect.target === TARGETS.ally ? PHRASES.allyGainsPrefix : '';
    const cat = effect.target === TARGETS.ally ? KINDS.bonus : KINDS.gain;
    return [makeFrag(
      cat,
      `${allyPrefix}${ctx.num(defense.block, baseSplit?.block)}${PHRASES.space}${PHRASES.blockWord}${PHRASES.listJoin}${ctx.num(defense.ward, baseSplit?.ward)}${PHRASES.space}${PHRASES.wardWord}`,
    )];
  }
  if (effect.target === TARGETS.ally)
  {
    return [makeFrag(
      KINDS.bonus,
      `${PHRASES.allyGainsPrefix}${ctx.num(n, base)}${PHRASES.space}${PHRASES.blockWord}`,
    )];
  }
  const split = splitOf(def, profile, n, ratings);
  if (split)
  {
    const baseSplit = typeof base === TYPES.number ? splitOf(def, profile, base, ratings) : null;
    return [makeFrag(
      KINDS.gain,
      `${ctx.num(split.physical, baseSplit?.physical)}${PHRASES.space}${PHRASES.blockWord}${PHRASES.listJoin}${ctx.num(split.magic, baseSplit?.magic)}${PHRASES.space}${PHRASES.wardWord}`,
    )];
  }
  return [makeFrag(KINDS.gain, `${ctx.num(n, base)}${PHRASES.space}${PHRASES.blockWord}`)];
}

function phraseApplyStatusEffect(effect, index, ctx)
{
  const { def, registries, counter, area, representedRules } = ctx;
  if (effect.tags?.length)
  {
    fail();
  }
  const allowCounterGrounded = counter
    && def.defenseRulesVersion === RULES.counterDefenseRulesVersion
    && effect.status === STATUSES.grounded;
  if (STATUS_NEVER_PHRASED.includes(effect.status) && !allowCounterGrounded)
  {
    fail();
  }
  if (effect.chance !== undefined)
  {
    if (typeof effect.chance !== TYPES.number)
    {
      fail();
    }
    if (partialChance(effect.chance))
    {
      ctx.chances.push(createFromTemplate(TEMPLATES.chanceEntry, {
        name: ctx.title(effect.status),
        chance: effectiveD20Percent(effect.chance),
      }));
    }
  }
  const stacks = ctx.value(effect, index, FIELDS.stacks);
  const stacksBase = ctx.baseOf(effect, index, FIELDS.stacks);
  const faceWord = StatusFaceWord(effect.status);
  const name = faceWord
    ? `${ctx.num(stacks, stacksBase)}${PHRASES.space}${faceWord}`
    : `${esc(ctx.title(effect.status))}${PHRASES.space}${ctx.num(stacks, stacksBase)}`;
  const duration = ctx.durationOf(effect);
  const out = [];
  if (effect.target === TARGETS.self && effect.status === STATUSES.precision)
  {
    out.push(makeFrag(
      KINDS.bonus,
      `${PHRASES.plusSign}${ctx.num(stacks, stacksBase)}${PHRASES.space}${PHRASES.precisionWord}${duration}`,
    ));
  }
  else if (
    effect.target === TARGETS.self
    && effect.status === STATUSES.evade
    && !duration
    && effect.thisTurn !== true
  )
  {
    out.push(makeFrag(KINDS.bonus, name));
  }
  else if (effect.target === TARGETS.self && effect.thisTurn === true)
  {
    out.push(makeFrag(KINDS.gain, `${name}${PHRASES.space}${PHRASES.thisTurn}`));
  }
  else if (effect.target === TARGETS.self)
  {
    out.push(makeFrag(KINDS.gain, `${name}${duration}`));
  }
  else if (ENEMY_TARGETS.includes(effect.target))
  {
    out.push(makeFrag(KINDS.status, `${name}${duration}${area}`));
  }
  else if (effect.target === TARGETS.ally)
  {
    out.push(makeFrag(KINDS.bonus, fillTemplate(PHRASES.applyStatusToAlly, { name, duration })));
  }
  else
  {
    out.push(makeFrag(KINDS.bonus, fillTemplate(PHRASES.applyStatusOther, { name, duration, area })));
  }
  if (
    MECHANIC_STATUSES.includes(effect.status)
    && !representedRules.includes(`${PREFIXES.statusRule}${effect.status}`)
  )
  {
    const explanation = registries?.statuses?.has(effect.status)
      && registries.statuses.get(effect.status).tooltip;
    if (!explanation)
    {
      fail();
    }
    out.push(makeFrag(KINDS.bonus, esc(explanation.replace(/\.$/, ''))));
  }
  return out;
}

function phraseMoveEngagementEffect(effect, index, ctx)
{
  const invalidShape = !MOVE_ENGAGEMENT.targets.includes(effect.target)
    || !MOVE_ENGAGEMENT.bands.includes(effect.bands)
    || Object.keys(effect).some(key => !MOVE_ENGAGEMENT.allowedKeys.includes(key));
  if (invalidShape)
  {
    fail();
  }
  const close = effect.bands < RULES.minPositive;
  if (effect.target === TARGETS.self)
  {
    return [makeFrag(KINDS.bonus, close ? PHRASES.moveAdvance : PHRASES.moveRetreatFoes)];
  }
  if (!close && effect.target === TARGETS.enemy)
  {
    return [makeFrag(KINDS.bonus, PHRASES.moveInflictRetreat)];
  }
  const target = effect.target === TARGETS.pendingAttacker
    ? PHRASES.moveAttackerTarget
    : PHRASES.moveEnemyTarget;
  return [makeFrag(KINDS.bonus, fillTemplate(PHRASES.moveBands, {
    verb: close ? PHRASES.moveCloseVerb : PHRASES.moveRetreatVerb,
    bands: ctx.num(Math.abs(effect.bands)),
    dir: close ? PHRASES.moveTowardDir : PHRASES.moveAwayDir,
    target,
  }))];
}

function phraseLoseHpEffect(effect, index, ctx)
{
  const loss = CardHpLossWording(effect, ctx.num(ctx.n, ctx.base));
  const isCost = !loss.hostile && index === RULES.firstEffectIndex && !effect.if;
  return [makeFrag(isCost ? KINDS.cost : KINDS.bonus, loss.text)];
}

function phraseModifyCardsEffect(effect, index, ctx)
{
  const changes = Object.entries(effect.changes || {});
  const invalid = effect.from !== FIELDS.handZone
    || effect.selection !== FIELDS.chooseSelection
    || effect.if
    || changes.length !== RULES.singleCount
    || !CARD_CHANGE_WORDS[changes[RULES.firstEffectIndex][0]];
  if (invalid)
  {
    fail();
  }
  const [field, to] = changes[RULES.firstEffectIndex];
  const count = ctx.value(effect, index);
  const whose = count === RULES.singleCount
    ? PHRASES.cardSingularPossessive
    : PHRASES.cardPluralPossessive;
  return [makeFrag(KINDS.bonus, fillTemplate(PHRASES.modifyCards, {
    count: ctx.num(count, ctx.base),
    whose,
    field: CARD_CHANGE_WORDS[field],
    to: esc(ctx.title(to)),
  }))];
}

function phraseGrantCardChargeEffect(effect, index, ctx)
{
  const bonusLabels = {
    ...CHARGE_BONUS_LABELS,
    buildup: `${effect.buildupStatus || ''}${PHRASES.space}${CHARGE_BONUS_LABELS.buildup}`,
  };
  const bonuses = Object.entries(bonusLabels)
    .filter(([key]) => effect[key] !== undefined)
    .map(([key, label]) =>
    {
      const rendered = ctx.num(ctx.value(effect, index, key), ctx.baseOf(effect, index, key));
      return key === FIELDS.manaDiscount
        ? fillTemplate(PHRASES.chargeManaDiscount, { amount: rendered })
        : `${PHRASES.plusSign}${rendered}${PHRASES.space}${esc(label)}`;
    });
  const match = [effect.cardType, effect.abilityKind, effect.cardTag]
    .filter(Boolean)
    .join(PHRASES.space);
  return [makeFrag(KINDS.bonus, fillTemplate(PHRASES.grantCardCharge, {
    match: esc(match || PHRASES.chargeFallbackMatch),
    bonuses: bonuses.join(PHRASES.listJoin),
  }))];
}

const SPECIAL_OP_HANDLERS = {
  [SPECIAL_OPS.damage]: phraseDamageEffect,
  [SPECIAL_OPS.poiseDamage]: phraseMeterDamageEffect,
  [SPECIAL_OPS.wardDamage]: phraseMeterDamageEffect,
  [SPECIAL_OPS.block]: phraseBlockEffect,
  [SPECIAL_OPS.applyStatus]: phraseApplyStatusEffect,
  [SPECIAL_OPS.moveEngagement]: phraseMoveEngagementEffect,
  [SPECIAL_OPS.loseHp]: phraseLoseHpEffect,
  [SPECIAL_OPS.modifyCards]: phraseModifyCardsEffect,
  [SPECIAL_OPS.grantCardCharge]: phraseGrantCardChargeEffect,
};

function joinList(parts)
{
  return parts
    .map((part, i) => (i < parts.length - 1 ? part.replace(/\.$/, '') : part))
    .join(PHRASES.listJoin);
}

function appendDamageAndCounterSegments(out, buckets, config)
{
  const { damage, breaks } = buckets;
  const { def, counter, concise, damageVerb, isUnconditional } = config;
  if (damage.length)
  {
    if (breaks.length)
    {
      out.push(createFromTemplate(TEMPLATES.segment, {
        kind: KINDS.damage,
        text: fillTemplate(PHRASES.segmentBreak, { items: breaks.join(PHRASES.listJoin) }),
      }));
      out.push(createFromTemplate(TEMPLATES.segment, {
        kind: KINDS.damage,
        text: fillTemplate(PHRASES.segmentDeal, { items: joinList(damage) }),
      }));
      return;
    }
    const prefix = concise && !counter ? '' : `${damageVerb}${PHRASES.space}`;
    out.push(createFromTemplate(TEMPLATES.segment, {
      kind: KINDS.damage,
      text: `${prefix}${joinList(damage)}`,
    }));
    return;
  }
  if (counter && isUnconditional && !def.evade)
  {
    const trimmedVerb = damageVerb.endsWith(PHRASES.counterReturnTrimSuffix)
      ? damageVerb.slice(0, -PHRASES.counterReturnTrimSuffix.length)
      : damageVerb;
    const text = def.defenseRulesVersion === RULES.counterDefenseRulesVersion
      ? PHRASES.prepareCounter
      : trimmedVerb;
    out.push(createFromTemplate(TEMPLATES.segment, { kind: KINDS.damage, text }));
  }
}

function appendBonusSegments(out, buckets)
{
  const { bonus, defenseRestore } = buckets;
  if (bonus.length)
  {
    const text = defenseRestore.length
      ? `${joinList(defenseRestore)}${PHRASES.sentenceJoin}${joinList(bonus)}`
      : joinList(bonus);
    out.push(createFromTemplate(TEMPLATES.segment, { kind: KINDS.bonus, text }));
  }
  else if (defenseRestore.length)
  {
    out.push(createFromTemplate(TEMPLATES.segment, {
      kind: KINDS.bonus,
      text: joinList(defenseRestore),
    }));
  }
}

function renderSegments(fragments, extraBonus, config)
{
  const of = cat => fragments.filter(f => f.cat === cat).map(f => f.text);
  const buckets = {
    damage: of(KINDS.damage),
    breaks: of(KINDS.break),
    bonus: [...of(KINDS.bonus), ...extraBonus],
    defenseRestore: of(KINDS.defenseRestore),
  };
  const out = [];
  for (const step of SEGMENT_PIPELINE)
  {
    if (step.type === 'damageAndCounter')
    {
      appendDamageAndCounterSegments(out, buckets, config);
      continue;
    }
    if (step.type === 'bonusAndDefenseRestore')
    {
      appendBonusSegments(out, buckets);
      continue;
    }
    const items = of(step.cat);
    if (!items.length)
    {
      continue;
    }
    const template = step.conciseTemplate && config.concise
      ? step.conciseTemplate
      : step.template;
    out.push(createFromTemplate(TEMPLATES.segment, {
      kind: step.kind,
      text: fillTemplate(template, { items: joinList(items) }),
    }));
  }
  return out;
}

function hasNestedThreshold(pred)
{
  return Boolean(pred) && typeof pred === TYPES.object && (
    (pred.p === PREDICATES.hasStatus && pred.atLeast !== undefined)
    || [pred.pred, ...(pred.preds || [])].some(hasNestedThreshold)
  );
}

function hasNestedBeforePlaySnapshot(pred)
{
  return Boolean(pred) && typeof pred === TYPES.object && (
    (pred.p !== PREDICATES.hasBlock && pred.snapshot === PREDICATES.beforePlay)
    || [pred.pred, ...(pred.preds || [])].some(hasNestedBeforePlaySnapshot)
  );
}

function buildConditionPrefix(predicate, title, condition, num)
{
  if (predicate.p === PREDICATES.hasStatus)
  {
    const extra = Object.keys(predicate).filter(
      key => !PREDICATES.allowedHasStatusKeys.includes(key),
    );
    if (extra.length || (predicate.atLeast !== undefined && typeof predicate.atLeast !== TYPES.number))
    {
      fail();
    }
    const name = esc(title(predicate.status));
    const at = predicate.atLeast;
    if (predicate.of === TARGETS.self)
    {
      const threshold = at !== undefined ? `${PHRASES.space}${num(at)}${PHRASES.plusSign}` : '';
      return `${name}${threshold}${PHRASES.colonSpace}`;
    }
    if (at !== undefined)
    {
      return fillTemplate(PHRASES.conditionIfTargetHas, {
        subject: predicate.of === TARGETS.allEnemies
          ? PHRASES.conditionAnyEnemy
          : PHRASES.conditionSingleTarget,
        at: num(at),
        name,
      });
    }
  }
  if (hasNestedThreshold(predicate))
  {
    fail();
  }
  const isNegatedSelfStatus = predicate.p === PREDICATES.not
    && predicate.pred?.p === PREDICATES.hasStatus
    && predicate.pred.of === TARGETS.self
    && Object.keys(predicate.pred).every(key => PREDICATES.allowedSelfStatusKeys.includes(key));
  if (isNegatedSelfStatus)
  {
    return fillTemplate(PHRASES.conditionNoStatus, {
      status: esc(title(predicate.pred.status)),
    });
  }
  const text = condition(predicate);
  if (!text)
  {
    fail();
  }
  return fillTemplate(PHRASES.conditionIf, {
    text: esc(text),
    before: hasNestedBeforePlaySnapshot(predicate) ? PHRASES.conditionBeforeCard : '',
  });
}

function appendCounterAndBonusClauses(unconditional, groups, ctx)
{
  const {
    def,
    preview,
    registries,
    rules,
    profile,
    counter,
    conciseCounter,
    poiseMerge,
    stanceEntry,
    representedEntry,
    representedRules,
    entryLabel,
    title,
    num,
    typed,
  } = ctx;
  const counterUncovered = counter && preview?.counterReturn?.uncovered === true;
  const entryCtx = createFromTemplate(TEMPLATES.entryContext, {
    registries,
    stanceRules: registries?.balance?.stanceRules,
    gameProfile: rules?.gameProfile ?? registries?.gameProfile,
    fixCoreRules: rules?.fixCoreRules,
  });
  const coreProfile = fixCoreEnabled(entryCtx);
  const coreSpellFace = counter
    && !counterUncovered
    && !preview?.counterReturn
    && Boolean(def.counterCoverage)
    && profile.camp === RULES.spellCamp
    && coreProfile
    && armsAsCoreCounter(
      { gameProfile: entryCtx.gameProfile },
      { ...def, combatProfile: profile },
    );
  if (coreSpellFace)
  {
    unconditional.push(makeFrag(
      KINDS.damage,
      esc(uiStrings.find(row => row.id === CORE_COUNTER_STRING_ID).short),
    ));
  }
  if (counter && !counterUncovered && !coreSpellFace)
  {
    const payload = def.counterPayload || {};
    let poiseReturn = RULES.minPositive;
    let poiseAuthored = RULES.minPositive;
    for (const { key, label, op } of COUNTER_PAYLOAD_ROWS)
    {
      if (conciseCounter && preview?.counterReturn && key !== FIELDS.hp)
      {
        continue;
      }
      if ((def.effects || []).some(effect => effect.op === op))
      {
        continue;
      }
      const core = preview?.counterReturn;
      const live = core
        ? (key === FIELDS.ward ? RULES.minPositive : core[key])
        : preview?.values?.find(row => row.op === op)?.value;
      const amount = live ?? payload[key];
      if (typeof amount !== TYPES.number || !(amount > RULES.minPositive))
      {
        continue;
      }
      if (poiseMerge && key !== FIELDS.hp)
      {
        poiseReturn += amount;
        poiseAuthored += payload[key] || RULES.minPositive;
        continue;
      }
      const type = key === FIELDS.hp ? combatCardDamageLabel(def, preview, registries) : '';
      const rowText = conciseCounter && key === FIELDS.hp
        ? num(amount, payload[key])
        : `${typed(num(amount, payload[key]), type)}${PHRASES.space}${label}`;
      unconditional.push(makeFrag(KINDS.damage, rowText));
    }
    if (poiseReturn > RULES.minPositive)
    {
      unconditional.push(makeFrag(
        KINDS.damage,
        `${num(poiseReturn, poiseAuthored)}${PHRASES.space}${PHRASES.poiseWord}`,
      ));
    }
    if (!conciseCounter && preview?.counterReturn?.advantaged && preview.counterReturn.block > RULES.minPositive)
    {
      unconditional.push(makeFrag(
        KINDS.bonus,
        fillTemplate(PHRASES.counterBlockBonus, { amount: num(preview.counterReturn.block) }),
        true,
      ));
    }
  }
  if (counter && preview?.counterStackGrant > RULES.minPositive)
  {
    unconditional.push(makeFrag(
      KINDS.gain,
      fillTemplate(PHRASES.counterStacks, {
        amount: num(preview.counterStackGrant),
        plural: preview.counterStackGrant === RULES.singleCount ? '' : PHRASES.pluralS,
      }),
    ));
  }
  if (counter && !counterUncovered && !preview?.counterReturn && def.counterPayload?.smashPoiseBonus)
  {
    unconditional.push(makeFrag(
      KINDS.damage,
      fillTemplate(PHRASES.counterSmashPoise, { amount: num(def.counterPayload.smashPoiseBonus) }),
      true,
    ));
  }
  const smashClause = coreSmashClause(def, registries, rules ?? preview?.faceRules ?? null);
  if (smashClause && !representedRules.includes(RULES.smashRule))
  {
    unconditional.push(makeFrag(KINDS.bonus, esc(smashClause), true));
  }
  for (const [attribute, amount] of Object.entries(def.runAttributeBonus || {}))
  {
    unconditional.push(makeFrag(
      KINDS.bonus,
      fillTemplate(PHRASES.runAttributeBonus, {
        amount: num(amount),
        attr: ATTRIBUTE_ABBREVIATION[attribute] || esc(title(attribute)),
      }),
      true,
    ));
  }
  if (def.pronePoiseBonus && !(counter && preview?.counterReturn))
  {
    unconditional.push(makeFrag(
      KINDS.bonus,
      fillTemplate(PHRASES.pronePoiseBonus, { amount: num(def.pronePoiseBonus) }),
      true,
    ));
  }
  appendEntryAndEvadeClauses(
    unconditional,
    groups,
    { def, preview, registries, entryCtx, coreProfile, stanceEntry, representedEntry, entryLabel, title, num },
  );
}

function appendEntryAndEvadeClauses(unconditional, groups, ctx)
{
  const { def, preview, registries, entryCtx, coreProfile, stanceEntry, representedEntry, entryLabel, title, num } = ctx;
  const entryPrecisionText = amount => (
    Number.isFinite(preview?.entryPrecision)
      ? `${PHRASES.plusSign}${num(preview.entryPrecision)}`
      : `${PHRASES.plusSign}${num(amount)}`
  );
  const versioned = isExpandedDefense(def);
  if (stanceEntry && !versioned && coreProfile)
  {
    const precision = stanceEntryBonuses(def, entryCtx).precision;
    if (precision > RULES.minPositive && !representedEntry.includes(STATUSES.precision))
    {
      unconditional.push(makeFrag(
        KINDS.bonus,
        `${esc(entryLabel)}${PHRASES.colonSpace}${entryPrecisionText(precision)}${PHRASES.space}${PHRASES.precisionWord}`,
        true,
      ));
    }
  }
  if (versioned)
  {
    const entry = stanceEntryBonuses(def, entryCtx);
    const statMixGrant = entry.precision > RULES.minPositive && coreProfile;
    const grants = Object.entries(entry)
      .filter(([id, amount]) => amount > RULES.minPositive && !representedEntry.includes(id))
      .map(([id, amount]) =>
      {
        const figure = id === STATUSES.precision && statMixGrant
          ? entryPrecisionText(amount)
          : `${PHRASES.plusSign}${num(amount * StatusFaceScale(id, registries))}`;
        const word = StatusFaceWord(id) ?? ENTRY_FALLBACK_WORDS[id];
        return `${figure}${PHRASES.space}${word}`;
      });
    if (stanceEntry && grants.length)
    {
      unconditional.push(makeFrag(
        KINDS.bonus,
        `${esc(entryLabel)}${PHRASES.colonSpace}${grants.join(PHRASES.listJoin)}`,
        true,
      ));
    }
    if (stanceOf(def)?.maneuver === RULES.defendManeuver)
    {
      const restore = num(stanceRulesFor(entryCtx).defenseRestore);
      unconditional.push(makeFrag(
        KINDS.defenseRestore,
        fillTemplate(PHRASES.defendRestore, { amount: restore }),
      ));
    }
    if (def.evade?.whileStatus)
    {
      const conditionKey = `${PREFIXES.evadeGroup}${def.evade.whileStatus}`;
      groups.set(conditionKey, createFromTemplate(TEMPLATES.group, {
        prefix: fillTemplate(PHRASES.evadeWhilePrefix, {
          status: esc(title(def.evade.whileStatus)),
        }),
        fragments: [makeFrag(KINDS.bonus, fillTemplate(PHRASES.evadePrepare, {
          advantage: def.evade.advantage ? PHRASES.evadeAdvantageSuffix : '',
        }))],
        sleeping: false,
      }));
    }
    return;
  }
  if (def.evade)
  {
    const whilePrefix = def.evade.whileStatus
      ? fillTemplate(PHRASES.evadeWhilePrefix, { status: esc(title(def.evade.whileStatus)) })
      : '';
    unconditional.push(makeFrag(
      KINDS.bonus,
      `${whilePrefix}${fillTemplate(PHRASES.evadePrepare, {
        advantage: def.evade.advantage ? PHRASES.evadeAdvantageSuffix : '',
      })}`,
    ));
  }
}

function assembleFinalLines(def, preview, registries, rules, options, state)
{
  const {
    unconditional,
    groups,
    chances,
    ramped,
    concise,
    conciseCounter,
    counter,
    damageVerb,
    title,
    num,
  } = state;
  if ((def.keywords || []).some(keyword => !KEYWORDS.includes(keyword)))
  {
    return null;
  }
  const keywords = KEYWORDS
    .filter(keyword => (def.keywords || []).includes(keyword))
    .map(keyword => keyword[0].toUpperCase() + keyword.slice(1));
  const wither = WitherFaceCount(def, rules, options.instanceId);
  const byKind = Object.fromEntries(LINE_ORDER.map(kind => [kind, []]));
  const faceText = new Map();
  const segmentConfig = { def, counter, concise, damageVerb, isUnconditional: true };
  const faceSegments = renderSegments(unconditional.filter(f => !f.tag), keywords, segmentConfig);
  for (const segment of renderSegments(unconditional, keywords, segmentConfig))
  {
    byKind[segment.kind].push(segment.text);
    if (TAG_RIDER_SEGMENT_KINDS.includes(segment.kind))
    {
      const face = faceSegments.find(row => row.kind === segment.kind)?.text ?? '';
      if (face !== segment.text)
      {
        faceText.set(segment.text, face);
      }
    }
  }
  if (ramped.line)
  {
    byKind[KINDS.detail].push(ramped.line);
  }
  const conditionalConfig = { def, counter, concise, damageVerb, isUnconditional: false };
  for (const group of groups.values())
  {
    const wakes = group.fragments.some(f => f.cat === KINDS.damage);
    const body = renderSegments(group.fragments, [], conditionalConfig)
      .map(segment => segment.text)
      .join(PHRASES.sentenceJoin);
    byKind[KINDS.condition].push(
      `${group.prefix}${body}${group.sleeping && !wakes ? PHRASES.sleepNoWakeSuffix : ''}`,
    );
  }
  const byChance = new Map();
  for (const { name, chance } of chances)
  {
    byChance.set(chance, [...new Set([...(byChance.get(chance) || []), name])]);
  }
  for (const [chance, names] of byChance)
  {
    byKind[KINDS.detail].push(fillTemplate(PHRASES.chanceDetail, {
      names: names.map(esc).join(PHRASES.listJoin),
      chance: esc(chance),
    }));
  }
  if (wither !== null)
  {
    byKind[KINDS.detail].push(fillTemplate(PHRASES.wither, { count: num(wither) }));
  }
  const growthLine = CostGrowthFaceText(def.costGrowth, rules || registries);
  if (growthLine)
  {
    byKind[KINDS.detail].push(esc(growthLine));
  }
  if (def.usableWhile?.length)
  {
    byKind[KINDS.detail].push(fillTemplate(PHRASES.usableWhile, {
      statuses: def.usableWhile.map(id => esc(title(id))).join(PHRASES.listJoin),
    }));
  }
  const playGate = PlayConditionPhrase(def.playIf);
  if (playGate)
  {
    byKind[KINDS.condition].unshift(esc(playGate));
  }
  const order = conciseCounter
    ? [CONCISE_COUNTER_LEAD_KIND, ...LINE_ORDER.filter(kind => kind !== CONCISE_COUNTER_LEAD_KIND)]
    : LINE_ORDER;
  const lines = [];
  for (const kind of order)
  {
    for (const html of byKind[kind])
    {
      if (!html)
      {
        continue;
      }
      lines.push(
        faceText.has(html)
          ? createFromTemplate(TEMPLATES.faceLine, { kind, html, faceHtml: faceText.get(html) })
          : createFromTemplate(TEMPLATES.line, { kind, html }),
      );
    }
  }
  return lines.length || options.representedEffects.length ? lines : null;
}

function buildLines(def, preview, registries, rules, options)
{
  def = withChargedEffects(def, preview);
  const ramped = rampFace(def);
  def = ramped.def;
  if (RULES.unphraseableCardGuards.some(guard => matchesCardGuard(def, guard)))
  {
    return null;
  }
  const {
    value,
    defenseValue,
    title,
    condition,
    profile,
    bindings,
    tokens,
    poiseMerge,
  } = cardSummaryContext(def, preview, registries, rules);
  const ratings = registries?.balance?.combatRatings ?? null;
  const dependentStatuses = collectDependentStatusesFromEffects(def.effects);
  const counter = profile.maneuver === RULES.counterManeuver;
  const counterMode = counter ? counterModeOf(def, profile) : null;
  if (counter && !counterMode && def.defenseRulesVersion !== RULES.counterDefenseRulesVersion)
  {
    return null;
  }
  const concise = registries?.gameProfile?.foundation?.mode === RULES.configuredFoundationMode;
  const conciseCounter = counter && concise;
  const damageVerb = conciseCounter
    ? PHRASES.counterConciseVerb
    : counter
      ? (def.defenseRulesVersion === RULES.counterDefenseRulesVersion
        ? PHRASES.counterReturnVerb
        : fillTemplate(PHRASES.counterPrepareTemplate, { mode: COUNTER_MODES[counterMode] }))
      : PHRASES.damageDefaultVerb;
  const baseOf = (effect, index, field) =>
  {
    const token = bindings.find(row => row.index === index && row.field === field)?.token;
    const fromToken = token === undefined ? undefined : tokens[token];
    if (typeof fromToken === TYPES.number)
    {
      return fromToken;
    }
    return typeof effect[field] === TYPES.number
      ? effect[field] * EffectFaceScale(effect, registries)
      : undefined;
  };
  const num = (amount, base = undefined) =>
  {
    const invalid = amount === RULES.unknownAmount
      || amount === undefined
      || amount === null
      || (typeof amount === TYPES.number && !Number.isFinite(amount));
    if (invalid || (typeof amount === TYPES.string && !/^\d+$/.test(amount)))
    {
      fail();
    }
    let cls = VAL_CLASS.base;
    if (preview && typeof amount === TYPES.number && typeof base === TYPES.number)
    {
      if (amount > base)
      {
        cls += VAL_CLASS.up;
      }
      else if (amount < base)
      {
        cls += VAL_CLASS.down;
      }
    }
    return formatValSpan(cls, esc(amount));
  };
  if (evadeGrantOnlyCard(def))
  {
    const evadeRule = RULES.evadeOnlyLine;
    return [
      createFromTemplate(TEMPLATES.line, {
        kind: evadeRule.kind,
        html: fillTemplate(evadeRule.template, {
          stacks: num(value(def.effects[evadeRule.effectIndex], evadeRule.effectIndex, evadeRule.field)),
        }),
      }),
      ...CardRuleRiderLines(def, rules, options.instanceId),
    ];
  }
  const typeWord = id =>
  {
    const service = registries && tagService(registries);
    const list = [`${PREFIXES.damageTag}${id}`];
    return (service ? service.resolve(list) : resolveTags(list)).map(tag => tag.label).join('');
  };
  const typed = (amountHtml, label) => (
    label ? `${amountHtml}${PHRASES.space}${esc(label)}` : amountHtml
  );
  const durationOf = effect =>
  {
    if (effect.duration === undefined)
    {
      return '';
    }
    if (typeof effect.duration !== TYPES.number)
    {
      fail();
    }
    return fillTemplate(PHRASES.durationTurns, { turns: num(effect.duration, effect.duration) });
  };
  const hitsSuffix = (hits, baseHits) => (
    hits !== RULES.singleHit
      ? fillTemplate(PHRASES.hitsMultiplier, { hits: num(hits, baseHits) })
      : ''
  );
  const chances = [];
  const hasExplicitPoiseDamage = (def.effects || []).some(e => e.op === SPECIAL_OPS.poiseDamage);
  const previewWeaponPoiseTotal = (preview?.values || []).reduce(
    (sum, row) => sum + (row.op === SPECIAL_OPS.damage && row.weaponPoiseTotal > RULES.minPositive ? row.weaponPoiseTotal : RULES.minPositive),
    RULES.minPositive,
  );
  const previewWeaponPoiseBaseTotal = (preview?.values || []).reduce(
    (sum, row) => sum + (
      row.op === SPECIAL_OPS.damage && row.weaponPoiseBase > RULES.minPositive
        ? row.weaponPoiseBase * Math.max(RULES.singleHit, Math.floor(row.hits || RULES.singleHit))
        : RULES.minPositive
    ),
    RULES.minPositive,
  );
  const effectState = { weaponPoiseFolded: false };
  const phraseEffect = (effect, index) =>
  {
    if (PoiseFaceClauseHidden(effect, poiseMerge?.get(index), registries))
    {
      return [];
    }
    const effectCtx = {
      def,
      preview,
      registries,
      profile,
      ratings,
      counter,
      concise,
      conciseCounter,
      poiseMerge,
      dependentStatuses,
      representedRules: options.representedRules,
      hasExplicitPoiseDamage,
      previewWeaponPoiseTotal,
      previewWeaponPoiseBaseTotal,
      state: effectState,
      chances,
      value,
      defenseValue,
      baseOf,
      title,
      num,
      typeWord,
      typed,
      durationOf,
      hitsSuffix,
      n: value(effect, index),
      base: baseOf(effect, index, FIELDS.amount),
      area: AREA_SUFFIX_BY_TARGET[effect.target] || '',
    };
    const declarativeRule = OP_RULES[effect.op];
    if (declarativeRule)
    {
      return renderOpRule(declarativeRule, effect, index, effectCtx);
    }
    const handler = SPECIAL_OP_HANDLERS[effect.op];
    if (handler)
    {
      return handler(effect, index, effectCtx);
    }
    return fail();
  };
  const unconditional = [];
  const groups = new Map();
  for (const [index, effect] of (def.effects || []).entries())
  {
    if (options.representedEffects.includes(index))
    {
      continue;
    }
    if (effect.mode && def.choiceModes?.length)
    {
      if (index === def.effects.findIndex(row => row.mode))
      {
        unconditional.push(makeFrag(
          KINDS.bonus,
          def.choiceModes.map(mode => esc(mode.name)).join(PHRASES.choiceModesJoin),
        ));
      }
      continue;
    }
    const fragments = phraseEffect(effect, index);
    if (effect.oncePerTurn && fragments.length)
    {
      fragments[fragments.length - 1].text += PHRASES.oncePerTurnFamilySuffix;
    }
    if (effect.if && !fragments.length)
    {
      continue;
    }
    if (effect.if)
    {
      const condJson = JSON.stringify(effect.if);
      const key = `${effect.recurring ? cardFaceTextConfig.recurringKeyPrefix : ''}${condJson}`;
      const prefix = effect.recurring
        ? `${cardFaceTextConfig.recurringConditionalPrefix}${buildConditionPrefix(effect.if, title, condition, num)}`
        : buildConditionPrefix(effect.if, title, condition, num);
      if (!groups.has(key))
      {
        groups.set(key, createFromTemplate(TEMPLATES.group, {
          prefix,
          sleeping: condJson.includes(PREDICATES.sleepNeedle),
        }));
      }
      groups.get(key).fragments.push(...fragments);
    }
    else if (effect.recurring)
    {
      const key = cardFaceTextConfig.recurringGroupKey;
      if (!groups.has(key))
      {
        groups.set(key, createFromTemplate(TEMPLATES.group, {
          prefix: cardFaceTextConfig.recurringPrefix,
          sleeping: false,
        }));
      }
      groups.get(key).fragments.push(...fragments);
    }
    else
    {
      unconditional.push(...fragments);
    }
  }
  appendCounterAndBonusClauses(unconditional, groups, {
    def,
    preview,
    registries,
    rules,
    profile,
    counter,
    conciseCounter,
    poiseMerge,
    stanceEntry: options.stanceEntry,
    representedEntry: options.representedEntry,
    representedRules: options.representedRules,
    entryLabel: options.entryLabel,
    title,
    num,
    typed,
  });
  return assembleFinalLines(def, preview, registries, rules, options, {
    unconditional,
    groups,
    chances,
    ramped,
    concise,
    conciseCounter,
    counter,
    damageVerb,
    title,
    num,
  });
}
