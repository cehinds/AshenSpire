// A project player's opening deck is the deck the project assigned to its class, with the copies
// it states, in place of the stock deck the class row was cloned with. A card whose category
// bars decks is left out when the game deals the deck, not here.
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

function deckRows(deck, words)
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
 * Writes the project deck of a player character as its class's opening deck.
 * @param {object} context The assembly context.
 * @param {object} record The character record (its class id is already its own id).
 * @returns {boolean} True when the project had a deck for the class.
 */
export function ApplyProjectDeck(context, record)
{
    const sheets = context.config.characterSheets;
    const words = sheets.projectDeck;
    const deck = (context.payload[words.decksField] ?? [])
        .find((candidate) => candidate[words.classField] === record.classId);
    if (!deck)
    {
        return false;
    }
    const file = ExpandGameTokens(sheets.starterDeckFile, context.config.gameId);
    const document = JSON.parse(ReadOverlayFile(context, file));
    document[words.deckKey][record.id] = deckRows(deck, words);
    WriteOverlayFile(context, file, JSON.stringify(document, null, jsonIndent) + lineEnd);

    return true;
}
