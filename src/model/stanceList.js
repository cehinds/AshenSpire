// The approved stance list (stances.triangle.stances): the one list Studio and the game's
// Customize screen edit. The engine keys it feeds (include, beats, neutral, labels, icons, tags,
// tagIcons, tagLabels) are derived from it by StanceListEngineKeys, so the two never differ.
// Leaf: no imports.

const KIND_STANCE = 'stance';
const KIND_TAG = 'tag';
const COPY_SUFFIX = '2';
const NEWLY_ADDED_NAME = '';

// A stance entry keeps its own words and rules; an entry never reads another's.
function isEnabled(entry)
{
  return entry?.enabled !== false;
}

function stanceEntries(list)
{
  return (list || []).filter(entry => entry.kind !== KIND_TAG && isEnabled(entry));
}

// A tag entry without a maneuver cannot be given to a card, so the game never reads it.
function tagEntries(list)
{
  return (list || []).filter(entry =>
    entry.kind === KIND_TAG && isEnabled(entry) && Boolean(entry.maneuver));
}

function recordOf(entries, valueOf)
{
  const pairs = entries
    .map(entry => [
      entry.id,
      valueOf(entry),
    ])
    .filter(([, value]) => value !== undefined && value !== null);
  return Object.fromEntries(pairs);
}

const hasItems = value => Array.isArray(value) && value.length > 0;

/** The enabled stance ids, in list order: what cards and moves can play (triangle.include). */
export function EnabledStanceIds(list)
{
  return stanceEntries(list).map(entry => entry.id);
}

/** The enabled tag-kind entries' ids (counter, sweep, prepared): the tags a stance may carry. */
export function EnabledTagIds(list)
{
  return tagEntries(list).map(entry => entry.id);
}

/**
 * The flat keys the engine reads, derived from the list. Keys with no value are left out,
 * so a list without an icon for a stance gives a triangle without that icon row.
 */
export function StanceListEngineKeys(list)
{
  const stances = stanceEntries(list);
  const tags = tagEntries(list);
  const withBeats = stances.filter(entry => hasItems(entry.beats));
  return {
    include: stances.map(entry => entry.id),
    neutral: stances.filter(entry => entry.neutral).map(entry => entry.id),
    beats: recordOf(withBeats, entry => entry.beats),
    icons: recordOf(stances, entry => entry.icon),
    labels: recordOf(stances, entry => entry.name),
    tags: Object.fromEntries(tags.map(entry => [
      entry.maneuver,
      entry.id,
    ])),
    tagIcons: recordOf(tags, entry => entry.icon),
    tagLabels: recordOf(tags, entry => entry.name),
  };
}

/** The list a flat triangle block describes: how shipped data is first filled in. */
export function StanceListFromRules(rules)
{
  const include = rules.include || [];
  const tagEntriesFromRules = Object.entries(rules.tags || {}).map(([maneuver, id]) => ({
    id,
    kind: KIND_TAG,
    enabled: true,
    name: rules.tagLabels?.[id],
    icon: rules.tagIcons?.[id],
    maneuver,
  }));
  const stanceEntriesFromRules = include.map(id => ({
    id,
    kind: KIND_STANCE,
    enabled: true,
    name: rules.labels?.[id],
    icon: rules.icons?.[id],
    neutral: (rules.neutral || []).includes(id),
    beats: rules.beats?.[id] || [],
  }));
  return [
    ...stanceEntriesFromRules,
    ...tagEntriesFromRules,
  ];
}

/** An id not yet in the list: the wanted id, then wanted2, wanted3... */
export function UniqueStanceId(list, wanted)
{
  const taken = new Set(list.map(entry => entry.id));
  let candidate = wanted;
  let count = Number(COPY_SUFFIX);
  while (taken.has(candidate))
  {
    candidate = `${wanted}${count}`;
    count += 1;
  }
  return candidate;
}

/** A copy of one entry right after it, with a fresh id and no maneuver of its own. */
export function DuplicateStance(list, id, copyNameWord)
{
  const index = list.findIndex(entry => entry.id === id);
  if (index < 0)
  {
    return list;
  }
  const source = list[index];
  const copy = {
    ...structuredClone(source),
    id: UniqueStanceId(list, source.id),
    name: `${source.name || source.id} ${copyNameWord}`.trim(),
  };
  delete copy.maneuver;
  // A copied tag has no maneuver yet, so it stays off until one is set.
  copy.enabled = copy.kind === KIND_TAG
    ? false
    : copy.enabled;
  return [
    ...list.slice(0, index + 1),
    copy,
    ...list.slice(index + 1),
  ];
}

/** The list without the entries named by `ids`. */
export function RemoveStances(list, ids)
{
  return list.filter(entry => !ids.includes(entry.id));
}

/** The list with every entry named by `ids` switched on or off. */
export function SetStancesEnabled(list, ids, enabled)
{
  return list.map(entry => ids.includes(entry.id)
    ? { ...entry, enabled }
    : entry);
}

