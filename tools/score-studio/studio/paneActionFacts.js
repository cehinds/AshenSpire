// What the pane strip's enabled rules read, from the active card, the deck rows and the saved
// templates. Pure: the caller gathers the inputs.
import { StudioText } from '../studioText.js';

const ALL_DECK_KIND = 'all';
const BUILT_IN_TAG_KEY = 'editorDock.paneActions.builtInTag';
const HELD_TIP_KEY = 'editorDock.paneActions.heldTip';

function holdsCard(deck, cardId)
{
    return deck.cardIds.includes(cardId);
}

function addTarget(deck, cardId)
{
    const held = holdsCard(deck, cardId);
    const label = deck.readOnly
        ? StudioText(BUILT_IN_TAG_KEY, { name: deck.name })
        : deck.name;
    return {
        id: deck.id,
        label,
        disabled: held,
        hint: held
            ? StudioText(HELD_TIP_KEY, { name: deck.name })
            : undefined,
        cardCount: deck.cardIds.length,
        itemCount: (deck.itemKeys || []).length,
        isActive: Boolean(deck.isActiveDeckList),
        readOnly: Boolean(deck.readOnly),
        assignedClassId: deck.assignedClassId || null,
        notes: deck.notes || '',
        createdAt: deck.createdAt || null,
        updatedAt: deck.updatedAt || null,
    };
}

function templateRow(template)
{
    return {
        id: template.id,
        label: template.name,
    };
}

/** The facts the strip's rules name; `input.decks` are resolved deck rows. */
export function BuildPaneFacts(input)
{
    const cardId = input.card.id;
    const decks = input.decks.filter(deck => deck.kind !== ALL_DECK_KIND);
    const decksToAdd = decks.map(deck => addTarget(deck, cardId));
    const decksHolding = decks
        .filter(deck => !deck.readOnly && holdsCard(deck, cardId))
        .map(deck => ({
            id: deck.id,
            label: deck.name,
        }));
    return {
        unsaved: Boolean(input.unsaved) && !input.saving,
        canDelete: Boolean(input.added),
        canRevert: Boolean(input.canRevert),
        canPublish: Boolean(input.canPublish),
        canReset: Boolean(input.inGame && input.card._edited && !input.card._custom),
        decksToAdd,
        decksHolding,
        canAddToDeck: decksToAdd.some(row => !row.disabled),
        inDecks: decksHolding.length > 0,
        templates: input.templates.map(templateRow),
    };
}
