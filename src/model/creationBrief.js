// src/model/creationBrief.js — D26's SHORT FORM, as one read model.
//
// Constantine, 2026-08-15: "the statte descriptions kind of suck. perhaps have
// a simplifed verison with just the starting stats, starting armaments
// selection , and then have the ability to expand by clicking, with tool tips.
// for character creation I mean"
//
// THE FIX IS LAYERED PROSE, NOT A SECOND SET OF PROSE. Every entry here has a
// FACE (name, the first authored sentence constrained to one line, and value)
// and a REVEAL (the full sentence plus derived benefits, one tap down). The
// vocabulary and the tier field are model/disclosure.js; this file is the one
// place that composes them, so the creation screen and the F1 combat frame
// cannot answer "what does a stat look like" two different ways.
//
// WHAT IS AUTHORED AND WHAT IS DERIVED (Law 0 clause 1 — an entry DESCRIBES,
// the machinery DERIVES). Authored, once, per row: `sense`, one sentence with
// NO NUMBER IN IT. Derived here, every render, from the tables that own the
// facts:
//
//   an attribute's FEEDS      every derived stat whose sourceStat is this
//                             attribute, with its own gain and its own tier
//                             size — so adding a rule row changes the
//                             attribute's reveal with nobody editing prose
//   an attribute's UNLOCKS    every armament that names it in
//                             equipmentRequirements, with the minimum it asks
//                             — which is how STRENGTH has an honest reveal on
//                             a screen where it feeds no pool at all
//   a derived stat's SOURCE   its own rule row, in words
//   a derived stat's RECEIPT  statProjection's formula string, unchanged: the
//                             arithmetic already has one home and this is not
//                             a second one
//   an armament's EFFECTS     its `mods` column read through modFields, the
//                             same vocabulary the Armoury comparison reads
//   an armament's REQUIREMENTS equipmentRequirementReceipt, met or unmet
//
// AN ENTRY THAT FEEDS NOTHING AND UNLOCKS NOTHING SAYS SO. Silence there would
// be the screen implying a stat matters because it is drawn; the derivation
// prints "Nothing reads it yet" and that sentence goes stale the moment the
// tables change, which is the point.
//
// THE RELIC IS HERE BECAUSE THE SCREEN NEVER NAMED IT (Bjorn, 2026-08-15): the
// class-pick panel itemized "Items 6 + relics 0 = 6" one row below a screen
// that never mentioned the starting relic — and D23 made that relic the carrier
// of the class's own numbers. Its passive modifiers are derived below; its
// authored sentence is composed by the caller through the shared relicText
// renderer (`extras`), because token-filling is a rendering concern with one
// home already (ui/components/card.js) and this module keeps no copy of it.
//
// REMOVAL CONDITION (SOP 1's corollary): deleted the day the creation screen
// and the combat frame no longer show stats — the split has no subject then.

import { attributePointGains, sortedAttributeGains } from './attributePointPreview.js';
import { splitByDisclosure } from './disclosure.js';
import { statProjection } from './statProjection.js';
import { equipmentRequirementReceipt, equippedPieces, modEffectLines } from './loadout.js';
import { orderedAttributes } from './attributes.js';
import { HAND_STAT_IDS, deriveStatIncrease, isStatRowRuleset, resolvedRuleRow, ruleWeights, statRowValue } from './derivedStats.js';
import { statRow } from './statRows.js';
import { handRow } from './handRules.js';
import { FixCorePrAttributes, fixCoreWardDisabled } from './fixCoreMechanics.js';
import { SpellTraditionsActive } from './spellTraditions.js';
import { spellTraditions } from '../content/generated/spellTraditions.js';
import { AttributeHeir } from './attributeCatalog.js';
import { ConfiguredCombat as configuredCombat, configuredModule } from './profileModule.js';
import { AttributeSenseLine } from './attributeEffectText.js';

/** `mods` → player-readable effect lines, through the modFields vocabulary.
 *  The rendering itself is loadout.js's (modEffectLines) — this file was one of
 *  the two copies that made a third site print the raw row. The reasoning about
 *  an unknown field, which was written here, moved with it. */
