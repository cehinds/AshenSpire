// A project character's opening deck is the deck Studio assigned to it, with the copies it
// states, in place of the stock deck the class row was cloned with.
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

function deckRows(deck, words, special)
{
    const copies = deck[words.copiesField] ?? {};

    return deck[words.cardsField].filter((cardId) => cardId !== special).map((cardId) =>
    {
        return {
            [words.cardKey]: cardId,
            [words.copiesKey]: copies[cardId] ?? words.defaultCopies,
        };
    });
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
 * the class row it plays. It is a passive, so no deck holds it.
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
 * @param {string | undefined} special The class card, which the deck leaves out.
 * @returns {object[]} The deck rows written, empty when the character has no assigned deck.
 */
export function ApplyProjectDeck(context, record, special)
{
    const sheets = context.config.characterSheets;
    const words = sheets.projectDeck;
    const deck = AssignedDeckOf(context.payload, record, words);
    if (!deck)
    {
        return [];
    }
    const file = ExpandGameTokens(sheets.starterDeckFile, context.config.gameId);
    const document = JSON.parse(ReadOverlayFile(context, file));
    const rows = deckRows(deck, words, special);
    document[words.deckKey][record.id] = rows;
    WriteOverlayFile(context, file, JSON.stringify(document, null, jsonIndent) + lineEnd);

    return rows;
}
