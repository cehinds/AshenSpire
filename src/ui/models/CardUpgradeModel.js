// A DOM-free read model for the Core card-upgrade picker (rest site and Blacksmith).
// Every fact comes from planCardUpgrade, which is inert: the rolled step shown here
// is the step commitCardUpgrade applies. Nothing here mutates the run.
import { planCardUpgrade, PlanCardUpgradeBatch, RunUpgradeStateFingerprint } from '../../model/cardUpgradeService.js';
import { upgradeCount, upgradeStepsOf, FlatSteps } from '../../model/cardUpgrade.js';
import { RarityOfStep } from '../../model/cardUpgradeSteps.js';
import { UpgradeOfferKey } from '../../model/upgradeOffer.js';
import { GetActiveScoring } from '../../model/activeScoring.js';
import { cardRank, OwnCardRank, VisibleCardRank } from '../../model/cardRank.js';
import { combatCardRange, combatProfileFor } from '../../model/combatCardProfile.js';
import { upgradeChoiceCount, RestUpgradeRule } from '../../model/cardUpgradeLimits.js';
import { rampParts, playsEverOf } from '../../model/cardRamp.js';
import { CardChargeRules, StaminaCostOf } from '../../model/chargedCost.js';
import { AttributeHeir, AttributeShortLabel } from '../../model/attributeCatalog.js';
import { staticTokens } from '../components/card.js';
import { playingCardArtwork } from '../cardArtwork.js';
import { t, has as hasString } from '../strings.js';
import { RankLabel } from '../rankLabel.js';
import { rankUpCandidates } from '../../model/skills.js';
import { rankUpBonusOptions } from '../../model/rankUpBonus.js';
import { RankUpBlock } from '../../model/rankUpService.js';

const freeze = (value) => Object.freeze(value);
// Completed cards leave the picker. A card that upgrades with its weapon stays listed, disabled, with its reason.
const HIDDEN_CODES = freeze(['missing', 'maxed', 'cap']);

const row_upgrades = (instance) => (upgradeCount(instance) === 1 ? 'cardUpgrade.row.chipOne' : 'cardUpgrade.row.chip');
const costLabel = (plan) => (plan.cost === 0 ? t('cardUpgrade.free') : t('cardUpgrade.stone', { n: plan.cost }));

const num = (value) => (Number.isFinite(value) ? value : 0);
const hitsOf = (def) => (def?.effects || []).reduce((most, e) => (e.op === 'damage' && Number.isInteger(e.hits) && e.hits > 1 ? Math.max(most, e.hits) : most), 1);
/** Total stacks of each plain status a card applies, by status id. */
const statusStacks = (def) => {
  const found = new Map();
  for (const e of def?.effects || []) if (e.status && Number.isFinite(e.stacks)) found.set(e.status, (found.get(e.status) || 0) + e.stacks);
  return found;
};
const statusName = (registries, id) => registries.frameworkTerms?.statusDisplay?.(id)?.name || String(id);
const statusText = (registries, stacks) => (stacks.size
  ? [...stacks].map(([id, n]) => `${statusName(registries, id)} ${n}`).join(', ') : 'none');
const cap = (word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : '');

// The attributes the face abbreviates ("+2 STR this turn"); any other stat keeps its own name.
function attributeWord(registries, id) {
  const attributeId = AttributeHeir(id, registries);
  return attributeId ? AttributeShortLabel(attributeId, registries) : cap(id);
}
// A count the face prints as a number; a formula amount reads without one ("Draw").
const countWord = (key, amount) => t(key, { n: Number.isFinite(amount) ? amount : '' }).trim();
const COUNTED_OPS = freeze({ draw: 'cardUpgrade.fx.draw', discard: 'cardUpgrade.fx.discard', exhaust: 'cardUpgrade.fx.exhaust', retain: 'cardUpgrade.fx.retain' });

/**
 * One effect's words, as [key, amount, phrase(total)]: effects that share a key are one phrase with their amounts
 * summed ("Draw 2", not "Draw 1, Draw 1"). Null for an effect the EFFECTS row does not track.
 */