const pieceEffects = (registries, piece) => modEffectLines(registries, piece);

function requirementLines(registries, piece, attributes) {
  const receipt = equipmentRequirementReceipt(registries, piece, attributes);
  return receipt.requirements.map((row) => {
    const def = registries.attributes.get(row.attributeId);
    const met = Number.isFinite(row.actual) && row.actual >= row.required;
    return `Needs ${def.shortLabel} ${row.required}, you have ${row.actual == null ? '—' : row.actual}${met ? '' : ' (short)'}`;
  });
}

/** The armament entries: what the chosen kit actually puts in your hands. */
function armamentEntries(registries, run) {
  const slots = (registries.equipment || {}).slots || [];
  return equippedPieces(registries, run.loadout, run.class).map((piece) => {
    const slot = slots.find((row) => (row.kinds || []).includes(piece.kind) && (!piece.hand || piece.hand === 'either' || piece.hand === row.hand));
    return {
      id: piece.id,
      // THE KEY IS THE MODEL'S, NOT THE SCREEN'S. Two hands may hold the same
      // armament id, so a bare id is not unique on this surface — and a DOM
      // that keys two faces the same silently opens the wrong reveal. One rule,
      // stated once, adopted by every surface that draws entries.
      key: `armament:${slot ? slot.id : piece.kind}:${piece.id}`,
      slotId: slot ? slot.id : null,
      kind: 'armament',
      // Always face-tier: he named the armaments selection as the other half
      // of the short form, so a starting armament is never behind a tap.
      disclosure: 'face',
      face: { label: piece.name, value: slot ? slot.label : '' },
      reveal: {
        title: piece.name,
        sense: piece.blurb || '',
        lines: [...pieceEffects(registries, piece), ...requirementLines(registries, piece, run.attributes)],
        receipt: '',
      },
    };
  });
}

function relicEntry(registries, run, relicId = registries.classes.get(run.class).startingRelic) {
  const relic = relicId ? registries.relics.get(relicId) : null;
  if (!relic) return null;
  // The resource's name is the presentation table's, never an upper-cased id:
  // a player reads 'Mana', and the engine's key is not a label (Vira's
  // engine-language finding, 2026-08-15).
  const named = (id) => (((registries.derivedStatRules || {}).presentation || {})[id] || {}).label || id;
  const lines = ((relic.passives && relic.passives.modifiers) || []).map((row) => {
    if (row.tag === 'resource.flat') return `${named(row.resource)} +${row.amount}`;
    if (row.tag === 'resource.attributeTier') {
      const def = registries.attributes.get(row.sourceStat);
      return `${named(row.resource)} +${row.amountPerTier} per ${row.pointsPerTier} ${def.shortLabel}`;
    }
    if (row.tag === 'damage.school.flat') return `${row.school} damage +${row.amount}`;
    return row.tag;
  });
  return {
    id: relic.id,
    key: `relic:${relic.id}`,
    kind: 'relic',
    disclosure: 'face',
    face: { label: 'Relic', value: relic.name },
    reveal: { title: relic.name, sense: '', lines, receipt: '' },
  };
}

/** Every armament in the class's tables that names this attribute as a gate. */
function unlockLines(registries, attributeId) {
  return ((registries.equipment || {}).armaments || [])
    .filter((piece) => ((piece.requirements && piece.requirements.attributes) || {})[attributeId] != null)
    .map((piece) => `${piece.name} asks ${piece.requirements.attributes[attributeId]}`);
}

function foldedSummary(sense) {
  const text = String(sense || '').trim();
  const sentence = text.match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim();
  return sentence || text;
}

// The combat ratings are rows of the derived-stat table (ruleset 7) and read
// the same way; they are listed as scaling rather than as a pool a point buys.
const RATING_ROWS = ['ar', 'dr', 'pr', 'ward']; // `ar`, `dr`, `pr` are the damage channels (STR, DEX, max(INT, WIS)): never named as stats
const CHANNEL_TEXT = Object.freeze({ ar: 'Physical damage', dr: 'Block', pr: 'Magic damage' });
const FEED_EXCLUDED = new Set(RATING_ROWS);

