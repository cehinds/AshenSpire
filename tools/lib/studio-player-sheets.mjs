// A player character the project authored in Studio, written as a stock-shaped sheet. The sheet is
// built as a characters.json row and handed to the same SheetFromRow the stock sheets come from.
import { SheetFromRow } from './player-sheets.mjs';


/**
 * The project's own player characters: not stock, not enemies, carrying the player tag.
 * @param {object[]} records The snapshot's characterOverrides.
 * @param {string} playerTag The tag that marks a player character.
 * @returns {object[]} The authored player records.
 */
export function AuthoredPlayers(records, playerTag)
{
    return (records ?? []).filter((record) => !record.builtin
        && !record.enemy
        && (record.tags ?? []).includes(playerTag));
}

/**
 * The class row a character's classId names: the row with that id, or the row named like the
 * project's custom class of that id.
 * @param {object} record The character record.
 * @param {object[]} classRows The classes file's rows.
 * @param {object[]} customClasses The snapshot's custom classes.
 * @returns {object | null} The class row.
 */
export function ClassRowOf(record, classRows, customClasses)
{
    const direct = classRows.find((row) => row.id === record.classId);
    if (direct)
    {
        return direct;
    }
    const custom = (customClasses ?? []).find((entry) => entry.id === record.classId);
    const sameName = (row) => String(row.name).toLowerCase() === String(custom?.name).toLowerCase();
    return custom
        ? (classRows.find(sameName) ?? null)
        : null;
}

/**
 * The points a record spends: its attributes added up.
 * @param {object} attributes The record's attribute values.
 * @returns {number} The total.
 */
export function AttributePoints(attributes)
{
    return Object.values(attributes ?? {}).reduce((total, value) => total + value, 0);
}

function priorityOf(attributes)
{
    return Object.keys(attributes).sort((left, right) => attributes[right] - attributes[left]);
}

// A piece the gear file holds under its own id, or under the outfit prefix (armour is picked by
// its outfit id).
function gearIdOf(id, gearIds, words)
{
    const prefixed = words.outfitGearPrefix + id;
    return !gearIds.has(id) && gearIds.has(prefixed)
        ? prefixed
        : id;
}

/**
 * The gear rows a loadout names, armour by its outfit id.
 * @param {object} loadout The record's loadout.
 * @param {object} words The registry's characterSheets block.
 * @param {Set<string>} gearIds The gear file's ids.
 * @returns {object[]} The key and id of each piece.
 */
export function GearRows(loadout, words, gearIds)
{
    return Object.entries(words.gearSlots)
        .filter(([field]) => loadout?.[field])
        .map(([field, slot]) => ({
            key: slot,
            id: gearIdOf(loadout[field], gearIds, words),
        }));
}

function relicRows(loadout, words)
{
    return (loadout?.relics ?? []).map((id, index) => ({
        key: `${words.relicSlotPrefix}${index + 1}`,
        id,
    }));
}

/**
 * The presentation keys a record sets.
 * @param {object} record The character record.
 * @param {object} words The registry's characterSheets block.
 * @returns {object} The presentation.
 */
export function PresentationOf(record, words)
{
    const shown = record.presentation ?? {};
    return Object.fromEntries(words.presentationKeys
        .filter((key) => shown[key])
        .map((key) => [key, shown[key]]));
}

/**
 * The sheet of one authored player character.
 * @param {object} record The character record.
 * @param {object} classRow The class row it plays.
 * @param {object} context words (the registry's characterSheets block), special (the class's
 *   special card id), deck (the assigned deck's rows), gearIds (the gear file's ids), classTag
 *   (the class tag) and order.
 * @returns {object} The sheet, as the stock sheets are written.
 */
export function StudioPlayerSheet(record, classRow, context)
{
    const { words, special, classTag } = context;
    const attributes = record.attributes ?? {};
    const row = {
        id: record.id,
        name: String(record.name).replaceAll(words.space, words.spaceReplacement),
        tags: [...new Set([...record.tags, classTag])],
        attributes,
        attributePriority: priorityOf(attributes),
        level: record.level,
        [words.attributePointsKey]: AttributePoints(attributes),
        defaultDeck: context.deck ?? [],
        defaultGear: GearRows(record.loadout, words, context.gearIds),
        defaultRelics: relicRows(record.loadout, words),
        presentation: PresentationOf(record, words),
        player: {
            specialCardId: special,
            ...(special ? { [words.classCard.passiveKey]: true } : {}),
            description: record.description || classRow.description,
        },
    };
    return SheetFromRow(row, {
        ref: (type, id) => type + words.typeSeparator + id,
        display: (name) => String(name).replaceAll(words.spaceReplacement, words.space),
        order: context.order,
    });
}

