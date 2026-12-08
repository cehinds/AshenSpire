import { uiStrings } from '../content/generated/uiStrings.js';
import { cardFaceTextConfig } from '../content/generated/cardFaceTextConfig.js';
import { effectiveD20Percent } from './d20Chance.js';

// A chance note shows only a partial 5% step: a sure (100) or sure-failure (0) rolled chance prints nothing.
export const partialChance = chance => effectiveD20Percent(chance) > 0 && effectiveD20Percent(chance) < 100;
import { coreSmashClause } from './smashClause.js';
import { stanceEntryBonuses, stanceRulesFor, stanceOf } from './stanceRules.js';
import { fixCoreEnabled, evadeGrantOnlyCard } from './fixCoreMechanics.js';
import { armsAsCoreCounter } from './profileStance.js';
import { EffectiveCostGrowth } from './combatMechanics.js';
// src/model/cardFaceText.js — the text a playing card's face says, as lines.
//
// ONE MODEL FOR EVERY CARD FACE. It reads the same context combatCardSummary
// reads (cardSummaryContext in playingCard.js), so a number on the face comes
// from the same preview the engine executes (SPEC §3.13) and never from a
// second formula. The output is data: `{ kind, html }` lines in display
// priority (damage, status, condition, gain, bonus, detail). The view decides
// where the lines go. `html` is escaped, and every number is
// `<span class="val">n</span>`, gaining ` up` or ` down` when the live preview
// has moved it from its static base. Without a preview no number is marked.
//
// Returns null for a card with an effect it cannot phrase (the same cases as
// combatCardSummary). The caller then keeps the authored text.

import {
  cardSummaryContext,
  combatCardDamageLabel,
  splitOf,
  AllEnemySpread,
  CardHpLossWording,
  PlayConditionPhrase,
  PoiseFaceClauseHidden,
} from './playingCard.js';
import { isSpellCard } from './combatCardProfile.js';
import { EffectFaceScale, StatusFaceScale, StatusFaceWord } from './features/statusFace.js';
import { spellDefenseSplit } from './spellDefense.js';
import { tagService } from './tagService.js';
import { resolve as resolveTags } from '../content/tags.js';
import { combatExpansionMatchups } from '../content/combatMatchups.js';
import { WitherRemaining } from './wither.js';

const UNPHRASEABLE = Symbol('unphraseable');
const fail = () => { throw UNPHRASEABLE; };

// Conditional riders follow the statuses they extend, ahead of gains (owner: damage and status first).
// An up-front HP payment leads: effects run in order and a lethal payment stops the rest.
// Fragments flagged `tag` are the rules a card's tags add (Smash, Prone, Entry). Information keeps them in the line's `html`;
// the line's `faceHtml` is the same line without them, and the face reads that (owner, 2026-10-31).
const LINE_ORDER = ['cost', 'damage', 'status', 'condition', 'consume', 'gain', 'bonus', 'detail'];
// Play restrictions first. A keyword outside this list keeps the authored text.
const KEYWORDS = ['unplayable', 'exhaust', 'retain', 'ethereal', 'innate'];
const ENEMY_TARGETS = ['enemy', 'allEnemies', 'randomEnemy', 'otherEnemy'];
const STATUS_NEVER_PHRASED = ['invulnerability', 'decoy', 'grounded', 'sleep'];
// Statuses whose name is not their effect: the face adds the status's own tooltip line.
const MECHANIC_STATUSES = ['concealed', 'bulwarkEcho', 'stoneskin', 'entombed'];
// These cards promise an automatic damage-type rider in their authored rules.
// The rider is applied by combatMatchups rather than appearing in `effects`, so
// a generated face cannot describe the whole card without silently dropping it.
const AUTHORED_DAMAGE_RIDER_CARDS = ['aspDart', 'mindSpike', 'stoneSling', 'rockfall'];
// The word a face uses for each field a modifyCards effect may change (a maneuver reads as the card's stance).
const CARD_CHANGE_WORDS = Object.freeze({ maneuver: 'stance', range: 'range' });


