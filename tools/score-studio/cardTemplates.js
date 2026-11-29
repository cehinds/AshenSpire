// Card templates (SS-004): a card's mechanics saved under a name, and new cards started from them.
// Pure data helpers with no DOM or Studio state; every result is a deep copy, never a shared array.

import {
  StudioCardTemplatesKind,
  StudioSaveFileNames,
  StudioSaveFiles,
  StudioSaveFormatVersion,
} from './studioSaveFiles.js';

export const CARD_TEMPLATES_SAVE_NAME = StudioSaveFileNames.Templates;
export const CARD_TEMPLATES_KIND = StudioCardTemplatesKind;
export const CARD_TEMPLATES_FORMAT_VERSION = StudioSaveFormatVersion;
export const CARD_TEMPLATES_PATH = StudioSaveFiles[CARD_TEMPLATES_SAVE_NAME].path;
export const CARD_TEMPLATES_FILE_NAME = 'templates.json';
export const TEMPLATE_NAME_LIMIT = 60;
export const TEMPLATE_ID_PREFIX = 'template.';
export const TEMPLATE_NAME_MISSING = 'Give the template a name.';
export const TEMPLATE_NAME_TOO_LONG = `Keep the name to ${TEMPLATE_NAME_LIMIT} characters.`;
export const TEMPLATE_GONE = 'That template no longer exists.';

const FRESH_CARD_ID_PREFIX = 'custom.card_';
const FRESH_CARD_ID_SUFFIX = '_new';
const FALLBACK_SLUG = 'template';
const SLUG_LIMIT = 40;
const ID_BASE = 36;
const FIRST_DUPLICATE_NUMBER = 2;
const TEMPLATE_ID_PATTERN = /^template\.[a-z0-9][a-z0-9-]*$/;
const STRING_TYPE = 'string';
const OBJECT_TYPE = 'object';

// The card fields a template keeps: type, targets, school, costs, effects, tags, keywords and
// rarity. Everything else is dropped.
export const TEMPLATE_CARD_FIELDS = Object.freeze([
  'type',
  'rarity',
  'cost',
  'staminaCost',
  'manaCost',
  'costRule',
  'damageSchool',
  'magicShare',
  'effects',
  'tags',
  'keywords',
]);

// Card types in the order the picker and the list group them.
export const TEMPLATE_TYPE_ORDER = Object.freeze([
  'attack',
  'strike',
  'skill',
  'guard',
  'power',
  'curse',
  'status',
]);

// What a card made from a template takes for the fields a template drops (New card's defaults).
const NEW_CARD_DEFAULTS = Object.freeze({
  name: 'New card',
  class: 'colorless',
  rarity: 'common',
  type: 'skill',
  cost: 1,
  staminaCost: 1,
  manaCost: 0,
  costRule: 'fixed',
  damageSchool: 'physical',
});

export const DEFAULT_TEMPLATE_TYPE = NEW_CARD_DEFAULTS.type;

const clone = value => structuredClone(value);
const nameKey = name => String(name ?? '').trim().toLowerCase();
const isPlainObject = value =>
  Boolean(value) && typeof value === OBJECT_TYPE && !Array.isArray(value);

function slugOf(name)
{
  const slug = String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_LIMIT)
    .replace(/-+$/, '');
  return slug || FALLBACK_SLUG;
}

function buildTemplate(card, name, existing, { templates, artLayerIds, now })
{
  const fields = TemplateCardFields(card);
  const id = existing
    ? existing.id
    : TemplateIdFor(name, templates);
  const createdAt = existing
    ? existing.createdAt
    : now;
  return {
    id,
    name,
    cardType: String(fields.type || DEFAULT_TEMPLATE_TYPE),
    createdAt,
    card: fields,
    artLayerIds: [...new Set((artLayerIds || []).map(String))],
  };
}

function listWithTemplate(templates, template, existing)
{
  const list = templates || [];
  if (!existing)
  {
    return [
      ...list.map(clone),
      template,
    ];
  }
  return list.map(entry =>
  {
    return entry.id === existing.id
      ? template
      : clone(entry);
  });
}