/**
 * Bonus rows (stance weights) copied from one row to others: every number the source row holds
 * replaces the target's, other target keys stay. `rows` is stanceBenefits, keyed by bonus key.
 */
export function CopyBonusRow(rows, sourceKey, targetKeys)
{
  const source = rows[sourceKey];
  if (!source)
  {
    return rows;
  }
  const copied = { ...rows };
  for (const targetKey of targetKeys)
  {
    copied[targetKey] = {
      ...(rows[targetKey] || {}),
      ...structuredClone(source),
    };
  }
  return copied;
}

/** Problems that stop a save, as { id, code } rows; the caller words them. */
export function StanceListProblems(list)
{
  const problems = [];
  const ids = list.map(entry => entry.id);
  if (!stanceEntries(list).length)
  {
    problems.push({ code: 'noneEnabled' });
  }
  for (const id of new Set(ids.filter((id, index) => ids.indexOf(id) !== index)))
  {
    problems.push({ code: 'duplicateId', id });
  }
  for (const entry of list.filter(candidate => !candidate.id))
  {
    problems.push({ code: 'missingId', id: entry.name || NEWLY_ADDED_NAME });
  }
  return problems;
}

function referenceProblems(triangle)
{
  const stanceIds = EnabledStanceIds(triangle.stances);
  const tagRows = (triangle.stances || []).filter(entry => entry.kind === KIND_TAG);
  const tagIds = tagRows.map(entry => entry.id);
  const problems = [];
  for (const [family, stance] of Object.entries(triangle.reads || {}))
  {
    if (!stanceIds.includes(stance))
    {
      problems.push({ code: 'unknownReadStance', id: family, stance });
    }
  }
  for (const [category, row] of Object.entries(triangle.predictionStances || {}))
  {
    if (!stanceIds.includes(row?.stance))
    {
      problems.push({ code: 'unknownPredictionStance', id: category, stance: row?.stance });
    }
    if (row?.tag && !tagIds.includes(row.tag))
    {
      problems.push({ code: 'unknownPredictionTag', id: category, stance: row.tag });
    }
  }
  return problems;
}

/** Every problem in a triangle block: the list's own, then reads and predictionStances ids. */
export function StanceRulesProblems(triangle)
{
  return [
    ...StanceListProblems(triangle.stances || []),
    ...referenceProblems(triangle),
  ];
}

const PAIR_SEPARATOR = '>';

function replaceIdInList(items, oldId, newId)
{
  if (!Array.isArray(items))
  {
    return items;
  }
  return [...new Set(items.map(item => item === oldId
    ? newId
    : item))];
}

function replaceIdInMapValues(record, oldId, newId)
{
  if (!record || typeof record !== 'object')
  {
    return record;
  }
  const updated = {};
  for (const [key, value] of Object.entries(record))
  {
    updated[key] = value === oldId
      ? newId
      : value;
  }
  return updated;
}

function renameOutcomeMap(record, oldId, newId)
{
  if (!record || typeof record !== 'object')
  {
    return record;
  }
  const updated = {};
  for (const [pair, value] of Object.entries(record))
  {
    const [winner, loser] = pair.split(PAIR_SEPARATOR);
    const nextPair = loser === undefined
      ? pair
      : `${winner === oldId ? newId : winner}${PAIR_SEPARATOR}${loser === oldId ? newId : loser}`;
    updated[nextPair] = value;
  }
  return updated;
}

function renameOutcomes(outcomes, oldId, newId)
{
  if (!outcomes || typeof outcomes !== 'object')
  {
    return outcomes;
  }
  const updated = {};
  for (const [key, value] of Object.entries(outcomes))
  {
    updated[key] = renameOutcomeMap(value, oldId, newId);
  }
  return updated;
}

function renamePredictions(predictions, oldId, newId)
{
  if (!predictions || typeof predictions !== 'object')
  {
    return predictions;
  }
  const updated = {};
  for (const [category, row] of Object.entries(predictions))
  {
    if (!row || typeof row !== 'object')
    {
      updated[category] = row;
      continue;
    }
    updated[category] = {
      ...row,
      ...(row.stance === oldId ? { stance: newId } : {}),
      ...(row.tag === oldId ? { tag: newId } : {}),
    };
  }
  return updated;
}

/**
 * Switches one entry between `stance` and `tag`, cleaning stale kind-specific fields and
 * pruning any beats reference to an entry that became a tag.
 */
export function SwitchStanceKind(list, id, nextKind)
{
  return (list || []).map(entry =>
  {
    if (entry.id !== id)
    {
      return nextKind === KIND_TAG && Array.isArray(entry.beats)
        ? {
          ...entry,
          beats: entry.beats.filter(target => target !== id),
        }
        : entry;
    }
    const copy = structuredClone(entry);
    copy.kind = nextKind;
    if (nextKind === KIND_TAG)
    {
      delete copy.neutral;
      delete copy.beats;
      copy.maneuver = copy.maneuver || copy.id;
    }
    else
    {
      delete copy.maneuver;
      copy.neutral = Boolean(copy.neutral);
      copy.beats = Array.isArray(copy.beats)
        ? copy.beats
        : [];
    }
    return copy;
  });
}

