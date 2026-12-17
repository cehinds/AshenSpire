// A project character's opening deck is the cards its deck shows in Studio (its record's deck
// entries, whatever their source), else the deck Studio assigned to it, in place of the stock
// deck the class row was cloned with. A card whose category bars decks is never written.
import { CardMayEnter } from '../engine/kernel/cardCategory.js';
import { ReadSettingsValue } from './lib/gameSettings.mjs';
import {
    ExpandGameTokens,
    OverlayWords,
} from './project-overlay-config.mjs';
import {
    ReadOverlayFile,
    WriteOverlayFile,
} from './project-overlay-files.mjs';

const {
    jsonIndent,
    lineEnd,
} = OverlayWords;

function assignedRows(deck, words)
{
    const copies = deck[words.copiesField] ?? {};

    return deck[words.cardsField].map((cardId) =>
    {
        return {
            [words.cardKey]: cardId,
            [words.copiesKey]: copies[cardId] ?? words.defaultCopies,
        };
    });
}

// The deck's entries merged by card id, in the order they are shown; a skipped source is left out.
function entryRows(entries, words)
{
    const shown = words.entries;
    const merged = new Map();
    for (const entry of entries)
    {
        if (shown.skippedSources.includes(entry[shown.sourceKey]))
        {
            continue;
        }
        const cardId = entry[shown.cardKey];
        const copies = Number(entry[shown.copiesKey]) || words.defaultCopies;
        merged.set(cardId, (merged.get(cardId) ?? 0) + copies);
    }

    return [...merged].map(([cardId, copies]) =>
    {
        return {
            [words.cardKey]: cardId,
            [words.copiesKey]: copies,
        };
    });
}

function cardRowsOf(context, words)
{
    const { category } = words;
    const gameId = context.config.gameId;
    const stock = category.cardFiles.flatMap((file) =>
    {
        const text = ReadOverlayFile(context, ExpandGameTokens(file, gameId));
        return text === null
            ? []
            : JSON.parse(text);
    });
    const custom = context.payload[category.customCardsField] ?? [];

    return new Map([...stock, ...custom].map((row) => [row[category.idKey], row]));
}

// Only the rows whose card category lets it into a deck: the flags come from the card types
// setting in the copy, so a project's own category edits apply.
function rowsInDecks(context, rows, words)
{
    const { category } = words;
    const cardTypes = ReadSettingsValue(context.sourceDir, category.settingStem);
    const cards = cardRowsOf(context, words);

    return rows.filter((row) =>
    {
        return CardMayEnter(cardTypes, cards.get(row[words.cardKey]), category.place);
    });
}

function openingRows(context, record, deck, words)
{
    const entries = record[words.recordDeckKey]?.[words.entries.listKey] ?? [];
    if (entries.length > 0)
    {
        return entryRows(entries, words);
    }

    return deck
        ? assignedRows(deck, words)
        : [];
}

/**
 * The deck Studio assigned to a character.
 * @param {object} payload The overlay payload.
 * @param {object} record The character record (its deck id names the deck).
 * @param {object} words The registry's projectDeck block.
 * @returns {object | undefined} The deck named by the record, else one assigned to its class.
 */
export function AssignedDeckOf(payload, record, words)
{
    const decks = payload[words.decksField] ?? [];
    const deckId = record[words.recordDeckKey]?.[words.recordDeckIdKey];
    if (deckId)
    {
        return decks.find((candidate) => candidate[words.idField] === deckId);
    }

    return decks.find((candidate) => candidate[words.classField] === record.classId);
}

/**
 * The class card of a character: the special card the starter deck file names for it, or for
 * the class row it plays. It is a passive, held while the class is.
 * @param {object} context The assembly context.
 * @param {object} record The character record.
 * @param {object} classRow The class row the record plays.
 * @returns {string | undefined} The card id.
 */
export function ClassSpecialOf(context, record, classRow)
{
    const sheets = context.config.characterSheets;
    const file = ExpandGameTokens(sheets.starterDeckFile, context.config.gameId);
    const specials = JSON.parse(ReadOverlayFile(context, file))[sheets.specialsKey] ?? {};

    return specials[record.id] ?? specials[classRow?.id];
}

/**
 * Writes the deck assigned to a player character as its opening deck.
 * @param {object} context The assembly context.
 * @param {object} record The character record (its class id is already its own id).
 * @returns {object[]} The deck rows written, empty when the character has no assigned deck.
 */
export function ApplyProjectDeck(context, record)
{
    const sheets = context.config.characterSheets;
    const words = sheets.projectDeck;
    const deck = AssignedDeckOf(context.payload, record, words);
    const rows = rowsInDecks(context, openingRows(context, record, deck, words), words);
    if (rows.length === 0)
    {
        return [];
    }
    const file = ExpandGameTokens(sheets.starterDeckFile, context.config.gameId);
    const document = JSON.parse(ReadOverlayFile(context, file));
    document[words.deckKey][record.id] = rows;
    WriteOverlayFile(context, file, JSON.stringify(document, null, jsonIndent) + lineEnd);

    return rows;
}