function effectPhrase(registries, def, effect) {
  if (COUNTED_OPS[effect.op]) return [effect.op, effect.amount, (n) => countWord(COUNTED_OPS[effect.op], n)];
  if (effect.op === 'addCard') {
    const own = effect.card === def?.id;
    const key = own ? 'copy' : 'card';
    return [`addCard:${key}`, Number.isFinite(effect.count) ? effect.count : 1, (n) => (n === 1 ? t(`cardUpgrade.fx.${key}`) : t(own ? 'cardUpgrade.fx.copies' : 'cardUpgrade.fx.cards', { n }))];
  }
  if (effect.op === 'shuffleDiscardIntoDraw') return ['shuffle', 0, () => t('cardUpgrade.fx.shuffle')];
  if (effect.op === 'applyStatus' && effect.thisTurn) {
    return [`status:${effect.status}`, effect.stacks, (n) => t('cardUpgrade.fx.statusTurn', { n: n ?? '', stat: statusName(registries, effect.status) })];
  }
  if (effect.op === 'changeAttribute') {
    const span = effect.thisTurn ? 'turn' : 'fight';
    return [`${span}:${effect.attribute}`, effect.amount, (n) => t(`cardUpgrade.fx.${span}`, { n: n ?? '', stat: attributeWord(registries, effect.attribute) })];
  }
  if (effect.op === 'damage' && (effect.target === 'randomEnemy' || effect.target === 'otherEnemy')) {
    const key = effect.target === 'randomEnemy' ? 'randomTarget' : 'otherTarget';
    return [key, 0, () => t(`cardUpgrade.fx.${key}`)];
  }
  if (effect.op === 'heal') {
    return ['heal', effect.amount, (n) => `Heals ${n ?? ''}`.trim()];
  }
  if (effect.op === 'removeStatus') {
    const st = effect.status || 'weak';
    return [`cleanse:${st}`, effect.amount ?? 1, (n) => `Cleanses ${n > 1 ? `${n} ` : ''}${statusName(registries, st)}`];
  }
  return null;
}

/** A card's tracked effects, key -> { total, say }, in the card's own order; a run bonus is one more key. */
function effectPhrases(registries, def) {
  const phrases = new Map();
  for (const effect of def?.effects || []) {
    const phrase = effectPhrase(registries, def, effect);
    if (!phrase) continue;
    const [key, amount, say] = phrase;
    const held = phrases.get(key);
    const total = Number.isFinite(amount) && (!held || Number.isFinite(held.total)) ? (held?.total || 0) + amount : undefined;
    phrases.set(key, { total, say });
  }
  for (const [stat, n] of Object.entries(def?.runAttributeBonus || {})) {
    phrases.set(`run:${stat}`, { total: n, say: (amount) => t('cardUpgrade.fx.run', { n: amount ?? '', stat: attributeWord(registries, stat) }) });
  }
  return phrases;
}

/** The extra effects of a card in player words, in the card's own order: "Draws 1, Adds a copy". */
export function UpgradeEffectWords(registries, def) {
  const words = [...effectPhrases(registries, def).values()].map(({ total, say }) => say(total));
  return words.join(', ') || t('cardUpgrade.fx.none');
}

/**
 * What an upgrade ADDS to a card's effects, in player words ("Hits another enemy"; a raised count reads as the
 * extra: Draw 1 -> 2 is "Draws 1"). '' when the effects are unchanged; null when the upgrade also takes an effect
 * away or lowers one, which only a before -> after can say.
 */
export function UpgradeEffectGain(registries, before, after) {
  const had = effectPhrases(registries, before), has = effectPhrases(registries, after);
  const gained = [];
  for (const [key, was] of had) {
    const now = has.get(key);
    if (!now || (Number.isFinite(was.total) && Number.isFinite(now.total) && now.total < was.total)) return null;
  }
  for (const [key, now] of has) {
    const was = had.get(key);
    if (!was) gained.push(now.say(now.total));
    else if (Number.isFinite(was.total) && Number.isFinite(now.total) && now.total > was.total) gained.push(now.say(now.total - was.total));
  }
  return gained.join(', ');
}