function typeRank(type)
{
  const index = TEMPLATE_TYPE_ORDER.indexOf(type);
  return index < 0
    ? TEMPLATE_TYPE_ORDER.length
    : index;
}

function compareGroupTypes([leftType], [rightType])
{
  return typeRank(leftType) - typeRank(rightType) || leftType.localeCompare(rightType);
}

function compareTemplateNames(left, right)
{
  return left.name.localeCompare(right.name);
}

function isOptionalTextList(value)
{
  if (value === undefined)
  {
    return true;
  }
  return Array.isArray(value) && value.every(id => typeof id === STRING_TYPE);
}

// The problem with an entry that already has a name text; the caller adds the entry's label.
function templateFieldProblem(entry, checkCard)
{
  const nameProblem = TemplateNameProblem(entry.name);
  if (nameProblem)
  {
    return nameProblem;
  }
  if (typeof entry.id !== STRING_TYPE || !TEMPLATE_ID_PATTERN.test(entry.id))
  {
    return `"id" must look like "${TEMPLATE_ID_PREFIX}<name>".`;
  }
  if (!isPlainObject(entry.card))
  {
    return '"card" must be an object.';
  }
  if (typeof entry.card.type !== STRING_TYPE || !entry.card.type)
  {
    return 'the card needs a "type".';
  }
  if (!isOptionalTextList(entry.artLayerIds))
  {
    return '"artLayerIds" must be a list of text.';
  }
  if (entry.createdAt !== undefined && typeof entry.createdAt !== STRING_TYPE)
  {
    return '"createdAt" must be text.';
  }
  return checkCard
    ? checkCard(TemplateCardFields(entry.card))
    : '';
}

function templateProblem(entry, index, checkCard)
{
  const label = `Template ${index + 1}`;
  if (!isPlainObject(entry))
  {
    return `${label} must be an object.`;
  }
  if (typeof entry.name !== STRING_TYPE)
  {
    return `${label} needs a "name" text.`;
  }
  const trimmedName = entry.name.trim();
  const named = trimmedName
    ? `${label} ("${trimmedName}")`
    : label;
  const problem = templateFieldProblem(entry, checkCard);
  return problem
    ? `${named}: ${problem}`
    : '';
}

function parsedFileData(raw)
{
  if (typeof raw !== STRING_TYPE)
  {
    return { data: raw };
  }
  try
  {
    return { data: JSON.parse(raw) };
  }
  catch (error)
  {
    return { problem: `Not valid JSON: ${error.message}` };
  }
}

function fileHeaderProblem(data)
{
  if (!isPlainObject(data))
  {
    return 'The file must be one JSON object.';
  }
  if (data.kind !== CARD_TEMPLATES_KIND)
  {
    return `Not a card templates file: "kind" must be "${CARD_TEMPLATES_KIND}".`;
  }
  if (data.formatVersion !== CARD_TEMPLATES_FORMAT_VERSION)
  {
    const found = JSON.stringify(data.formatVersion);
    return `Format version ${found} is not supported; `
      + `expected ${CARD_TEMPLATES_FORMAT_VERSION}.`;
  }
  if (!Array.isArray(data.templates))
  {
    return '"templates" must be a list.';
  }
  return '';
}

function duplicateProblem(entry, index, ids, names)
{
  if (ids.has(entry.id))
  {
    return `Template ${index + 1}: the id "${entry.id}" is used twice.`;
  }
  if (names.has(nameKey(entry.name)))
  {
    return `Template ${index + 1}: the name "${entry.name.trim()}" is used twice.`;
  }
  return '';
}

function templateListProblem(entries, checkCard)
{
  const ids = new Set();
  const names = new Set();
  for (const [index, entry] of entries.entries())
  {
    const problem = templateProblem(entry, index, checkCard)
      || duplicateProblem(entry, index, ids, names);
    if (problem)
    {
      return problem;
    }
    ids.add(entry.id);
    names.add(nameKey(entry.name));
  }
  return '';
}