// THE RUN'S ROWS WHEN THERE IS A RUN (Codex, #1296): a run born before
// ruleset 7 fights by its retired formula, and its card must say so.
function ratingWeightFacts(registries, attributeId, runRows = null, ids = RATING_ROWS, current = false) {
  const table = registries.derivedStatRules;
  const short = registries.attributes.get(attributeId).shortLabel;
  if (!runRows && !table?.rules) return [];
  return ids
    .map((id) => [id, runRows ? runRows[id] : resolvedRuleRow(table, id)])
    .filter(([, rule]) => rule && Number(rule[attributeId]) > 0)
    .map(([id, rule]) => {
      const label = id === 'poise' || id === 'ward' ? `${id[0].toUpperCase()}${id.slice(1)}` : CHANNEL_TEXT[id];
      // A rating row's Max is where its points stop paying, as for every
      // other bounded fact (Codex, #1321).
      const cap = Number.isFinite(rule.max) ? rule.max : null;
      return {
        id,
        weight: Number(rule[attributeId]),
        multiplier: rule.multiplier,
        line: `${label}: floor(${rule[attributeId]} × ${short})${Number.isFinite(rule.multiplier) && rule.multiplier !== 1 ? `, then × ${rule.multiplier} global` : ''}${cap !== null ? ` (at most ${cap})` : ''}`,
        summary: `${label} weight ${rule[attributeId]}${cap !== null ? ` (max ${cap})` : ''}`,
        cap,
      };
    });
}

/**
 * attributeCycle(weight, perIncrease) → the fewest points n (up to 100) for
 * which `n × weight` is whole AND divides evenly by `perIncrease`: after n
 * points every floor in `floor(floor(n × weight) / perIncrease)` has landed
 * exactly, so "+X every n points" is what the rule pays, not an average.
 */
function attributeCycle(weight, perIncrease) {
  for (let n = 1; n <= 100; n += 1) {
    const weighted = n * weight;
    if (Math.abs(weighted - Math.round(weighted)) > 1e-9) continue;
    const increases = Math.round(weighted) / perIncrease;
    if (Math.abs(increases - Math.round(increases)) <= 1e-9 && Math.round(increases) > 0) return n;
  }
  return null;
}

// The compact face names benefits that grow per point, without amounts or
// retired rating names. Detailed formulas remain in the disclosure.
const MAIN_BENEFITS = [
  ['ar', 'Physical damage'], ['dr', 'Defense'], ['hp', 'Health'],
  ['poise', 'Poise'], ['pr', 'Magic damage'], ['handSize', 'Hand size'],
];

// The retired attribute a hand is dealt from when the cards module names none.
const DEFAULT_HAND_SOURCE_ATTRIBUTE = 'intelligence';
const TRADITION_LABEL_JOINER = ' and ';

/** The live attribute the cards module deals the hand from (null or '' means none). */
export function CardsHandAttribute(cardsModule, registries)
{
  if (cardsModule?.handAttribute !== undefined) return cardsModule.handAttribute;
  return AttributeHeir(DEFAULT_HAND_SOURCE_ATTRIBUTE, registries);
}

function traditionLabelFor(attributeId, registries)
{
  const labels = Object.values(spellTraditions.traditions)
    .filter(tradition => AttributeHeir(tradition.attribute, registries) === attributeId)
    .map(tradition => tradition.label);
  return labels.length ? `${labels.join(TRADITION_LABEL_JOINER)} magic` : null;
}

