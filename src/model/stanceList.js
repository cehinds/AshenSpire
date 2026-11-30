// The approved stance list (stances.triangle.stances): the one list Studio and the game's
// Customize screen edit. The engine keys it feeds (include, beats, neutral, labels, icons, tags,
// tagIcons, tagLabels) are derived from it by StanceListEngineKeys, so the two never differ.
// Leaf: no imports.

const KIND_STANCE = 'stance';
const KIND_TAG = 'tag';
const COPY_SUFFIX = '2';
const NEWLY_ADDED_NAME = '';

export const STANCE_KINDS = Object.freeze({
  stance: KIND_STANCE,
  tag: KIND_TAG,
});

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