function keptTemplate(entry)
{
  const card = TemplateCardFields(entry.card);
  const createdAt = typeof entry.createdAt === STRING_TYPE
    ? entry.createdAt
    : '';
  return {
    id: entry.id,
    name: entry.name.trim(),
    cardType: card.type,
    createdAt,
    card,
    artLayerIds: [...new Set(entry.artLayerIds || [])],
  };
}

function freeName(name, usedKeys)
{
  if (!usedKeys.has(nameKey(name)))
  {
    return name;
  }
  for (let number = FIRST_DUPLICATE_NUMBER; ; number++)
  {
    const suffix = ` ${number}`;
    const base = name.slice(0, TEMPLATE_NAME_LIMIT - suffix.length).trimEnd();
    const candidate = `${base}${suffix}`;
    if (!usedKeys.has(nameKey(candidate)))
    {
      return candidate;
    }
  }
}

/** The template's copy of a card: only the kept fields, deep-cloned. */
export function TemplateCardFields(card)
{
  const kept = {};
  for (const field of TEMPLATE_CARD_FIELDS)
  {
    if (card?.[field] !== undefined)
    {
      kept[field] = clone(card[field]);
    }
  }
  return kept;
}

/** Why a template name cannot be used, or '' when it can. */
export function TemplateNameProblem(name)
{
  const trimmed = String(name ?? '').trim();
  if (!trimmed)
  {
    return TEMPLATE_NAME_MISSING;
  }
  if (trimmed.length > TEMPLATE_NAME_LIMIT)
  {
    return TEMPLATE_NAME_TOO_LONG;
  }
  return '';
}

/** The template with this name, ignoring case and outer spaces; null when the name is free. */
export function FindTemplateByName(templates, name, { exceptId = null } = {})
{
  const key = nameKey(name);
  const match = (templates || []).find(template =>
  {
    return template.id !== exceptId && nameKey(template.name) === key;
  });
  return match || null;
}

/** A `template.<slug>` id no template in `templates` (or `takenIds`) has. */
export function TemplateIdFor(name, templates = [], takenIds = [])
{
  const templateIds = (templates || []).map(template => template.id);
  const taken = new Set([
    ...templateIds,
    ...takenIds,
  ]);
  const base = `${TEMPLATE_ID_PREFIX}${slugOf(name)}`;
  let id = base;
  for (let suffix = FIRST_DUPLICATE_NUMBER; taken.has(id); suffix++)
  {
    id = `${base}-${suffix}`;
  }
  return id;
}

/** Saves `card` as a template: `{ problem }`, `{ taken }` (name used, no `replace`), or
 *  `{ templates, template, replaced }`. A replaced one keeps its id; the input never changes. */
export function SaveCardAsTemplate(templates, card, {
  name,
  artLayerIds = [],
  now = new Date().toISOString(),
  replace = false,
} = {})
{
  const problem = TemplateNameProblem(name);
  if (problem)
  {
    return { problem };
  }
  const trimmed = String(name).trim();
  const existing = FindTemplateByName(templates, trimmed);
  if (existing && !replace)
  {
    return { taken: existing };
  }
  const template = buildTemplate(card, trimmed, existing, {
    templates,
    artLayerIds,
    now,
  });
  return {
    templates: listWithTemplate(templates, template, existing),
    template: clone(template),
    replaced: Boolean(existing),
  };
}

/** Renames a template; its id and content stay. Returns `{ problem }` or `{ templates }`. */
export function RenameTemplate(templates, id, name)
{
  const problem = TemplateNameProblem(name);
  if (problem)
  {
    return { problem };
  }
  if (!(templates || []).some(template => template.id === id))
  {
    return { problem: TEMPLATE_GONE };
  }
  const trimmed = String(name).trim();
  const clash = FindTemplateByName(templates, trimmed, { exceptId: id });
  if (clash)
  {
    return { problem: `A template is already named "${clash.name}".` };
  }
  const renamed = templates.map(template =>
  {
    return template.id === id
      ? {
        ...clone(template),
        name: trimmed,
      }
      : clone(template);
  });
  return { templates: renamed };
}