function spellBenefitFacts(registries, attributeId, context) {
  if (!SpellTraditionsActive(context)) return null;
  const label = traditionLabelFor(attributeId, registries);
  if (!label) return null;
  const row = statRow(registries, context, 'pr');
  if (!row) return null;
  const weights = ruleWeights(row);
  // Spell evaluation reads the tradition's attribute through the row's first weight (evaluateSpellRow).
  const [[scalingSeat] = []] = weights;
  const sourceAttribute = id => (id === scalingSeat
    ? attributeId
    : AttributeHeir(id, registries) ?? id);
  const selected = weights.filter(([id]) => sourceAttribute(id) === attributeId);
  const attributes = Object.fromEntries(weights.map(([id]) => [id, sourceAttribute(id) === attributeId ? 1 : 0]));
  const classDef = context.class ? registries.classes.get(context.class) : undefined;
  const cadence = deriveStatIncrease({ ...row, attributeBaseline: 0, pointsBaseline: 0, rounding: 'floor' }, { attributes, classDef, statId: 'pr' });
  const perPoint = selected.length > 0 && cadence.value >= 1;
  const receipt = statRowValue(row, { attributes, classDef, level: context.level?.level, statId: 'pr', lenientAttributes: true });
  const terms = weights.map(([id, weight]) => {
    const short = registries.attributes.get(sourceAttribute(id)).shortLabel;
    const input = row.attributeBaseline > 0 ? `max(0, ${short} - ${row.attributeBaseline})` : short;
    return `floor(${weight} × ${input})`;
  });
  let counted = terms.join(' + ') || '0';
  if (row.pointsBaseline > 0) counted = `max(0, (${counted}) - ${row.pointsBaseline})`;
  if (Number.isFinite(row.multiplier)) counted = `floor((${counted}) × ${row.multiplier})`;
  if (receipt.pointsPerIncrease !== 1) counted = `${row.rounding || 'floor'}((${counted}) / ${receipt.pointsPerIncrease})`;
  if (receipt.gain !== 1) counted = `(${counted}) × ${receipt.gain}`;
  const bounds = ['min', 'max', 'cap'].filter(id => Number.isFinite(row[id])).map(id => `${id} ${row[id]}`);
  return {
    label, perPoint,
    description: selected.length ? `${label} scales with ${registries.attributes.get(attributeId).label}.` : `${label} uses its saved formula.`,
    line: `${label}: ${receipt.base} base + ${counted}${receipt.levelBonus ? ` + ${receipt.levelBonus} level` : ''}${bounds.length ? ` (${bounds.join(', ')})` : ''}`,
  };
}

function mainBenefitSummary(registries, attributeId, feeds, ratings, context, ratingRows, magic) {
  const traditions = SpellTraditionsActive(context);
  let summaryRatings = ratings;
  if (!traditions && FixCorePrAttributes(context)?.includes(attributeId)) {
    // Spell power reads the greater of INT and WIS through Intelligence's
    // rule, rather than a Ward contribution on Wisdom's old stat row.
    const spellAttribute = AttributeHeir(DEFAULT_HAND_SOURCE_ATTRIBUTE, registries);
    summaryRatings = [...ratings.filter(fact => fact.id !== 'pr'),
      ...ratingWeightFacts(registries, spellAttribute, ratingRows, ['pr'])];
  }
  let summaryFeeds = feeds;
  if (configuredCombat(context)) {
    // Configured combat deals its hand from the cards module, bypassing the
    // legacy hand-size row and its multi-point thresholds.
    const cards = configuredModule(context, 'cards');
    const handAttribute = CardsHandAttribute(cards, registries);
    summaryFeeds = feeds.filter(fact => fact.id !== 'handSize');
    if (cards && handAttribute && handAttribute === attributeId) {
      summaryFeeds.push({ id: 'handSize', points: Math.max(1, cards.handPointsPerIncrease || 1), perTier: 1 });
    }
  }
  const labels = MAIN_BENEFITS.flatMap(([id, label]) => {
    if (traditions && id === 'pr') return [];
    const feed = summaryFeeds.find((fact) => fact.id === id);
    const rating = summaryRatings.find((fact) => fact.id === id);
    if (!feed && !rating) return [];
    const points = feed ? feed.points : attributeCycle(rating.weight, 1);
    const gain = feed ? feed.perTier : points && Math.round(points * rating.weight * 100) / 100;
    const multiplier = Number.isFinite(rating?.multiplier) ? rating.multiplier : 1;
    return points === 1 && gain * multiplier >= 1 ? [label] : [];
  });
  if (magic?.perPoint) labels.push(magic.label);
  return labels.join(' · ');
}

/**
 * One attribute-card model for every authored attribute.
 *
 * `attributes` may be an in-progress allocation, so this door deliberately
 * does not require a valid run. The optional projection only supplies a
 * class-specific fallback for a rule whose gain is resolved at projection
 * time; every authored label, sentence, rule and equipment gate still comes
 * from its owning registry row.
 */
