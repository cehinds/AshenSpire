// The fields beside the card in the customization pane's Weights, Design and Deck lists views.
// The Deck lists rows show every deck holding the card and an Add to deck select.
import { state, StudioUi } from './studioState.js';
import { EscapeHtml } from './studioCore.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { RenderCardWeightFields } from './cardWeightRows.js';
import { RenderCardArtFields } from './artLayers.js';
import {
    deckCatalogOptions,
    resolveStudioDeck,
} from '../deckCatalog.js';
import {
    addSelectedCardsToDeck,
    removeSelectedCardsFromDeck,
} from '../cardSelection.js';
import { StudioText } from '../studioText.js';
import contextTable from './contextFields.json' with { type: 'json' };
import { BindControls } from './kit/controlBinder.js';

const ALL_DECKS_KIND = 'all';
const CUSTOM_DECK_KIND = 'custom';
const LIST_CLASS = 'deck-context-list';
const REMOVE_SELECTOR = '[data-deck-remove]';
const LIST_TAG = 'div';
const ContextView = Object.freeze({
    weights: 'weights',
    design: 'design',
    decks: 'decks',
});
const DeckText = Object.freeze({
    template: 'editorDock.deckFields.template',
    templateTip: 'editorDock.deckFields.templateTip',
    remove: 'editorDock.deckFields.remove',
    removeLabel: 'editorDock.deckFields.removeLabel',
    empty: 'editorDock.deckFields.empty',
    addLabel: 'editorDock.deckFields.addLabel',
    addPrompt: 'editorDock.deckFields.addPrompt',
    noOtherDeck: 'editorDock.deckFields.noOtherDeck',
    removed: 'editorDock.deckFields.removed',
    added: 'editorDock.deckFields.added',
});
// The row markup keeps the line breaks and indents it has always had.
const ROW_LINE_BREAK = '\n      ';
const ROW_END = '\n    </div>';
const LIST_LINE_BREAK = '\n    ';

function deckTokens(def, deck)
{
    return {
        card: def.name,
        deck: deck.name,
    };
}

function templateMarkHtml()
{
    const tip = EscapeHtml(StudioText(DeckText.templateTip));
    const label = StudioText(DeckText.template);
    return `<span class="deck-context-template" title="${tip}">${label}</span>`;
}

function removeButtonHtml(def, deck)
{
    const label = EscapeHtml(StudioText(DeckText.removeLabel, deckTokens(def, deck)));
    const classes = 's-btn s-btn-sm deck-context-remove';
    return `<button type="button" class="${classes}" data-deck-remove="${EscapeHtml(deck.id)}" `
        + `aria-label="${label}">${StudioText(DeckText.remove)}</button>`;
}

// Deck ids hold no duplicates (resolveStudioDeck), so a row needs no copy count.
function deckRowHtml(def, deck)
{
    const name = EscapeHtml(deck.name);
    const action = deck.readOnly
        ? templateMarkHtml()
        : removeButtonHtml(def, deck);
    return `<div class="deck-context-row" data-deck-id="${EscapeHtml(deck.id)}">`
        + `${ROW_LINE_BREAK}<span class="deck-context-name" title="${name}">${name}</span>`
        + `${ROW_LINE_BREAK}${action}${ROW_END}`;
}

function deckOptionHtml(deck)
{
    return `<option value="${EscapeHtml(deck.id)}">${EscapeHtml(deck.name)}</option>`;
}

function addSelectHtml(def, addable)
{
    const label = EscapeHtml(StudioText(DeckText.addLabel, { card: def.name }));
    const disabled = addable.length
        ? ''
        : 'disabled';
    const prompt = StudioText(addable.length
        ? DeckText.addPrompt
        : DeckText.noOtherDeck);
    const options = addable.map(deckOptionHtml).join('');
    return `<select class="deck-context-add" aria-label="${label}" ${disabled}>`
        + `<option value="">${prompt}</option>${options}</select>`;
}

function emptyHtml()
{
    return `<p class="studio-muted deck-context-empty">${StudioText(DeckText.empty)}</p>`;
}

function isAddableDeck(deck, def)
{
    return deck.kind === CUSTOM_DECK_KIND && !deck.readOnly && !deck.cardIds.includes(def.id);
}

function studioDecks()
{
    return deckCatalogOptions(state)
        .filter(row => row.kind !== ALL_DECKS_KIND)
        .map(row => resolveStudioDeck(state, row.id))
        .filter(Boolean);
}

// Same commit as the Deck lists panel: one undo step, the draft, then every view and the panel.
function commitDecks(next, message)
{
    PushHistory();
    state.customDecks = next;
    SaveDraft({ autoName: false });
    SyncAllViews();
    StudioUi.deckListPanelUi?.refresh();
    Toast(message);
}

function tryCommit(change)
{
    try
    {
        change();
    }
    catch (error)
    {
        Toast(error.message);
    }
}

function removeDeck(event, { def, decks })
{
    const remove = event.target.closest(REMOVE_SELECTOR);
    if (!remove)
    {
        return;
    }
    const deck = decks.holding.find(row => row.id === remove.dataset.deckRemove);
    tryCommit(() => commitDecks(
        removeSelectedCardsFromDeck(
            state.customDecks,
            deck.id,
            [def.id],
        ),
        StudioText(DeckText.removed, deckTokens(def, deck)),
    ));
}

function addDeck(event, { def, decks })
{
    const deck = decks.addable.find(row => row.id === event.target.value);
    if (!deck)
    {
        return;
    }
    tryCommit(() => commitDecks(
        addSelectedCardsToDeck(
            state.customDecks,
            deck.id,
            [def.id],
        ),
        StudioText(DeckText.added, deckTokens(def, deck)),
    ));
}

// Listeners live on this list, which every render replaces, so they never pile up on the column.
function wireDeckList(list, deckContext)
{
    const actions = {
        removeDeck: event => removeDeck(event, deckContext),
        addDeck: event => addDeck(event, deckContext),
    };
    BindControls(
        contextTable.deckListBindings,
        actions,
        { root: list },
    );
}

// Changes go through the deck helpers and the Deck lists panel's commit path.
function renderCardDeckFields(container, def)
{
    const allDecks = studioDecks();
    const decks = {
        holding: allDecks.filter(deck => deck.cardIds.includes(def.id)),
        addable: allDecks.filter(deck => isAddableDeck(deck, def)),
    };
    const list = document.createElement(LIST_TAG);
    list.className = LIST_CLASS;
    const rows = decks.holding.map(deck => deckRowHtml(def, deck)).join('');
    list.innerHTML = `${rows || emptyHtml()}${LIST_LINE_BREAK}${addSelectHtml(def, decks.addable)}`;
    wireDeckList(list, {
        def,
        decks,
    });
    container.replaceChildren(list);
    return true;
}

/** Draws the view's fields beside the card; false when it has none or the card is gone. */
export function RenderContextFields(view, container, cardId)
{
    const def = state.cards.find(card => card.id === cardId);
    if (!def)
    {
        return false;
    }
    container.dataset.contextView = view;
    if (view === ContextView.weights)
    {
        return RenderCardWeightFields(container, def);
    }
    if (view === ContextView.design)
    {
        return RenderCardArtFields(container, def);
    }
    if (view === ContextView.decks)
    {
        return renderCardDeckFields(container, def);
    }
    return false;
}
