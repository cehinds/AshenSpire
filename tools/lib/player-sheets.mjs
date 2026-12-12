// A player character's sheet: the same shape idea as an enemy sheet (typed references, derived
// block), with the player's own fields. Pure functions; character-sheets.mjs passes the helpers.

import sideTables from './characterSheets.json' with { type: 'json' };

// Keys the sheet carries into its row as they are, listed in characterSheets.json.
const PASS_KEYS = Object.freeze(sideTables.playerRowKeys.keys);

const SHEET_WORDS = sideTables.playerSheet;

export const PLAYER_SHEET_KEYS = Object.freeze([
  ...SHEET_WORDS.sheetKeys,
  ...PASS_KEYS,
]);
export const PLAYER_STATS_KEYS = Object.freeze(SHEET_WORDS.statsKeys);
const REQUIRED_KEYS = Object.freeze(SHEET_WORDS.requiredKeys);
const SLOT_KEYS = Object.freeze(SHEET_WORDS.slotKeys);
const DECK_SOURCE_KEYS = Object.freeze(SHEET_WORDS.deckSourceKeys);
const DECK_ENTRY_KEYS = Object.freeze([
  ...DECK_SOURCE_KEYS,
  SHEET_WORDS.copiesKey,
]);
const GEAR_TYPE = SHEET_WORDS.gearType;
const RELIC_TYPE = SHEET_WORDS.relicType;
const POINTS_KEY = SHEET_WORDS.attributePointsKey;

function statsOf(row)
{
  const stats = {};
  if (row.attributes !== undefined)
  {
    stats.attributes = row.attributes;
  }
  stats.attributePriority = row.attributePriority;
  stats.level = row.level;
  if (row[POINTS_KEY] !== undefined)
  {
    stats[POINTS_KEY] = row[POINTS_KEY];
  }
  return stats;
}

export function SheetFromRow(row, { ref, display, order })
{
  const slotOf = (type, entry) =>
  {
    return {
      slot: entry.key,
      ref: ref(type, entry.id),
    };
  };
  const sheet = {
    id: row.id,
    order,
    name: display(row.name),
    tags: row.tags,
    stats: statsOf(row),
    derived: null,
    equipment: row.defaultGear.map(entry => slotOf(GEAR_TYPE, entry)),
    relics: row.defaultRelics.map(entry => slotOf(RELIC_TYPE, entry)),
    deck: row.defaultDeck,
    presentation: row.presentation,
    player: row.player,
    keyOrder: { row: Object.keys(row) },
  };
  for (const key of PASS_KEYS)
  {
    if (row[key] !== undefined)
    {
      sheet[key] = row[key];
    }
  }
  return sheet;
}

export function Derive(sheet, generatedNote)
{
  const copies = sheet.deck.map(entry => entry.copies);
  return {
    _note: `${generatedNote}. Everything above this block is the part to edit.`,
    deckSize: copies.reduce((total, count) => total + count, 0),
    distinctEntries: sheet.deck.length,
    level: sheet.stats.level,
  };
}

export function ToRow(sheet, { bare, rowName, inOrder })
{
  const { attributes, attributePriority, level } = sheet.stats;
  const slotRow = entry =>
  {
    return {
      key: entry.slot,
      id: bare(entry.ref),
    };
  };
  const row = {
    id: sheet.id,
    name: rowName(sheet.name),
    tags: sheet.tags,
    attributePriority,
    level,
    defaultDeck: sheet.deck,
    defaultGear: sheet.equipment.map(slotRow),
    defaultRelics: sheet.relics.map(slotRow),
    presentation: sheet.presentation,
    player: sheet.player,
  };
  if (attributes !== undefined)
  {
    row.attributes = attributes;
  }
  if (sheet.stats[POINTS_KEY] !== undefined)
  {
    row[POINTS_KEY] = sheet.stats[POINTS_KEY];
  }
  for (const key of PASS_KEYS)
  {
    if (sheet[key] !== undefined)
    {
      row[key] = sheet[key];
    }
  }
  return inOrder(row, sheet.keyOrder?.row);
}

const CARD_KEY = SHEET_WORDS.cardKey;
const POOL_KEY = SHEET_WORDS.poolKey;

// A card id or a pool id must exist in the tables the catalog holds for the player side.
function deckIdProblems(entry, at, catalog)
{
  const known = {
    [CARD_KEY]: catalog.playerCard,
    [POOL_KEY]: catalog.pool,
  };
  return [CARD_KEY, POOL_KEY]
    .filter(key => typeof entry[key] === 'string' && !known[key].has(entry[key]))
    .map(key => `${at}: unknown ${key} id "${entry[key]}"`);
}

function deckProblems(sheet, where, catalog)
{
  return sheet.deck.flatMap((entry, index) =>
  {
    const at = `${where} deck[${index}]`;
    const sources = DECK_SOURCE_KEYS.filter(key => typeof entry[key] === 'string');
    const stray = Object.keys(entry).filter(key => !DECK_ENTRY_KEYS.includes(key));
    const problems = [];
    if (sources.length !== 1)
    {
      problems.push(`${at}: give exactly one of ${DECK_SOURCE_KEYS.join(' or ')} as a text id`);
    }
    if (!Number.isInteger(entry.copies) || entry.copies < 1)
    {
      problems.push(`${at}: copies must be a whole number of 1 or more`);
    }
    problems.push(...stray.map(key => `${at}: unknown key "${key}"`));
    problems.push(...deckIdProblems(entry, at, catalog));
    return problems;
  });
}

export function Problems(sheet, file, { unknownKeys, checkRef, catalog })
{
  const where = file;
  const keyHint = ' Extra player fields go under "player".';
  const problems = [
    ...unknownKeys(sheet, PLAYER_SHEET_KEYS, where, keyHint),
    ...unknownKeys(sheet.stats, PLAYER_STATS_KEYS, `${where} stats`, keyHint),
  ];
  for (const list of ['equipment', 'relics'])
  {
    (sheet[list] || []).forEach((slot, index) =>
    {
      problems.push(...unknownKeys(slot, SLOT_KEYS, `${where} ${list}[${index}]`));
    });
  }
  const missing = REQUIRED_KEYS.filter(key => sheet[key] === undefined);
  problems.push(...missing.map(key => `${where}: missing field "${key}"`));
  problems.push(...PASS_KEYS
    .filter(key => sheet[key] !== undefined && !Array.isArray(sheet[key]))
    .map(key => `${where}: "${key}" must be a list`));
  if (problems.length)
  {
    return problems;
  }
  if (`${sheet.id}.json` !== file)
  {
    problems.push(`${where}: id "${sheet.id}" must match the file name`);
  }
  if (String(sheet.name).includes('_'))
  {
    problems.push(`${where}: name uses spaces, not underscores`);
  }
  sheet.equipment.forEach((slot, index) =>
  {
    problems.push(...checkRef(slot.ref, GEAR_TYPE, `${where} equipment[${index}]`, catalog));
  });
  sheet.relics.forEach((slot, index) =>
  {
    const playerCatalog = {
      ...catalog,
      [RELIC_TYPE]: catalog.playerRelic,
    };
    problems.push(...checkRef(slot.ref, RELIC_TYPE, `${where} relics[${index}]`, playerCatalog));
  });
  problems.push(...deckProblems(sheet, where, catalog));
  return problems;
}