export function attributeCardModels(registries, attributes, { projection = null, equipmentProfiles = null, hand = null, gainContext = null } = {}) {
  const context = gainContext?.run || { gameProfile: registries.gameProfile, combatExpansionVersion: 2 };
  const traditions = SpellTraditionsActive(context);
  const rules = ((registries.derivedStatRules || {}).rules) || {};
  const defaults = ((registries.derivedStatRules || {}).defaults) || {};
  const presentation = ((registries.derivedStatRules || {}).presentation) || {};
  const projected = new Map(((projection && projection.derived) || []).map((row) => [row.id, row]));
  // A RUN'S HAND ROWS ITS SNAPSHOT NEVER HAD (born before ruleset 7) are its
  // retired hand groups restated as rows; any other row a run's projection
  // lacks is not the run's, so its card does not name it (Codex, #1296).
  // THE HAND A FIGHT DEALS, when the caller has it (`hand`: a fight's own
  // snapshot mid-combat, or `runHandRules` for the next fight — #1318): its
  // three rows are the ones a card must state, over the projection's.
  const handRows = hand
    ? Object.fromEntries(HAND_STAT_IDS.map((id) => { try { return [id, handRow(hand, id)]; } catch { return [id, null]; } }))
    : ((projection && projection.handRows) || {});
  for (const [id, row] of Object.entries(handRows)) {
    if (row) {
      projected.set(id, { weights: Object.fromEntries(ruleWeights(row)), pointsPerIncrease: Number.isFinite(row.pointsPerIncrease) ? row.pointsPerIncrease : 1, gain: 1, max: row.max });
    }
  }
  const cardsModule = configuredModule(context, 'cards');
  if (cardsModule) {
    const handAttribute = CardsHandAttribute(cardsModule, registries);
    for (const id of HAND_STAT_IDS) projected.set(id, {
      weights: handAttribute ? { [handAttribute]: 1 } : {},
      pointsPerIncrease: Math.max(1, cardsModule.handPointsPerIncrease || 1), gain: 1,
    });
  }
  // A RUN BORN BEFORE RULESET 7 HAS TWO POISES: with ratings on it fights by
  // its rating formula's Poise, not its pool row, so that is the one its cards
  // name (Codex, #1296). Since ruleset 7 they are one row, listed as a feed.
  const legacyPoise = !!projection?.ratingRows && !isStatRowRuleset(projection.rulesetVersion)
    && !!registries.balance?.combatRatings?.enabled;
  const ratingIds = (legacyPoise ? [...RATING_ROWS, 'poise'] : RATING_ROWS)
    .filter(id => (id !== 'ward' || !fixCoreWardDisabled(context)) && (!traditions || id !== 'pr'));
  return orderedAttributes(registries).map((authored) => {
    const def = { ...authored, value: attributes?.[authored.id] };
    // WHAT THIS ATTRIBUTE FEEDS, as facts before prose. Derived once here so
    // the fold's line and the face's summary are the same numbers — the rules
    // are `registries.derivedStatRules`, the run's own derivation.
    const feedFacts = Object.entries(rules)
      .filter(([id]) => !FEED_EXCLUDED.has(id) && !(legacyPoise && id === 'poise'))
      .filter(([id]) => !projection || projected.has(id))
      // SINCE RULESET 6 A ROW NAMES ITS ATTRIBUTES AS WEIGHTS, so "what this
      // attribute feeds" is every row that puts a non-zero weight on it — a row
      // may now feed two attributes and appear on both cards, which the single
      // `sourceStat` this filter used to read could never express.
      // THE RUN'S WEIGHTS DECIDE WHICH CARD A STAT IS ON, not the live table:
      // a player who moves HP from Constitution to Strength in Settings after
      // starting a run still has a climb whose HP scales with Constitution
      // (Codex, #1253). The authored row answers only when there is no run.
      .filter(([id, rule]) => (projected.get(id)?.weights
        ? Object.entries(projected.get(id).weights).filter(([, weight]) => weight > 0)
        : ruleWeights({ ...defaults, ...rule })).some(([attrId]) => attrId === def.id))
      .sort((a, b) => (presentation[a[0]].order || 0) - (presentation[b[0]].order || 0))
      .map(([id, rule]) => {
        // THE RUN'S RULE, NOT THE TABLE'S. A run carries the derived-stat rows
        // it was BORN under — a settings override tunes the live table while a
        // climb in progress keeps its own snapshot — so the authored row can
        // say one thing while the character on screen was priced by another.
        // The projection is the run's own derivation; reading the authored row
        // here is the copy-that-nothing-syncs the card exists to avoid (Law 1
        // clause 2). The authored row answers only when there is no run.
        const row = projected.get(id);
        const weight = Number.isFinite(row?.weights?.[def.id]) ? row.weights[def.id]
          : ruleWeights({ ...defaults, ...rule }).find(([attrId]) => attrId === def.id)?.[1];
        const perIncrease = Number.isFinite(row?.pointsPerIncrease) ? row.pointsPerIncrease : 1;
        const gain = Number.isFinite(row?.gain) ? row.gain : 1;
        if (!Number.isFinite(weight) || weight <= 0) return { id, label: presentation[id].label, perTier: null, points: 1 };
        // WHAT MY POINTS BUY, said as the CADENCE THE FLOORS ACTUALLY PAY. A
        // weight of 4 is "+4 every 1 point"; a weight of 0.2 is "+1 every 5
        // points", never "+0.2 per point" — the term is floored, so a fifth of
        // a point is nothing until five arrive. An average rate would lie the
        // same way whenever the steps are uneven: under a divisor of 3 a weight
        // of 4 pays +1, +1, +2 across three points, so the card says "+4
        // every 3 points" rather than "+1.33 every 1" (Codex, #1253). The
        // cycle is the fewest points after which every floor lands exactly;
        // a rule with no such cycle short enough to read says it scales.
        const cycle = attributeCycle(weight, perIncrease);
        // A ROW'S CAP IS PART OF ITS FACT (#1294: a Starseer at base 5 has one
        // card of room before the cap of 6). Since ruleset 7 every row may
        // carry a Max, so every bounded fact says where its points stop paying
        // (Codex, #1296) — a weight with no exact cycle included (Codex,
        // #1321): the run's own row, or the table's when there is none.
        // A run saved under ruleset 1–6 states its bound as the retired
        // `cap`, which prices exactly as a Max (Codex, #1321).
        const source = row || rule;
        const bound = Number.isFinite(source.max) ? source.max : source.cap;
        const cap = Number.isFinite(bound) ? bound : null;
        if (cycle === null) return { id, label: presentation[id].label, perTier: null, points: 1, cap };
        return { id, label: presentation[id].label, perTier: Math.round((cycle * weight / perIncrease) * gain * 100) / 100, points: cycle, cap };
      });
    const unlocks = unlockLines(registries, def.id);
    const ratingFacts = ratingWeightFacts(registries, def.id, projection?.ratingRows || null, ratingIds, traditions);
    const scaling = ratingFacts.map(({ line }) => line);
    const magic = spellBenefitFacts(registries, def.id, context);
    if (magic) {
      scaling.push(magic.description, magic.line);
      scaling.push('Shared elemental spells use the higher of Intelligence and Wisdom, never their sum.');
    }
    const feeds = feedFacts.map(({ label, perTier, points, cap }) => (Number.isFinite(perTier)
      ? `${label} +${perTier} every ${points} ${points === 1 ? 'point' : 'points'}${cap !== null && cap !== undefined ? ` (at most ${cap})` : ''}`
      : `${label} scales with ${def.label}${cap !== null && cap !== undefined ? ` (at most ${cap})` : ''}`));
    // The FACE says what a point buys (Constantine, 2026-09-04: "stats show
    // flavor text instead of useful information"). The flavour is still the
    // fold's opening sentence — it is colour, and colour is not what a player
    // choosing where to spend a level needs on the row itself.
    // Each fact carries its OWN cadence, because they differ: HP every point
    // and Stamina every five in the same row would read as one rate if the
    // divisor sat at the end. `per N pts`, not `/N`, because a label may
    // already hold a slash ("Actions / turn") and two would read as one rate.
    const cadence = (points) => (points === 1 ? 'per pt' : `per ${points} pts`);
    // The hand is three rows of the same table (ruleset 7), the class's own
    // opening hand among them, so it is listed like every other feed.
    const faceFacts = feedFacts
      .filter(({ perTier }) => Number.isFinite(perTier))
      .map(({ label, perTier, points, cap }) => `+${perTier} ${label} ${cadence(points)}${cap !== null && cap !== undefined ? ` (max ${cap})` : ''}`);
    // A row that only "scales" (no exact cycle) still says its cap on the face.
    const scalingCaps = feedFacts
      .filter(({ perTier, cap }) => !Number.isFinite(perTier) && cap !== null && cap !== undefined)
      .map(({ label, cap }) => `${label} scales (max ${cap})`);
    // A capped rating always reaches the face: its points stop paying at the
    // cap, which the other feeds never say (Codex, #1321).
    const scalingFacts = (faceFacts.length ? ratingFacts.filter(({ cap }) => cap !== null) : ratingFacts).map(({ summary }) => summary);
    const stated = [...faceFacts, ...scalingCaps, ...scalingFacts];
    const faceSummary = stated.length ? stated.join(' · ') : foldedSummary(def.sense);
    const lines = [...feeds, ...scaling, ...unlocks];
    // WHAT ONE MORE POINT BUYS, from the live formulas (model/attributePointPreview.js):
    // `gains` is every non-zero gain, largest first; `mainGain` the one a level-up row shows.
    // Only a caller holding a run (`gainContext: { run, settings }`) can price a point.
    const gains = gainContext?.run ? sortedAttributeGains(attributePointGains(registries, gainContext.run, def.id, { settings: gainContext.settings || {} })) : [];
    return {
      id: def.id,
      key: `attribute:${def.id}`,
      kind: 'attribute',
      disclosure: def.disclosure,
      gains,
      mainGain: gains[0] || null,
      face: { label: def.shortLabel, summary: faceSummary,
        mainSummary: mainBenefitSummary(registries, def.id, feedFacts, ratingFacts,
          context, projection?.ratingRows || null, magic), value: def.value },
      reveal: {
        title: def.label,
        sense: AttributeSenseLine(def, registries),
        lines: lines.length ? lines : ['Nothing reads it yet.'],
        flavour: foldedSummary(def.sense),
        receipt: '',
      },
    };
  });
}