const canonical = value => JSON.stringify(value, (key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
function counterModeOf(def, profile) {
  const defaults = combatExpansionMatchups.counter.defaultCoverage;
  if (!def.counterCoverage) return profile.counterMode || (profile.camp === 'spell' ? 'spell' : 'melee');
  return Object.keys(defaults).find(mode => canonical(defaults[mode]) === canonical(def.counterCoverage)) || null;
}

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** `def` with the effect list a live preview priced: an active charge expands it (an added buildup row), and the preview's values follow that list. */
const ATTRIBUTE_ABBREVIATION = Object.freeze({ strength: 'STR', dexterity: 'DEX', constitution: 'CON', wisdom: 'WIS', intelligence: 'INT' });

const COST_GROWTH_POOLS = Object.freeze([
  ['stamina', 'SP'],
  ['mana', 'MP'],
]);
const UNCAPPED_DISPLAY_THRESHOLD = 100;

/** Wither count shown on face: remaining plays in live combat, else authored N. */
export function WitherFaceCount(cardDef, rules = null, instanceId = null)
{
  const hasValidWither = Number.isSafeInteger(cardDef?.wither) && cardDef.wither >= 1;
  const hasExhaustKeyword = Boolean(cardDef?.keywords?.includes('exhaust'));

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

  const activePools = COST_GROWTH_POOLS.filter(([key]) => Number(growth[key]) > 0);
  if (!activePools.length)
  {
    return null;
  }

  const perUse = growth.perUse > 1
    ? growth.perUse
    : 1;
  const isSharedScope = growth.scope === 'card' || growth.perCard === true;
  const timingPhrase = isSharedScope
    ? (perUse > 1
        ? `every ${perUse} times you play this card`
        : 'each time you play this card')
    : (perUse > 1
        ? `every ${perUse} plays`
        : 'each play');

  const maxSteps = growth.uncapped
    ? Infinity
    : growth.max;
  const isMultiPool = activePools.length > 1;
  const formatCap = ([key, unit]) =>
  {
    const unitSuffix = isMultiPool
      ? ` ${unit}`
      : '';

    return `+${growth[key] * maxSteps}${unitSuffix}`;
  };

  const hasDisplayCap = maxSteps < UNCAPPED_DISPLAY_THRESHOLD;
  const capText = hasDisplayCap
    ? ` (max ${activePools.map(formatCap).join(', ')})`
    : '';
  const stepText = activePools
    .map(([key, unit]) => `+${growth[key]} ${unit}`)
    .join(', ');

  return `${stepText} ${timingPhrase} this fight${capText}`;
}

/** Rule rider lines appended to any face: Wither and rising cost. */
export function CardRuleRiderLines(cardDef, rules = null, instanceId = null)
{
  const lines = [];
  const witherCount = WitherFaceCount(cardDef, rules, instanceId);

  if (witherCount !== null)
  {
    lines.push({
      kind: 'detail',
      html: `Wither <span class="val">${witherCount}</span>`,
    });
  }

  const growthText = CostGrowthFaceText(cardDef?.costGrowth, rules);

  if (growthText)
  {
    lines.push({
      kind: 'detail',
      html: esc(growthText),
    });
  }

  return lines;
}

export function withChargedEffects(def, preview = null) {
  return Array.isArray(preview?.chargedEffects) && preview.chargedEffects !== def.effects ? { ...def, effects: preview.chargedEffects } : def;
}

/** The card-face lines for `def`, or null when a part of it cannot be phrased. */
export function cardFaceLines(def, preview = null, registries = null, rules = null,
  { stanceEntry = true, representedEffects = [], representedEntry = [], representedRules = [], entryLabel = 'Entry', instanceId = null } = {}) {
  try {
    return buildLines(def, preview, registries, rules, { stanceEntry, representedEffects, representedEntry, representedRules, entryLabel, instanceId });
  } catch (error) {
    if (error === UNPHRASEABLE) return null;
    throw error;
  }
}

// Ramp (SPEC §4.3): the face shows the number the card deals now and says what grows it, so the per-play formula
// the engine evaluates is read back as its plain amount here.
const isRampedAmount = amount => amount?.f === 'add' && amount.args?.[1]?.f === 'metric' && amount.args[1].metric === 'sameCardPlays';
function rampFace(def) {
  if (!def.ramp || !def.effects?.some(effect => isRampedAmount(effect.amount))) return { def, line: null };
  const { scope, stat, per } = def.ramp;
  const plain = { ...def, effects: def.effects.map(effect => isRampedAmount(effect.amount) ? { ...effect, amount: effect.amount.args[0] } : effect) };
  return { def: plain, line: `+<span class="val">${per}</span> ${stat === 'block' ? 'Block' : 'damage'} per play this ${scope === 'run' ? 'run' : 'combat'}` };
}

function buildLines(def, preview, registries, rules = null, { stanceEntry, representedEffects, representedEntry, representedRules, entryLabel, instanceId = null }) {
  // A live preview prices the effects an active charge expands (an added buildup row); its values follow that list.
  def = withChargedEffects(def, preview);
  const ramped = rampFace(def);
  def = ramped.def;
  if (def.comboHook) return null;
  // A Power's status is its mechanic's carrier ("Gain Goreblood 1" says nothing); its authored text explains it.
  if (def.type === 'power') return null;
  if (AUTHORED_DAMAGE_RIDER_CARDS.includes(def.id)) return null;
  // A curse's hand trigger and an Ashen Blight price live only in the authored text.
  if (def.onTurnEndInHand?.length || def.ashenBlightCost) return null;
  // A card's own triggers read only in its text, which Studio writes in Auto mode.
  if (def.triggers?.length) return null;
  const { value, defenseValue, title, condition, profile: p, bindings, tokens, poiseMerge } = cardSummaryContext(def, preview, registries, rules);
  const ratings = registries?.balance?.combatRatings ?? null;
  // A self status consumed after a payoff must read after the condition that uses it.
  // Walk nested predicates too, so the face never implies the prerequisite is removed first.
  const dependentStatuses = new Set();
  const collectDependentStatuses = predicate => {
    if (!predicate || typeof predicate !== 'object') return;
    if (predicate.p === 'hasStatus' && predicate.of === 'self') dependentStatuses.add(predicate.status);
    collectDependentStatuses(predicate.pred);
    for (const child of predicate.preds || []) collectDependentStatuses(child);
  };
  for (const effect of def.effects || []) collectDependentStatuses(effect.if);
  const counter = p.maneuver === 'counter';
  // A counter is prepared, not dealt: name its mode ("Prepare Melee Counter: return …").
  // Coverage is named by the mode whose default it equals; any other coverage keeps the authored text.
  const counterMode = counter ? counterModeOf(def, p) : null;
  if (counter && !counterMode && def.defenseRulesVersion !== 2) return null;
  const concise = registries?.gameProfile?.foundation?.mode === 'configured';
  const conciseCounter = counter && concise;
  const damageVerb = conciseCounter ? 'Counter' : counter ? def.defenseRulesVersion === 2 ? 'Return' : `Prepare ${{ melee: 'Melee', ranged: 'Ranged', spell: 'Spell' }[counterMode]} Counter: return` : 'Inflict';

  // The static number an effect's field authored: its token's base, else the literal.
  const baseOf = (effect, index, field) => {
    const token = bindings.find(row => row.index === index && row.field === field)?.token;
    const fromToken = token === undefined ? undefined : tokens[token];
    if (typeof fromToken === 'number') return fromToken;
    return typeof effect[field] === 'number' ? effect[field] * EffectFaceScale(effect, registries) : undefined;
  };

  // A number as a span; up or down only when a live preview has moved it off its base.
  const num = (amount, base = undefined) => {
    if (amount === '?' || amount === undefined || amount === null || (typeof amount === 'number' && !Number.isFinite(amount))) fail();
    // A formula described in words ("Bleed stacks on the target") is not a number: keep the authored text.
    if (typeof amount === 'string' && !/^\d+$/.test(amount)) fail();
    let cls = 'val';
    if (preview && typeof amount === 'number' && typeof base === 'number') {
      if (amount > base) cls += ' up';
      else if (amount < base) cls += ' down';
    }
    return `<span class="${cls}">${esc(amount)}</span>`;
  };
  // Saved profiles may still carry the old verbose template. Phrase this
  // complete grant from the shared configured/live value on every face.
  if (evadeGrantOnlyCard(def)) return [{ kind: 'gain', html: `Gain ${num(value(def.effects[0], 0, 'stacks'))} Evade.` }, ...CardRuleRiderLines(def, rules, instanceId)];

  const typeWord = id => {
    const service = registries && tagService(registries);
    const list = [`damage:${id}`];
    return (service ? service.resolve(list) : resolveTags(list)).map(tag => tag.label).join('');
  };
  const typed = (amountHtml, label) => (label ? `${amountHtml} ${esc(label)}` : amountHtml);
  const areaOf = target => target === 'allEnemies' ? ' to all enemies' : target === 'randomEnemy' ? ' to a random enemy' : target === 'otherEnemy' ? ' to another enemy' : '';
  const durationOf = effect => {
    if (effect.duration === undefined) return '';
    if (typeof effect.duration !== 'number') fail();
    return ` (${num(effect.duration, effect.duration)} turns)`;
  };

  const chances = [];
  const hasExplicitPoiseDamage = (def.effects || []).some(e => e.op === 'poiseDamage');
  const previewWeaponPoiseTotal = (preview?.values || []).reduce((sum, row) => sum + (row.op === 'damage' && row.weaponPoiseTotal > 0 ? row.weaponPoiseTotal : 0), 0);
  const previewWeaponPoiseBaseTotal = (preview?.values || []).reduce((sum, row) => sum + (row.op === 'damage' && row.weaponPoiseBase > 0 ? row.weaponPoiseBase * Math.max(1, Math.floor(row.hits || 1)) : 0), 0);
  let weaponPoiseFolded = false;
  // Each effect becomes fragments: `{ cat, text }`, cat in damage | status | remove | gain | bonus.
  const phraseEffect = (effect, index) => {
    const n = value(effect, index), base = baseOf(effect, index, 'amount');
    const area = areaOf(effect.target);
    const frag = (cat, text) => [{ cat, text }];
    const poiseHidden = PoiseFaceClauseHidden(
      effect,
      poiseMerge?.get(index),
      registries,
    );
    if (poiseHidden)
    {
      return [];
    }
    switch (effect.op) {
      case 'damage': {
        const live = preview?.values?.[index], hits = live?.hits ?? effect.hits ?? 1;
        if (typeof hits !== 'number') fail();
        // Core 2: one row carries the computed return; every other damage row of the Counter is zeroed and not listed.
        if (counter && preview?.counterReturn && live && hits === 0 && live.totalDamage === 0) return [];
        // Core: the face's sequence is the before-Block one (faceHitDamages); the targeted preview keeps hitDamages.
        const sequence = live?.faceHitDamages && hits > 0 ? live.faceHitDamages : live?.hitDamages;
        const sequenceTotal = sequence === live?.hitDamages ? live?.totalDamage : sequence?.reduce((sum, amount) => sum + amount, 0);
        const unequal = sequence?.length > 1 && sequence.some(amount => amount !== sequence[0]);
        const spread = AllEnemySpread(live);
        // The face names the hit's leading type only ("Lightning", not "Lightning · Piercing"); inspection keeps the full label.
        const type = combatCardDamageLabel(def, preview, registries, index).split(' · ')[0];
        const word = `${type ? `${esc(type)} ` : ''}damage`;
        // A hit part magic and part physical names both parts, the physical first; equal repeated hits split each hit.
        const split = !unequal && !spread ? splitOf(def, p, n, ratings, live) : null;
        let text;
        if (spread) {
          // A card that hits every enemy: each hit's HP loss is one number when every living enemy loses the same, else min-max.
          const shown = spread.map(range => range[0] === range[1] ? num(range[0], base) : `${num(range[0], base)}-${num(range[1], base)}`);
          const same = shown.every(part => part === shown[0]);
          text = same ? `${shown[0]} ${word}${spread.length !== 1 ? ` ×${num(spread.length, typeof effect.hits === 'number' ? effect.hits : undefined)}` : ''}` : `${shown.join(' + ')} ${word}`;
        } else if (split) {
          // Each part compares with the same split of the static base, so a boosted hit colours both parts.
          const baseSplit = typeof base === 'number' ? splitOf(def, p, base, ratings) : null;
          text = `${typed(num(split.physical, baseSplit?.physical), typeWord(split.types.physical))}, ${typed(num(split.magic, baseSplit?.magic), typeWord(split.types.magic))} damage`
            + (hits !== 1 ? ` ×${num(hits, typeof effect.hits === 'number' ? effect.hits : undefined)}` : '');
        } else if (unequal) {
          text = `${sequence.map(amount => num(amount, base)).join(' + ')} ${word} (${num(sequenceTotal, typeof base === 'number' ? base * sequence.length : undefined)} total across ${sequence.length} hits)`;
        } else {
          text = `${num(n, base)} ${word}${hits !== 1 ? ` ×${num(hits, typeof effect.hits === 'number' ? effect.hits : undefined)}` : ''}`;
        }
        const damageFrags = frag('damage', conciseCounter && hits === 1 ? num(n, base) + area : text + area);
        if (!counter && !hasExplicitPoiseDamage && live?.weaponPoise > 0) {
          const wp = live.weaponPoise;
          const wpBase = live.weaponPoiseBase ?? wp;
          const poiseText = `${num(wp, wpBase)} Poise${concise ? '' : ' damage'}${hits !== 1 ? ` ×${num(hits, typeof effect.hits === 'number' ? effect.hits : undefined)}` : ''}`;
          damageFrags.push({ cat: 'damage', text: poiseText + area });
        }
        // Flat break reads ahead of damage: "Break 8 Block. Deal 8 damage."
        const breaks = [
          ['breakBlock', 'Block'],
          ['breakPoise', 'Poise'],
        ]
          .filter(([key]) => effect[key] > 0)
          .map(([key, label]) => ({
            cat: 'break',
            text: `${num(effect[key], effect[key])} ${label}`,
          }));
        return [...breaks, ...damageFrags];
      }
      case 'poiseDamage': case 'wardDamage': {
        // Core 2: the computed return stands for every authored Poise row; a row the return zeroes is not listed.
        if (counter && preview?.counterReturn && !(n > 0)) return [];
        const extraWp = effect.op === 'poiseDamage' && !counter && !weaponPoiseFolded && previewWeaponPoiseTotal > 0 ? previewWeaponPoiseTotal : 0;
        const extraWpBase = extraWp > 0 ? previewWeaponPoiseBaseTotal : 0;
        if (extraWp > 0) weaponPoiseFolded = true;
        // Ward off (Core 2): Ward damage drains Poise, so the face reads one combined Poise figure.
        const merged = poiseMerge?.get(index);
        if (merged) {
          if (!merged.leader) return [];
          const live = merged.indices.map(i => value(def.effects[i], i)), authored = merged.indices.map(i => baseOf(def.effects[i], i, 'amount'));
          const sum = list => list.reduce((total, amount) => total + amount, 0);
          return frag('damage', `${num(sum(live) + extraWp, authored.every(amount => typeof amount === 'number') ? sum(authored) + extraWpBase : undefined)} Poise${concise ? '' : ' damage'}${area}`);
        }
        const shownPoise = typeof n === 'number' ? n + extraWp : n;
        const basePoise = typeof base === 'number' ? base + extraWpBase : base;
        return frag('damage', `${num(shownPoise, basePoise)} ${effect.op === 'poiseDamage' ? 'Poise' : 'Ward'}${concise ? '' : ' damage'}${area}`);
      }
      case 'block': {
        const defense = def.defenseRulesVersion === 2 || def.minCombatExpansionVersion === 2
          ? (defenseValue(effect, index) || spellDefenseSplit({ ...def, combatProfile: p }, n)) : null;
        if (defense) {
          const baseSplit = typeof base === 'number' ? spellDefenseSplit({ ...def, combatProfile: p }, base) : null;
          return frag(effect.target === 'ally' ? 'bonus' : 'gain',
            `${effect.target === 'ally' ? 'Ally gains ' : ''}${num(defense.block, baseSplit?.block)} Block, ${num(defense.ward, baseSplit?.ward)} Ward`);
        }
        if (effect.target === 'ally') return frag('bonus', `Ally gains ${num(n, base)} Block`);
        const split = splitOf(def, p, n, ratings);
        if (split) {
          // Each part compares with the same split of the static base, as a split hit does.
          const baseSplit = typeof base === 'number' ? splitOf(def, p, base, ratings) : null;
          return frag('gain', `${num(split.physical, baseSplit?.physical)} Block, ${num(split.magic, baseSplit?.magic)} Ward`);
        }
        return frag('gain', `${num(n, base)} Block`);
      }
      // Barrier is a stacked status (SPEC 4.1a): the figure is its stacks.
      // Owner, 2026-11-15: the word Barrier is gone from player text; N stacks read "Gain N x poisePerStack Poise" (it can exceed the maximum).
      case 'gainBarrier': return frag(effect.target === 'ally' ? 'bonus' : 'gain', `${effect.target === 'ally' ? 'Ally gains ' : ''}${num(n, base)} Poise`);
      case 'gainWard': return frag('restore', `${num(n, base)} Ward${effect.oncePerCombat ? ' once per combat' : ''}`);
      case 'gainPoise': return frag('gain', `${num(n, base)} Poise guard`);
      // Owner, 2026-11-15: Gain may exceed the maximum, Restore stops at it. restoreMana, restoreStamina and gainWard are capped; gainEnergy and gainPoise are not.
      case 'restoreMana': return frag('restore', `${num(n, base)} Mana`);
      case 'applyReflect': return frag('gain', `${num(n, base)} Reflect`);
      // The quote's total (base grant, Mail, every stack step) is one line below, so an authored row does not repeat part of it.
      case 'gainCounterStacks': if (counter && preview?.counterStackGrant > 0) return []; return frag('gain', `${num(n, base)} Counter`);
      case 'restoreStamina': return frag('restore', `${num(n, base)} Stamina`);
      case 'gainEnergy': return frag('gain', `${num(n, base)} Stamina`);
      case 'heal': return frag('bonus', `Heal ${effect.target === 'ally' ? 'an ally for ' : ''}${num(n, base)} HP`);
      case 'buildup': {
        // The face names the status and amount; a partial chance is kept for the detail line.
        if (effect.chance !== undefined && partialChance(effect.chance)) chances.push({ name: title(effect.status), chance: effectiveD20Percent(effect.chance) });
        return frag('status', `${esc(title(effect.status))} ${num(n, base)}${area}`);
      }
      case 'changeAttribute': return frag(effect.thisTurn === true ? 'bonus' : 'gain', `${n >= 0 ? '+' : ''}${num(n, base)} ${ATTRIBUTE_ABBREVIATION[effect.attribute] || esc(title(effect.attribute))} ${effect.thisTurn === true ? 'this turn' : 'for the fight'}`);
      case 'applyStatus': {
        // Unmodelled per-application tags (for example Persistent) may carry
        // authored rules. Preserve that prose rather than silently dropping it.
        if (effect.tags?.length) fail();
        if (STATUS_NEVER_PHRASED.includes(effect.status)
          && !(counter && def.defenseRulesVersion === 2 && effect.status === 'grounded')) fail();
        if (effect.chance !== undefined) {
          if (typeof effect.chance !== 'number') fail();
          if (partialChance(effect.chance)) chances.push({ name: title(effect.status), chance: effectiveD20Percent(effect.chance) });
        }
        const stacks = value(effect, index, 'stacks'), stacksBase = baseOf(effect, index, 'stacks');
        const faceWord = StatusFaceWord(effect.status);
        const name = faceWord
          ? `${num(stacks, stacksBase)} ${faceWord}`
          : `${esc(title(effect.status))} ${num(stacks, stacksBase)}`, duration = durationOf(effect);
        const out = [];
        // Precision is a flat bonus (owner, 2026-10-31): a self grant prints "+N Precision", matching the Entry line.
        if (effect.target === 'self' && effect.status === 'precision') out.push({ cat: 'bonus', text: `+${num(stacks, stacksBase)} Precision${duration}` });
        // Evade reads "Evade N." as Block reads "N Block": the face says the stacks, not only the side tag (owner review, 2026-11-15).
        else if (effect.target === 'self' && effect.status === 'evade' && !duration && effect.thisTurn !== true) out.push({ cat: 'bonus', text: name });
        else if (effect.target === 'self' && effect.thisTurn === true) out.push({ cat: 'gain', text: `${name} this turn` });
        else if (effect.target === 'self') out.push({ cat: 'gain', text: `${name}${duration}` });
        else if (ENEMY_TARGETS.includes(effect.target)) out.push({ cat: 'status', text: `${name}${duration}${area}` });
        else if (effect.target === 'ally') out.push({ cat: 'bonus', text: `Apply ${name} to an ally${duration}` });
        else out.push({ cat: 'bonus', text: `Apply ${name}${duration}${area}` });
        if (MECHANIC_STATUSES.includes(effect.status) && !representedRules.includes(`status:${effect.status}`)) {
          const explanation = registries?.statuses?.has(effect.status) && registries.statuses.get(effect.status).tooltip;
          if (!explanation) fail();
          out.push({ cat: 'bonus', text: esc(explanation.replace(/\.$/, '')) });
        }
        return out;
      }
      case 'removeStatus': {
        const amount = effect.amount === undefined ? 'all' : num(n, base);
        const suffix = effect.target === 'enemy' ? ' from target' : effect.target === 'ally' ? ' from an ally' : area;
        const cat = effect.target === 'self' && dependentStatuses.has(effect.status) ? 'consume' : 'remove';
        return frag(cat, `${amount} ${esc(title(effect.status))}${suffix}`);
      }
      case 'swapRows': return frag('bonus', 'Swap rows with nearest foe');
      case 'pullEnemy': return frag('bonus', 'Pull Retreat');
      case 'moveEngagement': {
        if (!['enemy', 'pendingAttacker', 'self'].includes(effect.target) || ![-1, 1].includes(effect.bands)
          || Object.keys(effect).some(key => !['op', 'target', 'bands', 'if'].includes(key))) fail();
        if (effect.target === 'self') return frag('bonus', effect.bands < 0 ? 'Advance' : 'Retreat foes');
        const close = effect.bands < 0, target = effect.target === 'pendingAttacker' ? 'attacker' : 'target';
        // Owner, 2026-11-18: a push on a foe inflicts Retreat (the stack bandRows.addRetreat gives); the face says so.
        if (!close && effect.target === 'enemy') return frag('bonus', 'Inflict Retreat');
        return frag('bonus', `${close ? 'Close' : 'Retreat'} ${num(Math.abs(effect.bands))} band ${close ? 'toward' : 'away from'} ${target}`);
      }
      case 'draw': return frag('bonus', `Draw ${num(n, base)}`);
      case 'discard': return frag('bonus', `${effect.choose ? 'Choose and discard' : 'Discard'} ${num(n, base)}${effect.random ? ' random' : ''}`);
      case 'loseHp': {
        const loss = CardHpLossWording(effect, num(n, base));
        return frag(!loss.hostile && index === 0 && !effect.if ? 'cost' : 'bonus', loss.text);
      }
      case 'retain': return frag('bonus', `Retain ${num(n, base)}`);
      case 'grantRollMode': return frag('bonus', `Next ${esc(effect.roll)}: ${effect.advantage ? 'Advantage' : 'Disadvantage'}`);
      case 'enterStance': return frag('bonus', effect.choose ? 'Choose a stance'
        : `Enter ${esc(registries?.stances?.has(effect.stance) ? registries.stances.get(effect.stance).name : effect.stance)}`);
      // A generated card's own cost and keywords are only in the authored text.
      // An upgrade's own copy (card upgrade menu, W25) reads plainly; any other generated card keeps its authored text.
      case 'addCard': if (effect.card === def.id && effect.pile === 'discard') return frag('bonus', 'Add a copy to your discard pile'); return fail();
      case 'exhaust': return effect.self
        ? frag('bonus', cardFaceTextConfig.exhaustSelfText)
        : frag('bonus', `Exhaust ${num(n, base)}${effect.random ? ' at random' : ''}`);
      case 'shuffleDiscardIntoDraw': return frag('bonus', 'Shuffle your discard pile into your draw pile');
      // A chosen hand card that takes another stance or range for the fight: "Change 1 card's stance to Smash this combat".
      case 'modifyCards': {
        const changes = Object.entries(effect.changes || {});
        if (effect.from !== 'hand' || effect.selection !== 'choose' || effect.if || changes.length !== 1 || !CARD_CHANGE_WORDS[changes[0][0]]) fail();
        const [field, to] = changes[0], count = value(effect, index);
        const whose = count === 1 ? "card's" : "cards'";
        return frag('bonus', `Change ${num(count, base)} ${whose} ${CARD_CHANGE_WORDS[field]} to ${esc(title(to))} this combat`);
      }
      case 'grantCardCharge': {
        const bonuses = Object.entries({ damage: 'damage', block: 'Block', heal: 'healing', break: 'Poise', buildup: `${effect.buildupStatus || ''} buildup`, manaDiscount: 'Mana discount' })
          .filter(([key]) => effect[key] !== undefined).map(([key, label]) => key === 'manaDiscount'
            ? `${num(value(effect, index, key), baseOf(effect, index, key))} less Mana (min 0)`
            : `+${num(value(effect, index, key), baseOf(effect, index, key))} ${esc(label)}`);
        const match = [effect.cardType, effect.abilityKind, effect.cardTag].filter(Boolean).join(' ');
        return frag('bonus', `Next ${esc(match || 'matching card')} this turn: ${bonuses.join(', ')}; cannot stack with itself`);
      }
      default: return fail(); // Complex effects keep their authored text.
    }
  };

  // Comma-join phrases; one that already ends a sentence drops its period first (no ".,"), as playingCard does.
  const joinList = parts => parts.map((part, i) => i < parts.length - 1 ? part.replace(/\.$/, '') : part).join(', ');

  // The line a set of fragments reads as, one segment per kind, in fixed order.
  const segmentsOf = (fragments, extraBonus = [], isUnconditional = fragments === unconditional) => {
    const of = cat => fragments.filter(f => f.cat === cat).map(f => f.text);
    const out = [];
    const cost = of('cost'), damage = of('damage'), status = of('status'), remove = of('remove'), consume = of('consume'), gain = of('gain'), restore = of('restore'), bonus = [...of('bonus'), ...extraBonus], defenseRestore = of('defenseRestore');
    if (cost.length) out.push({ kind: 'cost', text: joinList(cost) });
    const breaks = of('break');
    if (damage.length)
    {
      if (breaks.length)
      {
        out.push({ kind: 'damage', text: `Break ${breaks.join(', ')}` });
        out.push({ kind: 'damage', text: `Deal ${joinList(damage)}` });
      }
      else
      {
        const prefix = concise && !counter
          ? ''
          : `${damageVerb} `;
        out.push({ kind: 'damage', text: `${prefix}${joinList(damage)}` });
      }
    }
    else if (counter && isUnconditional && !def.evade) out.push({ kind: 'damage', text: def.defenseRulesVersion === 2 ? 'Prepare Counter' : damageVerb.replace(/: return$/, '') });
    if (status.length) out.push({ kind: 'status', text: `${concise ? '' : 'Inflict '}${joinList(status)}` });
    if (remove.length) out.push({ kind: 'status', text: `Remove ${joinList(remove)}` });
    if (consume.length) out.push({ kind: 'consume', text: `Remove ${joinList(consume)}` });
    if (gain.length) out.push({ kind: 'gain', text: `Gain ${joinList(gain)}` });
    if (restore.length) out.push({ kind: 'gain', text: `Restore ${joinList(restore)}` });
    if (bonus.length) out.push({ kind: 'bonus', text: defenseRestore.length ? joinList(defenseRestore) + '. ' + joinList(bonus) : joinList(bonus) });
    else if (defenseRestore.length) out.push({ kind: 'bonus', text: joinList(defenseRestore) });
    return out;
  };

  // A predicate's label: the status name for the card's own status, else "If ...".
  // A stack threshold ("at least 3 Venom") must reach the label; nested ones keep the authored text.
  const thresholdInside = pred => !!pred && typeof pred === 'object'
    && ((pred.p === 'hasStatus' && pred.atLeast !== undefined) || [pred.pred, ...(pred.preds || [])].some(thresholdInside));
  const statusSnapshotInside = pred => !!pred && typeof pred === 'object'
    // hasBlock already says "before this card" itself; every other before-play snapshot needs the note.
    && ((pred.p !== 'hasBlock' && pred.snapshot === 'beforePlay') || [pred.pred, ...(pred.preds || [])].some(statusSnapshotInside));
  const prefixFor = predicate => {
    if (predicate.p === 'hasStatus') {
      const extra = Object.keys(predicate).filter(key => !['p', 'of', 'status', 'atLeast'].includes(key));
      if (extra.length || (predicate.atLeast !== undefined && typeof predicate.atLeast !== 'number')) fail();
      const name = esc(title(predicate.status)), at = predicate.atLeast;
      if (predicate.of === 'self') return `${name}${at !== undefined ? ` ${num(at)}+` : ''}: `;
      if (at !== undefined) return `If ${predicate.of === 'allEnemies' ? 'an enemy has' : 'the target has'} ${num(at)}+ ${name}: `;
    }
    if (thresholdInside(predicate)) fail();
    // "No Starstone Charge:" reads cleaner than "If not (you have Starstone Charge):".
    if (predicate.p === 'not' && predicate.pred?.p === 'hasStatus' && predicate.pred.of === 'self'
      && Object.keys(predicate.pred).every(key => ['p', 'of', 'status'].includes(key))) return `No ${esc(title(predicate.pred.status))}: `;
    const text = condition(predicate);
    if (!text) fail();
    // condition() drops a nested status check's before-play snapshot; say it, so a card never seems to enable its own bonus.
    return `If ${esc(text)}${statusSnapshotInside(predicate) ? ' before this card' : ''}: `;
  };

  const unconditional = [], groups = new Map();
  for (const [index, effect] of (def.effects || []).entries()) {
    if (representedEffects.includes(index)) continue;
    // A card with named modes (model/cardChoices.js) says its modes once, where its first moded effect stands.
    if (effect.mode && def.choiceModes?.length) {
      if (index === def.effects.findIndex(row => row.mode)) unconditional.push({ cat: 'bonus', text: def.choiceModes.map(mode => esc(mode.name)).join(' or ') });
      continue;
    }
    const fragments = phraseEffect(effect, index);
    if (effect.oncePerTurn && fragments.length) fragments[fragments.length - 1].text += ' once per turn per family';
    if (effect.if && !fragments.length) continue; // a condition with nothing left to say (a Core return zeroed its row) is not listed
    if (effect.if)
    {
      const key = `${effect.recurring ? cardFaceTextConfig.recurringKeyPrefix : ''}${JSON.stringify(effect.if)}`;
      const prefix = effect.recurring
        ? `${cardFaceTextConfig.recurringConditionalPrefix}${prefixFor(effect.if)}`
        : prefixFor(effect.if);
      if (!groups.has(key)) groups.set(key, { prefix, fragments: [], sleeping: JSON.stringify(effect.if).includes('"status":"sleep"') });
      groups.get(key).fragments.push(...fragments);
    }
    else if (effect.recurring)
    {
      const key = cardFaceTextConfig.recurringGroupKey;
      if (!groups.has(key)) groups.set(key, { prefix: cardFaceTextConfig.recurringPrefix, fragments: [], sleeping: false });
      groups.get(key).fragments.push(...fragments);
    }
    else unconditional.push(...fragments);
  }

  // Counter: what the payload returns, for each part the effects do not already deal.
  // An uncovered revealed attack (the Counter will not arm): no return lines, not even the authored payload.
  const counterUncovered = counter && preview?.counterReturn?.uncovered === true;
  // Core: with no revealed attack a spell Counter's authored Poise/Ward row is not what it returns; it reads the rule.
  const coreSpellFace = counter && !counterUncovered && !preview?.counterReturn && !!def.counterCoverage && p.camp === 'spell'
    && fixCoreEnabled({ gameProfile: rules?.gameProfile ?? registries?.gameProfile, combatExpansionVersion: 2, stanceRules: registries?.balance?.stanceRules })
    // Only where live arms it: a profile whose stances omit counter (or prepared) never returns, so the face must not promise it.
    && armsAsCoreCounter({ gameProfile: rules?.gameProfile ?? registries?.gameProfile }, { ...def, combatProfile: p });
  if (coreSpellFace) unconditional.push({ cat: 'damage', text: esc(uiStrings.find(row => row.id === 'card.counter.face.core').short) });
  if (counter && !counterUncovered && !coreSpellFace) {
    const payload = def.counterPayload || {};
    // Ward off (Core 2): the payload's Ward drains Poise too, so it joins the Poise figure.
    let poiseReturn = 0, poiseAuthored = 0;
    for (const [key, label, op] of [['hp', 'damage', 'damage'], ['poise', 'Poise', 'poiseDamage'], ['ward', 'Ward', 'wardDamage']]) {
      // The configured Counter face states HP return once. Its automatic
      // Poise/Ward reply is explained by Counter inspection; distinct authored
      // effect rows above remain visible.
      if (conciseCounter && preview?.counterReturn && key !== 'hp') continue;
      if ((def.effects || []).some(effect => effect.op === op)) continue;
      // Core 2 (SPEC §17): the computed return against the revealed attack replaces the authored payload; Ward is not part of it.
      const core = preview?.counterReturn;
      const live = core ? (key === 'ward' ? 0 : core[key]) : preview?.values?.find(row => row.op === op)?.value;
      const amount = live ?? payload[key];
      if (typeof amount !== 'number' || !(amount > 0)) continue;
      if (poiseMerge && key !== 'hp') { poiseReturn += amount; poiseAuthored += payload[key] || 0; continue; }
      const type = key === 'hp' ? combatCardDamageLabel(def, preview, registries) : '';
      unconditional.push({ cat: 'damage', text: conciseCounter && key === 'hp' ? num(amount, payload[key]) : `${typed(num(amount, payload[key]), type)} ${label}` });
    }
    if (poiseReturn > 0) unconditional.push({ cat: 'damage', text: `${num(poiseReturn, poiseAuthored)} Poise` });
    // Beating the revealed hit also adds Block before it lands.
    if (!conciseCounter && preview?.counterReturn?.advantaged && preview.counterReturn.block > 0) unconditional.push({ cat: 'bonus', tag: true, text: `+${num(preview.counterReturn.block)} Block against it` });
  }
  // The Counter stacks the play grants (the base grant, Mail's gain bonus and any upgrade's stacks, summed: preview.counterStackGrant), shown with or without a revealed attack.
  if (counter && preview?.counterStackGrant > 0) unconditional.push({ cat: 'gain', text: `${num(preview.counterStackGrant)} Counter stack${preview.counterStackGrant === 1 ? '' : 's'}` });
  if (counter && !counterUncovered && !preview?.counterReturn && def.counterPayload?.smashPoiseBonus) unconditional.push({ cat: 'damage', tag: true, text: `+${num(def.counterPayload.smashPoiseBonus)} Poise against Smash` });
  // Every card tagged maneuver:smash says the Core rule, from one shared row (model/smashClause.js).
  const smashClause = coreSmashClause(def, registries, rules ?? preview?.faceRules ?? null);
  if (smashClause && !representedRules.includes('smash')) unconditional.push({ cat: 'bonus', tag: true, text: esc(smashClause) });
  // A run-long attribute upgrade (W25-L) says what it gives while the card is in the deck.
  for (const [attribute, amount] of Object.entries(def.runAttributeBonus || {})) unconditional.push({ cat: 'bonus', tag: true, text: `+${num(amount)} ${ATTRIBUTE_ABBREVIATION[attribute] || esc(title(attribute))} for the run while in your deck` });
  if (def.pronePoiseBonus && !(counter && preview?.counterReturn)) unconditional.push({ cat: 'bonus', tag: true, text: `+${num(def.pronePoiseBonus)} Poise while Prone` });
  // Live Precision grant when a preview has an actor, else the 1 + stat mix formula.
  const entryPrecisionText = (amount, preview) => Number.isFinite(preview?.entryPrecision) ? '+' + num(preview.entryPrecision) : '+' + num(amount);
  // gameProfile lets the face apply the same Core 2 rounding as combat (stanceEntryBonuses floors under FixCore).
  const entryCtx = { registries, combatExpansionVersion: 2, stanceRules: registries?.balance?.stanceRules, gameProfile: rules?.gameProfile ?? registries?.gameProfile, fixCoreRules: rules?.fixCoreRules };
  // The Entry Precision line follows the active Core profile, the predicate the live grant uses, not a per-card version field.
  const coreProfile = fixCoreEnabled(entryCtx);
  const versioned = def.defenseRulesVersion === 2 || def.minCombatExpansionVersion === 2;
  if (stanceEntry && !versioned && coreProfile) {
    const precision = stanceEntryBonuses(def, entryCtx).precision;
    if (precision > 0 && !representedEntry.includes('precision')) unconditional.push({ cat: 'bonus', tag: true, text: esc(entryLabel) + ': ' + entryPrecisionText(precision, preview) + ' Precision' });
  }
  if (versioned) {
    const ctx = entryCtx;
    const entry = stanceEntryBonuses(def, ctx);
    // Core grants 1 + the actor's stat mix of Precision: the live figure when a preview has an actor, else the formula (owner, 2026-10-19).
    const statMixGrant = entry.precision > 0 && coreProfile;
    const grants = Object.entries(entry).filter(([id, amount]) => amount > 0 && !representedEntry.includes(id)).map(([id, amount]) => (id === 'precision' && statMixGrant
      ? entryPrecisionText(amount, preview)
      : '+' + num(amount * StatusFaceScale(id, registries))) + ' ' + (StatusFaceWord(id) ?? ({ precision: 'Precision', evade: 'Evade', block: 'Block' })[id]));
    if (stanceEntry && grants.length) unconditional.push({ cat: 'bonus', tag: true, text: esc(entryLabel) + ': ' + grants.join(', ') });
    if (stanceOf(def)?.maneuver === 'defend') {
      const restore = num(stanceRulesFor(ctx).defenseRestore);
      unconditional.push({ cat: 'defenseRestore', text: 'Restore ' + restore + ' Poise/Ward' });
    }
    if (def.evade?.whileStatus) {
      const conditionKey = `evade:${def.evade.whileStatus}`;
      groups.set(conditionKey, {
        prefix: `While ${esc(title(def.evade.whileStatus))}: `,
        fragments: [{ cat: 'bonus', text: `Prepare one Evade${def.evade.advantage ? ' with Advantage' : ''}` }],
        sleeping: false,
      });
    }
  } else if (def.evade) {
    unconditional.push({ cat: 'bonus', text: `${def.evade.whileStatus ? `While ${esc(title(def.evade.whileStatus))}: ` : ''}Prepare one Evade${def.evade.advantage ? ' with Advantage' : ''}` });
  }

  if ((def.keywords || []).some(keyword => !KEYWORDS.includes(keyword))) return null;
  const keywords = KEYWORDS
    .filter(keyword => (def.keywords || []).includes(keyword))
    .map(keyword => keyword[0].toUpperCase() + keyword.slice(1));
  const wither = WitherFaceCount(def, rules, instanceId);
  const byKind = { cost: [], damage: [], status: [], condition: [], consume: [], gain: [], bonus: [], detail: [] };
  const faceText = new Map();
  const faceSegments = segmentsOf(unconditional.filter(f => !f.tag), keywords, true);
  for (const segment of segmentsOf(unconditional, keywords)) {
    byKind[segment.kind].push(segment.text);
    // Only a damage or bonus line can carry a tag rider; its face reading is the same kind without the rider.
    if (['damage', 'bonus'].includes(segment.kind)) {
      const face = faceSegments.find(row => row.kind === segment.kind)?.text ?? '';
      if (face !== segment.text) faceText.set(segment.text, face);
    }
  }
  if (ramped.line) byKind.detail.push(ramped.line);
  for (const group of groups.values()) {
    // Only damage wakes a sleeper; a rider keyed on Sleep that deals none says so, as its authored text does.
    const wakes = group.fragments.some(f => f.cat === 'damage');
    byKind.condition.push(group.prefix + segmentsOf(group.fragments).map(segment => segment.text).join('. ')
      + (group.sleeping && !wakes ? ' (does not wake it)' : ''));
  }
  const byChance = new Map();
  for (const { name, chance } of chances) byChance.set(chance, [...new Set([...(byChance.get(chance) || []), name])]);
  for (const [chance, names] of byChance) byKind.detail.push(`${names.map(esc).join(', ')}: ${esc(chance)}% chance`);
  if (wither !== null)
  {
    byKind.detail.push(`Wither ${num(wither)}`);
  }
  const growthLine = CostGrowthFaceText(def.costGrowth, rules || registries);
  if (growthLine)
  {
    byKind.detail.push(esc(growthLine));
  }
  if (def.usableWhile?.length) byKind.detail.push(`Usable through ${def.usableWhile.map(id => esc(title(id))).join(', ')}`);
  const playGate = PlayConditionPhrase(def.playIf);
  if (playGate) byKind.condition.unshift(esc(playGate));

  const lines = [];
  for (const kind of (conciseCounter ? ['gain', ...LINE_ORDER.filter(kind => kind !== 'gain')] : LINE_ORDER)) for (const html of byKind[kind]) if (html) lines.push(faceText.has(html) ? { kind, html, faceHtml: faceText.get(html) } : { kind, html });
  // Nothing phrased (a status or curse with no effects) keeps the authored text, as combatCardSummary does.
  return lines.length || representedEffects.length ? lines : null;
}