const ELEMENT_WORD = freeze({ fire: 'Fire', frost: 'Frost', arcane: 'Arcane', sacred: 'Holy' });
const plainAmount = (def, op) => num((def?.effects || []).find((e) => e.op === op && Number.isFinite(e.amount))?.amount);
/**
 * UpgradeStepLook(registries, step, before, after) -> { rarity, rarityLabel, size }: the rarity the picker colours an option by and
 * its exact size in words ("+6 Fire damage"). The size is read off the card the step makes (after minus before), not off the step's own
 * number, so what the picker promises is the change the card then shows (a rank-up scale included), and a combo lists each part.
 */
export function UpgradeStepLook(registries, step, before, after) {
  const rarity = RarityOfStep(step);
  const sizes = (FlatSteps([step]).map((one) => {
    switch (one.k) {
      case 'dmg': return t('cardUpgrade.size.damage', { n: plainAmount(after, 'damage') - plainAmount(before, 'damage') });
      case 'blk': return t('cardUpgrade.size.block', { n: plainAmount(after, 'block') - plainAmount(before, 'block') });
      case 'poise': return t('cardUpgrade.size.poise', { n: plainAmount(after, 'poiseDamage') - plainAmount(before, 'poiseDamage') });
      case 'hits': return t('cardUpgrade.size.hits', { hits: one.hits, per: one.per });
      case 'addStatus': return t('cardUpgrade.size.status', { n: one.stacks, status: statusName(registries, one.status) });
      case 'stk': {
        const was = statusStacks(before).get(one.status) ?? 0, now = statusStacks(after).get(one.status) ?? 0;
        return one.side || one.op ? t('cardUpgrade.size.eases', { n: Math.abs(one.n), what: one.status ? statusName(registries, one.status) : one.op }) : t('cardUpgrade.size.stacks', { n: now - was, status: statusName(registries, one.status) });
      }
      case 'cost': return t(one.pool === 'mp' ? 'cardUpgrade.size.costMp' : 'cardUpgrade.size.costSp', { n: one.n || 1 });
      case 'costSwap': return one.dir === 'mpToSp' ? '-1 MP, +2 SP' : '-2 SP, +1 MP';
      case 'tag': {
        if (Number.isFinite(one.packet)) return t('cardUpgrade.size.packet', { n: plainAmount(after, 'damage') - plainAmount(before, 'damage'), element: ELEMENT_WORD[one.damage] || cap(one.damage) });
        // An identity step has one size: the value it sets ("Blunt damage", "Reach", "Cantrip").
        if (one.damage) return t('cardUpgrade.size.damageType', { type: cap(one.damage) });
        return one.tag ? t('cardUpgrade.size.tag', { value: cap(String(one.tag).split(':').pop().replace(/^rank\./, '')) }) : '';
      }
      case 'fx': return one.fx === 'block' ? t('cardUpgrade.size.block', { n: one.n }) : ['draw', 'cycle'].includes(one.fx) ? t(`cardUpgrade.size.${one.fx}`, { n: one.n }) : one.fx === 'heal' ? `+${one.n} HP` : one.fx === 'cleanse' ? `${t('cardArtBuilder.utility.cleanse')} ${statusName(registries, one.status || 'weak')}` : one.fx === 'recurring' ? 'Recurring + Exhaust' : '';
      default: return '';
    }
  })).filter(Boolean);
  return freeze({ rarity, rarityLabel: t(`cardUpgrade.rarity.${rarity}`), size: sizes.join(' + ') });
}

/** The face numbers that changed between the plan's before and after faces, as [{ label, before, after }]. */
export function cardUpgradeChanges(registries, before, after, playsEver = 0, maxRange = undefined) {
  return changesFromFaces(registries, before, after, playsEver, maxRange, changeFaceReader(registries));
}

// A standalone comparison owns its reader. The picker shares one reader only
// between a row's main comparison and its option comparisons, after pricing.
function changeFaceReader(registries) {
  const readings = new WeakMap();
  return def => {
    let found = readings.get(def);
    if (!found) {
      found = { tokens: staticTokens(def, registries), profile: combatProfileFor(def) };
      readings.set(def, found);
    }
    return found;
  };
}