/**
 * Renames one stance/tag id across the entire triangle block (stances, beats, outcomes,
 * reads, predictions, map, overrides, defensiveFamily, noManeuver, byEffect).
 */
export function RenameStanceId(triangle, oldId, newId)
{
  const copy = structuredClone(triangle || {});
  if (!oldId || !newId || oldId === newId)
  {
    return copy;
  }
  if (Array.isArray(copy.stances))
  {
    copy.stances = copy.stances.map(entry => ({
      ...entry,
      id: entry.id === oldId
        ? newId
        : entry.id,
      ...(Array.isArray(entry.beats)
        ? { beats: replaceIdInList(entry.beats, oldId, newId) }
        : {}),
    }));
  }
  if (copy.map)
  {
    copy.map = replaceIdInMapValues(copy.map, oldId, newId);
  }
  if (copy.overrides)
  {
    copy.overrides = replaceIdInMapValues(copy.overrides, oldId, newId);
  }
  if (copy.noManeuver === oldId)
  {
    copy.noManeuver = newId;
  }
  if (copy.byEffect)
  {
    if (copy.byEffect.fallback === oldId)
    {
      copy.byEffect.fallback = newId;
    }
    if (Array.isArray(copy.byEffect.rules))
    {
      copy.byEffect.rules = copy.byEffect.rules.map(rule => ({
        ...rule,
        stance: rule.stance === oldId
          ? newId
          : rule.stance,
      }));
    }
  }
  if (copy.defensiveFamily)
  {
    if (copy.defensiveFamily.held === oldId)
    {
      copy.defensiveFamily.held = newId;
    }
    copy.defensiveFamily.members = replaceIdInList(
      copy.defensiveFamily.members,
      oldId,
      newId,
    );
  }
  if (copy.blockBonus?.stances)
  {
    copy.blockBonus.stances = replaceIdInList(copy.blockBonus.stances, oldId, newId);
  }
  if (copy.reads)
  {
    copy.reads = replaceIdInMapValues(copy.reads, oldId, newId);
  }
  if (copy.predictionStances)
  {
    copy.predictionStances = renamePredictions(copy.predictionStances, oldId, newId);
  }
  if (copy.outcomes)
  {
    copy.outcomes = renameOutcomes(copy.outcomes, oldId, newId);
  }
  if (Array.isArray(copy.stances))
  {
    Object.assign(copy, StanceListEngineKeys(copy.stances));
  }
  return copy;
}

/** Captures a saveable stance ruleset preset snapshot (without nested presets). */
export function StancePresetSnapshot(settings, name, fallbackTriangle = null)
{
  const triangle = structuredClone(settings?.triangle || fallbackTriangle || {});
  if (Array.isArray(triangle.stances))
  {
    Object.assign(triangle, StanceListEngineKeys(triangle.stances));
  }
  return {
    name,
    ruleset: settings?.ruleset || 'triangle',
    builtInBenefits: settings?.builtInBenefits ?? true,
    sameStanceDiscount: settings?.sameStanceDiscount ?? true,
    triangle,
  };
}

/** Applies a named preset onto stance settings and re-derives engine keys. */
export function ApplyStancePreset(settings, presetId)
{
  const preset = settings?.presets?.[presetId];
  if (!preset)
  {
    return settings;
  }
  const triangle = structuredClone(preset.triangle || {});
  if (Array.isArray(triangle.stances))
  {
    Object.assign(triangle, StanceListEngineKeys(triangle.stances));
  }
  return {
    ...settings,
    activePreset: presetId,
    ruleset: preset.ruleset || 'triangle',
    builtInBenefits: preset.builtInBenefits ?? true,
    sameStanceDiscount: preset.sameStanceDiscount ?? true,
    triangle,
  };
}

/**
 * Enabled entries in `triangle.stances` matching an entity's held `combatStance`
 * (its stance maneuver id, plus its optional carried stance tag id).
 */
export function ActiveStanceEntriesFor(triangle, combatStance)
{
  const list = triangle?.stances;
  if (!Array.isArray(list) || !combatStance)
  {
    return [];
  }
  const wanted = [];
  if (combatStance.maneuver)
  {
    wanted.push(combatStance.maneuver);
  }
  if (combatStance.tag && combatStance.tag !== combatStance.maneuver)
  {
    wanted.push(combatStance.tag);
  }
  if (!wanted.length)
  {
    return [];
  }
  return list.filter(entry => isEnabled(entry) && wanted.includes(entry.id));
}

/** Structured combat effect objects (`{ op, ... }`) on a stance entry, skipping plain-text notes. */
export function StanceEntryEffects(entry)
{
  if (!Array.isArray(entry?.effects))
  {
    return [];
  }
  return entry.effects.filter(effect =>
    effect !== null && typeof effect === 'object' && typeof effect.op === 'string' && effect.op);
}
