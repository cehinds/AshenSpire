// Pure deck edits for the tile menu: duplicate, assign, merge, reorder and export.
// Each takes the deck list (or the state) and returns the next one; nothing here touches the page.
import actionTable from './deckActions.json' with { type: 'json' };
import {
    buildStudioBundle,
    createCustomDeck,
    setActiveDeckList,
} from './customDecks.js';
import { resolveStudioDeck } from './deckCatalog.js';
import {
    CopiesOf,
    DeckSize,
    PrunedCopies,
} from './deckCopies.js';
import { DeckCostCurve } from './deckTiles.js';
import { DeckRuleBreaks } from './deckRules.js';
import { BundleCards } from './studio/boxArt/boxArtRecords.js';
import { StudioText } from './studioText.js';
import { DomTag } from './studio/kit/dom.js';

const { export: exportTable } = actionTable;
const SLUG_PATTERN = /[^a-z0-9]+/gi;
const SLUG_JOINER = '_';
const CP_DECIMAL_SCALE = 10;

/** The deck list with `deck` inserted right after `afterId`, or last when that id is absent. */
function insertAfter(decks, afterId, deck)
{
    const index = decks.findIndex(row => row.id === afterId);
    if (index < 0)
    {
        return [
            ...decks,
            deck,
        ];
    }
    return [
        ...decks.slice(0, index + 1),
        deck,
        ...decks.slice(index + 1),
    ];
}

function freshId(decks, sourceId)
{
    const taken = new Set(decks.map(row => row.id));
    let number = 2;
    while (taken.has(`${sourceId}${SLUG_JOINER}${number}`))
    {
        number += 1;
    }
    return `${sourceId}${SLUG_JOINER}${number}`;
}

/** A copy of any deck (a built-in list too) as a custom deck named `name`, placed after it. */
export function DuplicateDeck(state, deckId, name)
{
    const decks = state.customDecks || [];
    const source = resolveStudioDeck(state, deckId);
    if (!source)
    {
        return null;
    }
    const stored = decks.find(row => row.id === deckId);
    const deck = {
        ...structuredClone(stored || {}),
        id: freshId(
            decks,
            stored
                ? deckId
                : source.id.replace(SLUG_PATTERN, SLUG_JOINER),
        ),
        name,
        assignedClassId: source.assignedClassId || null,
        isActiveDeckList: false,
        cardIds: [...source.cardIds],
        notes: source.notes || '',
    };
    return {
        deck,
        customDecks: insertAfter(decks, deckId, deck),
    };
}

/** The deck list with one deck's class set (null clears it). */
export function AssignDeckClass(decks, deckId, classId)
{
    return decks.map(deck => deck.id === deckId
        ? {
            ...deck,
            assignedClassId: classId || null,
        }
        : deck
    );
}

/** The deck list with this deck the active one, or none when it already was. */
export function ToggleActiveDeck(decks, deckId)
{
    const wasActive = Boolean(decks.find(deck => deck.id === deckId)?.isActiveDeckList);
    return setActiveDeckList(
        decks,
        wasActive
            ? null
            : deckId,
    );
}

/** The deck list with every card of one deck added to another; copies stay as they are. */
export function MergeDeckInto(decks, fromId, toId)
{
    const source = decks.find(deck => deck.id === fromId);
    if (!source || fromId === toId)
    {
        return decks;
    }
    return decks.map(deck => deck.id === toId
        ? {
            ...deck,
            cardIds: [...new Set([
                ...deck.cardIds,
                ...source.cardIds,
            ])],
        }
        : deck
    );
}

/** The deck list with one deck moved to sit before another; null puts it last. */
export function MoveDeckBefore(decks, deckId, beforeId)
{
    const moving = decks.find(deck => deck.id === deckId);
    if (!moving || deckId === beforeId)
    {
        return decks;
    }
    const rest = decks.filter(deck => deck.id !== deckId);
    const index = rest.findIndex(deck => deck.id === beforeId);
    const target = index < 0
        ? rest.length
        : index;
    return [
        ...rest.slice(0, target),
        moving,
        ...rest.slice(target),
    ];
}

/** The deck list with one deck moved up (-1) or down (1) one place. */
export function ShiftDeck(decks, deckId, step)
{
    const index = decks.findIndex(deck => deck.id === deckId);
    const next = index + step;
    if (index < 0 || next < 0 || next >= decks.length)
    {
        return decks;
    }
    const shifted = [...decks];
    [shifted[index], shifted[next]] = [
        shifted[next],
        shifted[index],
    ];
    return shifted;
}

/** The importable bundle for one deck, with the cards it holds. */
export function DeckExportBundle(state, deck)
{
    const stored = (state.customDecks || []).find(row => row.id === deck.id) || deck;
    return buildStudioBundle({
        name: deck.name,
        cards: BundleCards(stored, state.cards, deck.cardIds),
        customDecks: [stored],
    });
}