function changesFromFaces(registries, before, after, playsEver, maxRange, read) {
  if (!before || !after) return [];
  const out = [];
  const { tokens: a, profile: beforeProfile } = read(before), { tokens: b, profile: afterProfile } = read(after);
  const push = (label, from, to) => { if (String(from) !== String(to)) out.push(freeze({ label, before: String(from), after: String(to) })); };
  // A ramped stat reads as its retained base plus the growth the upgrade adds, never as the formula's text (which is 0).
  const stat = (name, token, label) => {
    const from = rampParts(before, name, playsEver), to = rampParts(after, name, playsEver);
    const base = (parts, tokens) => (parts ? parts.base : num(tokens[token]));
    const grown = to && (!from || from.perUse !== to.perUse || from.scope !== to.scope);
    const text = grown ? t(to.scope === 'run' ? 'cardUpgrade.change.rampRun' : 'cardUpgrade.change.rampCombat', { n: to.base, per: to.perUse }) : base(to, b);
    push(label, base(from, a), text);
  };
  stat('damage', 'damage', 'DAMAGE');
  stat('block', 'block', 'BLOCK');
  push('HITS', hitsOf(before), hitsOf(after));
  const chargeRules = CardChargeRules(registries);
  const staminaBefore = num(StaminaCostOf(before, chargeRules));
  const staminaAfter = num(StaminaCostOf(after, chargeRules));
  push('STAMINA', staminaBefore, staminaAfter);
  push('MANA', num(before.manaCost), num(after.manaCost));
  const poise = (def) => (def?.effects || []).filter((e) => e.op === 'poiseDamage' && Number.isFinite(e.amount)).reduce((sum, e) => sum + e.amount, 0);
  push(t('cardUpgrade.change.poise'), poise(before), poise(after));
  push(t('cardUpgrade.change.range'), cap(combatCardRange(before, maxRange) || 'none'), cap(combatCardRange(after, maxRange) || 'none'));
  const targeting = (def) => t((def?.effects || []).find((e) => e.op === 'damage' && e.target === 'allEnemies') ? 'cardUpgrade.value.area' : 'cardUpgrade.value.single');
  if ((before.effects || []).some((e) => e.op === 'damage')) push(t('cardUpgrade.change.target'), targeting(before), targeting(after));
  push(t('cardUpgrade.change.stance'), cap(beforeProfile.maneuver || 'none'), cap(afterProfile.maneuver || 'none'));
  push(t('cardUpgrade.change.school'), cap(beforeProfile.school || 'none'), cap(afterProfile.school || 'none'));
  push(t('cardUpgrade.change.element'), cap(before.damageSchool || 'none'), cap(after.damageSchool || 'none'));
  push(t('cardUpgrade.change.damageType'), cap(beforeProfile.damageType || 'none'), cap(afterProfile.damageType || 'none'));
  const cantrip = (def) => t((def?.tags || []).includes('rank.cantrip') ? 'cardUpgrade.value.cantrip' : 'cardUpgrade.value.ranked');
  push(t('cardUpgrade.change.rank'), cantrip(before), cantrip(after));
  // Effects the menu adds (W25): draw, discard, exhaust, a copy, a shuffle, Retain, a temporary boost, a second target.
  // In player words, in the card's effect order (owner, 2026-11-17): what the upgrade adds reads "ALSO Hits another
  // enemy" (flagged `adds`, no before); an upgrade that also removes or lowers one keeps EFFECTS before -> after.
  const gained = UpgradeEffectGain(registries, before, after);
  if (gained) out.push(freeze({ label: t('cardUpgrade.change.also'), before: '', after: gained, adds: true }));
  else if (gained === null) push(t('cardUpgrade.change.effects'), UpgradeEffectWords(registries, before), UpgradeEffectWords(registries, after));
  // Keywords by their shown name ("Retain", not "retain"); Reaction is not a keyword but when the card is played, so it
  // has its own row (it is a `form` step, cardUpgradeSteps.js UPGRADE_FAMILIES).
  const keywordName = (kw) => registries.framework?.keywordDisplay?.(kw)?.name || cap(kw);
  const words = (def) => (def?.keywords || []).map(keywordName).sort().join(', ') || 'none';
  push(t('cardUpgrade.change.keywords'), words(before), words(after));
  const timing = (def) => t((def?.tags || []).includes('trait:reaction') ? 'cardUpgrade.value.reaction' : 'cardUpgrade.value.ownTurn');
  push(t('cardUpgrade.change.timing'), timing(before), timing(after));
  // A rising cost (costGrowth) and the steady step that stops it (review of #2819: the picker named no change for it).
  const rising = (def) => (def?.costGrowth?.stamina > 0 ? t('cardUpgrade.value.risingCost', { n: def.costGrowth.stamina }) : t('cardUpgrade.value.steadyCost'));
  push(t('cardUpgrade.change.risingCost'), rising(before), rising(after));
  const from = statusStacks(before), to = statusStacks(after);
  if (statusText(registries, from) !== statusText(registries, to)) out.push(freeze({ label: t('cardUpgrade.change.status'), before: statusText(registries, from), after: statusText(registries, to) }));
  // Every other amount an effect carries (owner, 2026-11-20: every change an option makes is on the modal): Counter
  // stacks, Ward, Barrier, a heal, a second hit, a resource back, per op, summed like the face sums them.
  const before2 = otherAmounts(before), after2 = otherAmounts(after);
  for (const key of new Set([...before2.keys(), ...after2.keys()])) push(otherLabel(key), num(before2.get(key)), num(after2.get(key)));
  if (num(before.exposureBuildupPerHit) !== num(after.exposureBuildupPerHit)) push(t('cardUpgrade.change.exposure'), num(before.exposureBuildupPerHit), num(after.exposureBuildupPerHit));
  // Nothing above names the change, yet the card reads differently: say so rather than show a bare option.
  if (!out.length && faceText(before) !== faceText(after)) out.push(freeze({ label: t('cardUpgrade.change.text'), before: '', after: t('cardUpgrade.change.textChanges'), adds: true }));
  return freeze(out);
}

