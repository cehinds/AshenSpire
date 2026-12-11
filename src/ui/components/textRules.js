// Per-section text rules (art.json, balanceIllustratedCard.textRules): typography for the keyword
// line, the effect, the reminder, the title and so on. A blank field inherits; a rule naming a
// section and a card type beats a section-only rule, and either beats global.
import { balance } from '../../content/balance.js';
import { CardWordingSettings } from '../../model/cardTextGrammar.js';
import { FillTemplate } from '../../model/textTemplate.js';
import { FillMissing } from '../../model/fillMissing.js';
import { PlaceParts } from './partPlacement.js';
import { AutoScaleOf, CardWidthsOfSize } from '../../model/textSize.js';
import { ScaleOfSize } from '../../model/textSize.js';
import { CurrentTextBox } from './rulesTextBox.js';

const SHIPPED = balance.illustratedCard.textRules;
const NOTHING = '';
const NONE = 0;
const NEUTRAL = 1;
const FIRST_RANK = 1;
const TYPE_BONUS = FIRST_RANK;
const ID_BONUS = TYPE_BONUS + FIRST_RANK;

// Studio sets this while it previews unsaved rules; null means the shipped rules.
let previewRules = null;

/** Studio hands in the rules it is editing, or null to go back to the game's. */
export function SetTextRulesPreview(textRules)
{
  previewRules = textRules
    ? FillMissing(SHIPPED, textRules)
    : null;
}

/** The rules in force: the ones Studio is previewing, else the game's. */
export function RulesInForce()
{
  return previewRules || SHIPPED;
}

function isBlank(value, inherit)
{
  return value === NOTHING
    || value === null
    || value === undefined
    || Object.values(inherit).includes(value);
}

function targetsOf(rule, textRules)
{
  const names = textRules.targets;

  return {
    sections: rule.targets?.[names.sections] ?? [],
    cardTypes: rule.targets?.[names.cardTypes] ?? [],
    cardIds: rule.targets?.[names.cardIds] ?? [],
  };
}

// A rule matches a section; naming card types or card ids narrows it, and the rank is its
// specificity: a card id beats a card type, which beats a section.
function rankOf(rule, section, context, textRules)
{
  const targets = targetsOf(rule, textRules);
  if (!targets.sections.includes(section))
  {
    return 0;
  }
  const typeMiss = targets.cardTypes.length && !targets.cardTypes.includes(context.cardType);
  const idMiss = targets.cardIds.length && !targets.cardIds.includes(context.cardId);
  if (typeMiss || idMiss)
  {
    return 0;
  }

  return FIRST_RANK
    + (targets.cardTypes.length ? TYPE_BONUS : 0)
    + (targets.cardIds.length ? ID_BONUS : 0);
}

// Older Card wording keys, read as a rule of their own that sits below every explicit one.
function legacyFields(section, textRules, wording)
{
  const found = textRules.legacy
    .filter((entry) => entry.section === section)
    .map((entry) =>
    {
      const raw = wording?.[entry.from]?.[entry.key];
      const value = entry.words?.[raw] ?? raw;

      return [entry.field, value];
    });

  return Object.fromEntries(found.filter(([, value]) => value !== undefined));
}

// A layer that sets one of a pair of exclusive fields (a size multiple or a size) clears the other.
function clearRivals(base, set, exclusive)
{
  const cleared = { ...base };
  exclusive.forEach((group) =>
  {
    const winner = group.find((name) => name in set);
    group.filter((name) => winner && name !== winner).forEach((name) =>
    {
      cleared[name] = NOTHING;
    });
  });

  return cleared;
}

function overlay(base, layer, inherit, exclusive = [])
{
  const set = Object.fromEntries(
    Object.entries(layer).filter(([, value]) => !isBlank(value, inherit)),
  );

  return {
    ...clearRivals(base, set, exclusive),
    ...set,
  };
}

/**
 * The rules that apply to one section of one card type, least specific first.
 * @param {string} section A section id from textRules.sections.
 * @param {string} cardType A card type id, or blank when unknown.
 * @param {object} textRules The rules.
 * @returns {object[]} The matching rules; among equals the one lower in the list comes later.
 */
export function MatchingRules(section, cardType, textRules = RulesInForce(), cardId = NOTHING)
{
  const context = { cardType, cardId };

  return textRules.rules
    .map((rule, index) => ({ rule, index, rank: rankOf(rule, section, context, textRules) }))
    .filter((entry) => entry.rank > 0)
    .sort((first, second) => first.rank - second.rank || first.index - second.index)
    .map((entry) => entry.rule);
}

/**
 * The fields in force for one section of one card type.
 * @param {string} section A section id from textRules.sections.
 * @param {string} cardType A card type id, or blank when unknown.
 * @param {object} textRules The rules (global, rules, legacy, inherit).
 * @param {object} wording The card wording, for the older keys.
 * @returns {object} Field name to value, global first, then the older keys, then each matching
 *   rule from least to most specific; a blank field never overrides.
 */
export function ResolveTextRule(
  section,
  cardType,
  textRules = RulesInForce(),
  wording = null,
  cardId = NOTHING,
)
{
  const { inherit } = textRules;
  const exclusive = textRules.exclusive ?? [];
  const matching = MatchingRules(section, cardType, textRules, cardId);
  const legacyLayer = legacyFields(section, textRules, wording);
  const legacy = overlay(textRules.global, legacyLayer, inherit, exclusive);

  return matching.reduce((fields, entry) => overlay(fields, entry, inherit, exclusive), legacy);
}

function activeSections(textRules)
{
  return textRules.sections.filter((section) => section.active);
}