/** The file name a deck's export downloads as. */
export function DeckExportFileName(deck)
{
    const stem = String(deck.name || '').trim().replace(SLUG_PATTERN, SLUG_JOINER)
        || exportTable.fallbackFileName;
    return `${stem}${exportTable.fileSuffix}`;
}

/** Downloads the bundle as a JSON file through a temporary link. */
export function DownloadDeckBundle(documentRef, deck, bundle)
{
    const json = `${JSON.stringify(bundle, null, exportTable.indent)}\n`;
    const blob = new Blob([json], { type: exportTable.mimeType });
    const url = URL.createObjectURL(blob);
    const link = documentRef.createElement(DomTag.Anchor);
    link.href = url;
    link.download = DeckExportFileName(deck);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), exportTable.revokeAfterMs);
}

function parseDeckInput(rawTextOrObject)
{
    if (typeof rawTextOrObject === 'string')
    {
        try
        {
            return JSON.parse(rawTextOrObject);
        }
        catch
        {
            throw new Error(StudioText('fileMenu.deckImportError.badJson'));
        }
    }
    return rawTextOrObject;
}

function extractImportedDeck(parsed)
{
    if (!parsed || typeof parsed !== 'object')
    {
        throw new Error(StudioText('fileMenu.deckImportError.missingDeck'));
    }
    const bundleDeck = Array.isArray(parsed.customDecks)
        ? parsed.customDecks[0]
        : null;
    const standaloneDeck = Array.isArray(parsed.cardIds)
        ? parsed
        : null;
    const rawDeck = bundleDeck || standaloneDeck;
    if (!rawDeck || !Array.isArray(rawDeck.cardIds))
    {
        throw new Error(StudioText('fileMenu.deckImportError.missingDeck'));
    }
    const bundledCards = Array.isArray(parsed.cards)
        ? parsed.cards
        : [];
    return {
        rawDeck,
        bundledCards,
    };
}

/** Imports a single deck JSON or exported deck bundle, returning new deck, list, and cards. */
export function ImportDeckBundle(state, rawTextOrObject)
{
    const parsed = parseDeckInput(rawTextOrObject);
    const {
        rawDeck,
        bundledCards,
    } = extractImportedDeck(parsed);
    const decks = state.customDecks || [];
    const existingIds = new Set(decks.map(row => row.id));
    const deck = createCustomDeck(
        {
            ...structuredClone(rawDeck),
            name: String(rawDeck.name || '').trim() || exportTable.fallbackFileName,
            isActiveDeckList: false,
        },
        existingIds,
    );
    const copies = PrunedCopies({
        cardIds: deck.cardIds,
        copies: rawDeck.copies,
    });
    if (copies)
    {
        deck.copies = copies;
    }
    const knownCardIds = new Set((state.cards || []).map(card => card.id));
    const importedCards = bundledCards
        .filter(card => card?.id && !knownCardIds.has(card.id))
        .map(card => ({
            ...structuredClone(card),
            _edited: true,
        }));
    return {
        deck,
        deckItemKeys: Array.isArray(rawDeck.itemKeys)
            ? rawDeck.itemKeys.map(String)
            : [],
        customDecks: [
            ...decks,
            deck,
        ],
        importedCards,
    };
}

function incrementCount(
    map,
    key,
    amount,
)
{
    if (!key)
    {
        return;
    }
    map[key] = (map[key] || 0) + amount;
}

function collectDeckCardStats(
    cards,
    deck,
    scoreCard,
)
{
    const cardById = new Map((cards || []).map(card => [card.id, card]));
    const byType = {};
    const byRarity = {};
    let totalCp = 0;
    let cpCount = 0;
    for (const cardId of deck.cardIds || [])
    {
        const card = cardById.get(cardId);
        if (!card)
        {
            continue;
        }
        const copies = CopiesOf(deck, cardId);
        incrementCount(
            byType,
            card.cardType || card.type,
            copies,
        );
        incrementCount(
            byRarity,
            card.rarity,
            copies,
        );
        const cp = scoreCard
            ? scoreCard(card)?.cp
            : card.cp;
        if (Number.isFinite(cp))
        {
            totalCp += cp * copies;
            cpCount += copies;
        }
    }
    return {
        byType,
        byRarity,
        totalCp,
        cpCount,
    };
}

/** Computes card count, cost curve, type/rarity breakdowns, avg CP, and rule warnings. */
export function ComputeDeckStats(
    state,
    deck,
    scoreCard = null,
)
{
    const {
        byType,
        byRarity,
        totalCp,
        cpCount,
    } = collectDeckCardStats(
        state.cards,
        deck,
        scoreCard,
    );
    return {
        totalCards: DeckSize(deck),
        uniqueCards: (deck.cardIds || []).length,
        averageCp: cpCount
            ? Math.round((totalCp / cpCount) * CP_DECIMAL_SCALE) / CP_DECIMAL_SCALE
            : 0,
        costCurve: DeckCostCurve(state.cards, deck),
        byType,
        byRarity,
        ruleBreaks: deck.readOnly
            ? []
            : DeckRuleBreaks(deck, state.cards),
    };
}