// The effect ops the rows above already read; every other op's amount is compared by otherAmounts.
const READ_OPS = freeze(['damage', 'block', 'heal', 'poiseDamage', 'applyStatus', 'draw', 'discard', 'exhaust', 'retain', 'addCard', 'shuffleDiscardIntoDraw', 'changeAttribute', 'removeStatus', 'swapRows']);
const amountOf = (effect) => num(effect.amount ?? effect.stacks ?? effect.count ?? effect.bands);
/** Summed amounts of the effects no other row reads, by op (a hit on another or a random enemy is `secondHit`). */
function otherAmounts(def) {
  const totals = new Map();
  for (const effect of def?.effects || []) {
    const key = effect.op === 'damage' && (effect.target === 'randomEnemy' || effect.target === 'otherEnemy') ? 'secondHit'
      : READ_OPS.includes(effect.op) ? '' : effect.op;
    if (key) totals.set(key, (totals.get(key) || 0) + amountOf(effect));
  }
  return totals;
}
const otherLabel = (key) => (hasString(`cardUpgrade.op.${key}`) ? t(`cardUpgrade.op.${key}`) : key.toUpperCase());
/** The words a face prints (its template and the fields it fills), for the last-resort "Card text changes" line. */
const faceText = (def) => JSON.stringify([def?.textTemplate, def?.faceTemplate, def?.text, def?.description, def?.effects, def?.keywords, def?.tags, def?.costGrowth]);

/** Card type, rarity and keyword words, as the face shows them. */
const cardTags = (registries, def, rarity) => freeze([
  cap(def?.type), cap(rarity),
  ...(def?.keywords || []).map((kw) => registries.framework?.keywordDisplay?.(kw)?.name || cap(kw)),
].filter(Boolean));