function derivedEntries(projection) {
  return projection.derived.map((row) => ({
    id: row.id,
    key: `derived:${row.id}`,
    kind: 'derived',
    disclosure: row.disclosure,
    face: { label: row.faceLabel, value: row.value },
    reveal: {
      title: row.label,
      sense: row.sense,
      lines: [],
      // THE RECEIPT TIER, and it is the projection's own string — the
      // arithmetic keeps its single home (Law 1 clause 2).
      receipt: row.formula,
    },
  }));
}

/**
 * creationBrief(registries, run) → { stats, armaments, faces, reveals }
 *
 * `stats` and `armaments` are every entry in authored order; `faces` and
 * `reveals` are the same entries split by their own `disclosure` field — the
 * split is READ, never decided here, and no caller may filter by id.
 */
export function creationBrief(registries, run) {
  const projection = statProjection(registries, run);
  const stats = [...attributeCardModels(registries, run.attributes, {
    projection,
    equipmentProfiles: run.equipmentProfileRuleSnapshot?.profiles,
    gainContext: { run },
  }), ...derivedEntries(projection)];
  const relic = relicEntry(registries, run);
  // The kit relic (plan phase 5a) rides beside the starting relic; the brief says so.
  const kitRelic = relicEntry(registries, run, registries.classes.get(run.class).kitRelic);
  const armaments = [...armamentEntries(registries, run), ...(relic ? [relic] : []), ...(kitRelic && kitRelic.id !== (relic && relic.id) ? [kitRelic] : [])];
  const split = splitByDisclosure(stats);
  return {
    classId: run.class,
    stats,
    armaments,
    faces: split.face,
    reveals: split.reveal,
  };
}