/** The list without the template `id`. */
export function DeleteTemplate(templates, id)
{
  return (templates || []).filter(template => template.id !== id).map(clone);
}

/** A new card from a template: fresh id, Auto-name on, New card's defaults and a deep copy of the
 *  mechanics, with no link back. `normalize` and `textFor` come from the Studio. */
export function CardFromTemplate(template, { id, normalize = card => card, textFor = null } = {})
{
  if (!id)
  {
    throw new Error('A card from a template needs a fresh id.');
  }
  const card = {
    ...clone(NEW_CARD_DEFAULTS),
    effects: [],
    keywords: [],
    tags: [],
    ...TemplateCardFields(template?.card),
    id,
    _custom: true,
    _edited: true,
    _autoName: true,
  };
  const normalized = normalize(card) || card;
  if (textFor)
  {
    normalized.textTemplate = textFor(normalized);
  }
  return normalized;
}

/** New card's id loop: `custom.card_<time>`, lengthened until no card in `cards` has it. */
export function FreshCardId(cards, now = Date.now())
{
  const taken = new Set((cards || []).map(card => card.id));
  let id = `${FRESH_CARD_ID_PREFIX}${Number(now).toString(ID_BASE)}`;
  while (taken.has(id))
  {
    id += FRESH_CARD_ID_SUFFIX;
  }
  return id;
}

/** The layer ids a template recorded that no longer exist among `layers`. */
export function MissingArtLayerIds(template, layers)
{
  const present = new Set((layers || []).map(layer => layer.id));
  return (template?.artLayerIds || []).filter(id => !present.has(id));
}

/** Templates grouped by card type, known types first in TEMPLATE_TYPE_ORDER, then by name. */
export function GroupTemplatesByType(templates)
{
  const groups = new Map();
  for (const template of templates || [])
  {
    const type = template.cardType || template.card?.type || DEFAULT_TEMPLATE_TYPE;
    if (!groups.has(type))
    {
      groups.set(type, []);
    }
    groups.get(type).push(template);
  }
  return [...groups.entries()]
    .sort(compareGroupTypes)
    .map(([type, list]) =>
    {
      return {
        type,
        templates: [...list].sort(compareTemplateNames),
      };
    });
}

/** The file written to templates.json and used by Export and Import. */
export function TemplateFile(templates)
{
  return {
    kind: CARD_TEMPLATES_KIND,
    formatVersion: CARD_TEMPLATES_FORMAT_VERSION,
    templates: (templates || []).map(clone),
  };
}

/** Reads a templates file (text or parsed JSON), checked whole first: `{ problem }` for the first
 *  problem, or `{ templates }` with only kept card fields. `checkCard(card)` returns a problem. */
export function ParseTemplateFile(raw, { checkCard = null } = {})
{
  const parsed = parsedFileData(raw);
  if (parsed.problem)
  {
    return { problem: parsed.problem };
  }
  const data = parsed.data;
  const problem = fileHeaderProblem(data) || templateListProblem(data.templates, checkCard);
  if (problem)
  {
    return { problem };
  }
  return { templates: data.templates.map(keptTemplate) };
}

/** Adds imported templates to `existing`: each gets a fresh id, and a used name gets a number
 *  ("Heavy blow 2") cut to the name limit. Returns `{ templates, added }`; inputs stay as they are. */
export function MergeImportedTemplates(existing, imported)
{
  const next = (existing || []).map(clone);
  const usedKeys = new Set(next.map(template => nameKey(template.name)));
  const added = [];
  for (const entry of imported || [])
  {
    const name = freeName(entry.name, usedKeys);
    const template = {
      ...clone(entry),
      name,
      id: TemplateIdFor(name, next),
    };
    usedKeys.add(nameKey(name));
    next.push(template);
    added.push(clone(template));
  }
  return {
    templates: next,
    added,
  };
}