/**
 * cardUpgradeModel(registries, run, selectedInstanceId, { blockedReason, blacksmith, quote }).
 * `blacksmith` offers a choice (upgradeChoiceCount: 2 for a Basic card, 3 for a ranked one); each row then lists
 * `options` [{ index, step, after, changes }] (a single entry otherwise) and its `plan` carries the same list.
 * `quote(instanceId) → { ok, cost, reason, cinders }` is an optional price override (the Blacksmith's): it replaces the
 * rest-priced availability and stone cost of each row, and a `cinders` price is shown instead of Free / stones.
 * The row's `plan` stays the service's own quote (the step the commit applies).
 */
const pickerRowsCache = new WeakMap();

function pickerRowsFingerprint(run, owned, blockedReason, blacksmith) {
  const parts = [
    run?.seed ?? 0,
    UpgradeOfferKey(run),
    run?.actNumber ?? 0,
    run?.mapNodeId ?? '',
    run?.level?.level ?? 1,
    run?.rangePolicy?.maxRange ?? '',
    Number.isSafeInteger(run?.smithingStones) ? run.smithingStones : 0,
    RunUpgradeStateFingerprint(run),
    blockedReason || '',
    blacksmith ? 1 : 0,
  ];
  for (const { instance, inDeck } of owned) {
    if (!instance) continue;
    parts.push(`${inDeck ? 1 : 0}:${instance.instanceId}:${instance.cardId}:${JSON.stringify(upgradeStepsOf(instance))}:${VisibleCardRank(instance)}:${instance.rank ?? ''}:${instance.rarityOverride ?? ''}:${instance.abilityRank ?? ''}:${instance.sourceArmamentId ?? ''}:${instance.grantedBy ?? ''}:${playsEverOf(instance)}`);
  }
  return parts.join(';');
}