// What each element's style held before a rule wrote it, so a removed rule puts it back.
const originals = new WeakMap();

function restoreStyles(element)
{
  const kept = originals.get(element) ?? {};

  for (const [name, value] of Object.entries(kept))
  {
    element.style[name] = value;
  }
  originals.delete(element);
}

function setStyles(element, styles)
{
  const kept = originals.get(element) ?? {};

  for (const [name, value] of Object.entries(styles))
  {
    kept[name] ??= element.style[name];
    element.style[name] = value;
  }
  originals.set(element, kept);
}

function familyCss(id, textRules)
{
  const family = textRules.options.fontFamilies.find((entry) => entry.id === id);

  return family?.css ?? id;
}

// The style each field writes for its value (a family id, a choice word, a number).
// A size is written as a multiple of the element's text layer, so a fit that shrinks the layer
// shrinks it too and an unshrunk one shows exactly the size set.
function sizeMultiple(value, textRules, element)
{
  const { sizeUnits } = textRules;
  const layer = element.closest?.(sizeUnits.baseSelector);
  const base = Number(layer?.dataset?.[sizeUnits.baseKey]);

  return base > NONE
    ? ScaleOfSize(value, sizeUnits, base)
    : NEUTRAL;
}

function styleFor(name, value, textRules, element)
{
  const field = textRules.fields[name];
  const choice = field.choices?.[value];
  const shown = field.size
    ? sizeMultiple(value, textRules, element)
    : value;
  const written = name === textRules.familyField
    ? familyCss(value, textRules)
    : choice ?? shown;
  const text = field.template
    ? FillTemplate(field.template, { value: written })
    : String(written) + (field.unit ?? NOTHING);

  return {
    [field.css]: text,
    ...(field.alsoCss?.[value] ?? {}),
  };
}

/**
 * Whether one text section's size follows its box: the section's rules' fit.autoScale over the
 * box's, a blank one inheriting.
 */
export function AutoScaleFor(
  section,
  cardType,
  cardId = NOTHING,
  textBox = CurrentTextBox(),
  textRules = RulesInForce(),
)
{
  const { fit } = textRules;
  const setting = MatchingRules(section, cardType, textRules, cardId)
    .map((rule) => rule[fit.key]?.autoScale)
    .filter((value) => !isBlank(value, textRules.inherit))
    .at(-1);

  return AutoScaleOf({
    ...textBox,
    ...(setting === undefined
      ? {}
      : { autoScale: setting }),
  });
}

// A line set not to auto scale keeps its own size, in card widths, so the box's fit leaves it be.
function writeFixedSize(element, fields, section, textRules, identity)
{
  if (!section.scalesSize)
  {
    return;
  }
  const follows = AutoScaleFor(section.id, identity.cardType, identity.cardId, undefined, textRules);
  if (follows)
  {
    return;
  }
  const { sizeUnits } = textRules;
  const layer = element.closest?.(sizeUnits.baseSelector);
  const authored = Number(layer?.dataset?.[sizeUnits.baseKey]);
  const size = isBlank(fields.sizePt, textRules.inherit)
    ? authored / sizeUnits.units[sizeUnits.unit].pxPer
    : fields.sizePt;
  if (!(size > NONE))
  {
    return;
  }
  const cqw = CardWidthsOfSize(size, sizeUnits);
  setStyles(element, { [textRules.sizeStyle]: FillTemplate(sizeUnits.fixedTemplate, { value: cqw }) });
}

function writeStyles(element, fields, section, textRules)
{
  for (const [name, value] of Object.entries(fields))
  {
    const field = textRules.fields[name];
    if (!field?.css || isBlank(value, textRules.inherit))
    {
      continue;
    }
    if (field.css === textRules.sizeStyle && !section.scalesSize)
    {
      continue;
    }
    setStyles(element, styleFor(name, value, textRules, element));
  }
}

// Each rules text element with the parts inside it that a section's rule reached, in order.
function collectParts(face, textRules, wording, identity)
{
  const placement = textRules.placement ?? SHIPPED.placement;
  const byText = new Map();
  for (const section of activeSections(textRules))
  {
    const fields = ResolveTextRule(section.id, identity.cardType, textRules, wording, identity.cardId);
    face.querySelectorAll(section.selector).forEach((element) =>
    {
      restoreStyles(element);
      writeStyles(element, fields, section, textRules);
      writeFixedSize(element, fields, section, textRules, identity);
      const text = element.closest?.(placement.textSelector);
      if (text && text !== element)
      {
        const parts = byText.get(text) ?? [];
        parts.push({
          element,
          anchor: fields[placement.field],
          section: section.id,
        });
        byText.set(text, parts);
      }
    });
  }

  return byText;
}

/** Writes each section's resolved typography onto its elements on one card face. */
export function ApplyTextRules(face, textRules = RulesInForce(), wording = CardWordingSettings())
{
  const identity = {
    cardType: face.dataset.cardType ?? NOTHING,
    cardId: face.dataset.cardId ?? NOTHING,
  };
  const byText = collectParts(face, textRules, wording, identity);

  byText.forEach((parts, text) =>
  {
    PlaceParts(
      text,
      parts,
      textRules.placement ?? SHIPPED.placement,
      setStyles,
      textRules.flow ?? SHIPPED.flow,
    );
  });
}

/** One string that changes whenever a rule, or an older key it reads, does. */
export function TextRulesSignature(wording = CardWordingSettings())
{
  const rules = RulesInForce();
  const older = rules.legacy.map((entry) => wording?.[entry.from]?.[entry.key]);

  return JSON.stringify([rules, older]);
}