export function cardUpgradeModel(registries, run, selectedInstanceId = null, { blockedReason = '', blacksmith = false, quote = null } = {}) {
  const stones = Number.isSafeInteger(run.smithingStones) ? run.smithingStones : 0;
  // Every owned card: deck first (deck order), then the sideboard. Deck and sideboard copies are separate instances,
  // so they never share a row (inDeck is part of the group key).
  const owned = [...(run.deck || []).map((instance) => ({ instance, inDeck: true })), ...(run.sideboard || []).map((instance) => ({ instance, inDeck: false }))];
  const activeScoring = GetActiveScoring();
  let rows = null;
  let cacheKey = '';
  if (!quote && run && typeof run === 'object') {
    cacheKey = pickerRowsFingerprint(run, owned, blockedReason, blacksmith);
    const hit = pickerRowsCache.get(run);
    if (hit && hit.key === cacheKey && hit.registries === registries && hit.scoring === activeScoring && hit.gameProfile === run.gameProfile) {
      rows = hit.rows;
    }
  }
  if (!rows) {
    const groups = new Map();
    const built = [];
    // Price callbacks may change the next row's operands. Keep that path
    // sequential and freshly planned; only the callback-free build may batch.
    const entries = quote ? owned : owned.filter(({ instance }) => instance && registries.cards.has(instance.cardId));
    // Blacksmith: 2 or 3 options. Rest: 1 up to the third upgrade, then 2, some with two effects.
    const ruleFor = (instance) => blacksmith
      ? { choices: upgradeChoiceCount(registries.cards.get(instance.cardId), instance, { blacksmith, run, registries }), combos: false, vendor: 'blacksmith' }
      : RestUpgradeRule(instance, registries);
    const plans = quote ? null : PlanCardUpgradeBatch(run, registries,
      entries.map(({ instance }) => ({ ...ruleFor(instance), instanceId: instance.instanceId })));
    let planIndex = 0;
    for (const { instance, inDeck } of entries) {
      if (quote && (!instance || !registries.cards.has(instance.cardId))) continue;
      const plan = plans ? plans[planIndex++] : planCardUpgrade(run, registries, instance.instanceId, ruleFor(instance));
      if (HIDDEN_CODES.includes(plan.code)) continue;
      // Identical copies (same card, same upgrade steps and rank) are one row that selects the first instance.
      // upgradeStepsOf normalises an old-style `upgraded: true` (no step list) to the authored step, so such a copy
      // never shares a row with fresh copies of the same card.
      // The next step is rolled per instance id and does not split a row: the row shows the step of its first copy
      // (the one an upgrade is applied to) and flags `nextDiffers` when another copy would roll something else.
      const nextKey = JSON.stringify(plan.options ? plan.options.map((o) => o.step) : plan.step);
      const key = JSON.stringify([instance.cardId, upgradeStepsOf(instance), VisibleCardRank(instance), inDeck]); // unranked and Rank 1 differ in slots
      if (groups.has(key)) {
        const group = groups.get(key);
        group.instanceIds.push(instance.instanceId); group.copies += 1;
        if (nextKey !== group.nextKey) group.nextDiffers = true;
        continue;
      }
      const priced = quote ? quote(instance.instanceId) : null;
      const weaponBound = plan.code === 'armament';
      const ok = !weaponBound && (priced ? !!priced.ok : plan.ok);
      const base = registries.cards.get(instance.cardId);
      const rarity = base.rarity || 'common';
      const read = changeFaceReader(registries);
      const changes = after => changesFromFaces(registries, plan.before, after, playsEverOf(instance), run.rangePolicy?.maxRange, read);
      const mainChanges=changes(plan.after); const mainLook=plan.step ? UpgradeStepLook(registries,plan.step,plan.before,plan.after) : null;
      const row = {
        instanceId: instance.instanceId, instanceIds: [instance.instanceId], copies: 1, inDeck, cardId: instance.cardId,
        name: plan.before?.name || base.name, rarity,
        upgrades: upgradeCount(instance), rank: cardRank(instance), plan, code: plan.code,
        spent: false, ok, weaponBound, nextKey, nextDiffers: false, cinders: priced?.cinders > 0 ? priced.cinders : 0,
        // Is the Smithing Stone purse the blocker? (a quote's own verdict, else the service plan's stone code)
        shortStones: priced ? priced.cost > stones : plan.code === 'stones', disabled: !ok || !!blockedReason, cost: priced ? priced.cost : plan.cost,
        costLabel: priced?.cinders > 0 ? t('cardUpgrade.cinders', { n: priced.cinders }) : costLabel(priced ? { cost: priced.cost } : plan),
        blockedReason: weaponBound ? t('cardUpgrade.row.weaponBound') : (priced ? priced.reason : plan.reason) || blockedReason,
        // The rank the face shows: Rank N, or Basic / Cantrip for an unranked card (owner, 2026-11-23).
        chipLabel: t(row_upgrades(instance), { rank: RankLabel(base, VisibleCardRank(instance)), n: upgradeCount(instance) }),
        statusLabel: t('cardUpgrade.row.next', { n: plan.n }),
        levelFrom: upgradeCount(instance), levelTo: upgradeCount(instance) + 1,
        changes: mainChanges,
        look: mainLook,
        options: freeze((plan.options || (plan.step ? [{ step: plan.step, after: plan.after }] : [])).map((option, index) => freeze({
          index, step: option.step, after: option.after, changes: option.after === plan.after ? mainChanges : changes(option.after),
          look: option.step === plan.step && option.after === plan.after ? mainLook : UpgradeStepLook(registries, option.step, plan.before, option.after),
        }))),
        tags: cardTags(registries, plan.before || base, rarity),
        artAsset: playingCardArtwork({ cardId: instance.cardId }), artGlyph: (plan.before || base).icon || 'smith',
      };
      groups.set(key, row);
      built.push(row);
    }
    for (let i = 0; i < built.length; i += 1) built[i] = freeze({ ...built[i], instanceIds: freeze(built[i].instanceIds) });
    // Stable sorting keeps deck order within each group. An existing selection
    // can keep its preview after a purse/service change, with Confirm disabled.
    // Deck cards come first, then the library (playtest 2026-11-17 item 45b); within each, an available row before a blocked one.
    built.sort((a, b) => Number(b.inDeck) - Number(a.inDeck) || Number(a.disabled) - Number(b.disabled));
    rows = freeze(built);
    if (!quote && run && typeof run === 'object' && cacheKey) {
      pickerRowsCache.set(run, { key: cacheKey, registries, scoring: activeScoring, gameProfile: run.gameProfile, rows });
    }
  }
  const selected = rows.find((row) => row.instanceIds.includes(selectedInstanceId)) || null;
  const affordable = !!selected && selected.ok;
  return freeze({
    rows, selected, stones, affordable,
    canConfirm: affordable && !blockedReason,
    blockedReasons: freeze(selected && !selected.ok ? [selected.blockedReason] : blockedReason ? [blockedReason] : []),
    faces: selected && selected.plan.before && selected.plan.after ? freeze({ before: selected.plan.before, after: selected.plan.after }) : null,
  });
}

/**
 * RankUpUpgradeModel(registries, run, skillId, selectedInstanceId, { faceOf }) — a usage skill's rank-up (SPEC 13.4o)
 * in the card-upgrade picker's shape (playtest 2026-11-17 item 45a: every card upgrade uses the Blacksmith's option
 * modal). Rows are the cards that can rise, deck first; a chosen card's options are its rank-up bonus picks
 * (rankUpBonus.js), or the plain rise when it has none. Free: `purse` is false, so the picker shows no price.
 * `faceOf(instance)` resolves an instance to the face the game draws (the reward screen's own resolver).
 */
export function RankUpUpgradeModel(registries, run, skillId, selectedInstanceId = null, { faceOf } = {}) {
  const rows = rankUpCandidates(registries, run, skillId).map((instance) => {
    const inDeck = (run.deck || []).includes(instance);
    const base = registries.cards.get(instance.cardId);
    const rank = OwnCardRank(instance); // an unranked card reads 0 and rises to Rank 1 (owner, 2026-11-23)
    const blocked = RankUpBlock(run, instance, registries); // the full-upgrade rule: shown, disabled, with its reason
    const before = faceOf(instance);
    const raised = faceOf({ ...instance, rank: rank + 1 });
    const bonus = rankUpBonusOptions(registries, run, instance);
    const options = (bonus.length ? bonus.map((option) => ({ step: option.step, after: faceOf(option.after) })) : [{ step: null, after: raised }])
      .map((option, index) => freeze({ index, step: option.step, after: option.after, changes: cardUpgradeChanges(registries, before, option.after) }));
    return freeze({
      instanceId: instance.instanceId, instanceIds: freeze([instance.instanceId]), copies: 1, inDeck, cardId: instance.cardId,
      name: before?.name || base?.name || instance.cardId, rarity: base?.rarity || 'common', rank,
      // A lone bonus is no choice, so the picker commits the plan itself: it carries that option's step and face.
      plan: freeze({ before, after: options[0].after, step: options[0].step }), ok: !blocked, disabled: !!blocked, weaponBound: false, cost: 0, cinders: 0, shortStones: false,
      costLabel: t('cardUpgrade.free'), blockedReason: blocked, levelFrom: rank, levelTo: rank + 1,
      status: t('cardUpgrade.row.rankStatus', { from: RankLabel(base, rank), to: RankLabel(base, rank + 1) }),
      changes: options[0].changes, options: freeze(options), nextDiffers: false,
      tags: cardTags(registries, before || base, base?.rarity || 'common'),
      artAsset: playingCardArtwork({ cardId: instance.cardId }), artGlyph: (before || base)?.icon || 'skill',
    });
  }).sort((a, b) => Number(a.disabled) - Number(b.disabled));
  rows.sort((a, b) => Number(b.inDeck) - Number(a.inDeck));
  const selected = rows.find((row) => row.instanceId === selectedInstanceId) || null;
  return freeze({
    rows: freeze(rows), selected, stones: 0, affordable: !!selected, canConfirm: !!selected && selected.ok, purse: false,
    blockedReasons: freeze(selected && !selected.ok ? [selected.blockedReason] : []),
    faces: selected ? freeze({ before: selected.plan.before, after: selected.options[0].after }) : null,
  });
}
