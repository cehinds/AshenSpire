// The Decks view's left side: a list of decks, then the card gallery in deck-edit mode.
// Each tile gets one toggle that adds or removes that card in the open deck.
import workspaceTable from './deckWorkspace.json' with { type: 'json' };
import { createCustomDeck } from './customDecks.js';
import {
    addSelectedCardsToDeck,
    removeSelectedCardsFromDeck,
} from './cardSelection.js';
import {
    deckCatalogOptions,
    resolveStudioDeck,
} from './deckCatalog.js';
import { StudioText } from './studioText.js';

const {
    classes,
    ids,
    data,
    selectors,
} = workspaceTable;
const TextKey = Object.freeze({
    defaultName: 'gallery.decks.defaultName',
    listLabel: 'gallery.deckWorkspace.listLabel',
    newDeck: 'gallery.deckWorkspace.newDeck',
    newDeckTip: 'gallery.deckWorkspace.newDeckTip',
    numberedName: 'gallery.deckWorkspace.numberedName',
    rowTip: 'gallery.deckWorkspace.rowTip',
    readOnlyTip: 'gallery.deckWorkspace.readOnlyTip',
    countOne: 'gallery.deckWorkspace.countOne',
    countMany: 'gallery.deckWorkspace.countMany',
    info: 'gallery.deckWorkspace.info',
    infoNoClass: 'gallery.deckWorkspace.infoNoClass',
    back: 'gallery.deckWorkspace.back',
    backTip: 'gallery.deckWorkspace.backTip',
    nameLabel: 'gallery.deckWorkspace.nameLabel',
    addMark: 'gallery.deckWorkspace.addMark',
    inDeckMark: 'gallery.deckWorkspace.inDeckMark',
    addTip: 'gallery.deckWorkspace.addTip',
    removeTip: 'gallery.deckWorkspace.removeTip',
    added: 'gallery.deckWorkspace.added',
    removed: 'gallery.deckWorkspace.removed',
    created: 'gallery.deckWorkspace.created',
});
const ClassDeckPrefix = 'class:';
const ElementTag = Object.freeze({
    button: 'button',
    div: 'div',
    span: 'span',
    input: 'input',
});
const DomEventName = Object.freeze({
    click: 'click',
    keydown: 'keydown',
    change: 'change',
});

/** The default deck name, or that name with the lowest free number after it. */
export function UniqueDeckName(decks, baseName)
{
    const taken = new Set((decks || []).map(deck => deck.name));
    let candidate = baseName;
    let number = workspaceTable.firstNumberedName;
    while (taken.has(candidate))
    {
        candidate = StudioText(
            TextKey.numberedName,
            {
                name: baseName,
                number,
            },
        );
        number += 1;
    }
    return candidate;
}

/** A new empty custom deck with a name no deck has, and the deck list holding it. */
export function CreateEmptyDeck(state)
{
    const decks = state.customDecks || [];
    const name = UniqueDeckName(
        decks,
        StudioText(TextKey.defaultName),
    );
    const deck = createCustomDeck(
        { name },
        new Set(decks.map(row => row.id)),
    );
    return {
        deck,
        customDecks: [
            ...decks,
            deck,
        ],
    };
}

/** The deck list with the card added or, when the deck already holds it, removed. */
export function ToggleCardInDeck(state, deckId, cardId)
{
    const deck = resolveStudioDeck(state, deckId);
    const holdsCard = Boolean(deck?.cardIds.includes(cardId));
    const change = holdsCard
        ? removeSelectedCardsFromDeck
        : addSelectedCardsToDeck;
    return {
        customDecks: change(
            state.customDecks,
            deckId,
            [cardId],
        ),
        added: !holdsCard,
    };
}

/** The deck list with one deck renamed; a blank name changes nothing. */
export function RenameDeck(decks, deckId, name)
{
    const label = String(name || '').trim();
    if (!label)
    {
        return decks;
    }
    return decks.map(deck => deck.id === deckId
        ? {
            ...deck,
            name: label,
        }
        : deck
    );
}

function renderElement(documentRef, tag, className, text = '')
{
    const element = documentRef.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

function cardCountText(count)
{
    const key = count === 1
        ? TextKey.countOne
        : TextKey.countMany;
    return StudioText(key, { count });
}

// "12 cards · Reaver", or just the count when the deck has no class.
function infoText(state, deck)
{
    const count = cardCountText(deck.cardIds.length);
    const classDeck = resolveStudioDeck(state, `${ClassDeckPrefix}${deck.assignedClassId}`);
    if (!classDeck)
    {
        return StudioText(
            TextKey.infoNoClass,
            { count },
        );
    }
    return StudioText(
        TextKey.info,
        {
            count,
            class: classDeck.name,
        },
    );
}

class DeckWorkspace
{
    #ctx;
    #state;
    #document;
    #pane;
    #list;
    #bar;
    #nameInput;
    #editing = false;

    constructor(ctx)
    {
        this.#ctx = ctx;
        this.#state = ctx.state;
        this.#document = ctx.document || globalThis.document;
        this.#pane = this.#document.querySelector(workspaceTable.paneSelector);
        this.#list = this.#renderListShell();
        this.#bar = this.#renderBar();
        const beforeNode = this.#pane.querySelector(workspaceTable.beforeSelector);
        this.#pane.insertBefore(this.#bar, beforeNode);
        this.#pane.append(this.#list);
        this.refresh();
    }

    #renderListShell()
    {
        const list = renderElement(
            this.#document,
            ElementTag.div,
            classes.list,
        );
        list.id = ids.list;
        list.hidden = true;
        list.setAttribute('aria-label', StudioText(TextKey.listLabel));
        return list;
    }

    #renderBar()
    {
        const bar = renderElement(
            this.#document,
            ElementTag.div,
            classes.bar,
        );
        bar.hidden = true;
        const back = renderElement(
            this.#document,
            ElementTag.button,
            classes.back,
            StudioText(TextKey.back),
        );
        back.id = ids.back;
        back.type = ElementTag.button;
        back.title = StudioText(TextKey.backTip);
        back.addEventListener(DomEventName.click, () => this.#leaveEditing());
        this.#nameInput = this.#renderNameInput();
        bar.append(back, this.#nameInput);
        return bar;
    }

    #renderNameInput()
    {
        const input = this.#document.createElement(ElementTag.input);
        input.id = ids.name;
        input.className = classes.nameInput;
        input.maxLength = workspaceTable.nameMaxLength;
        input.setAttribute('aria-label', StudioText(TextKey.nameLabel));
        input.title = StudioText(TextKey.nameLabel);
        input.addEventListener(DomEventName.change, () => this.#rename(input.value));
        return input;
    }

    #isActive()
    {
        const onDecksView = this.#ctx.getView() === workspaceTable.decksView;
        return onDecksView && this.#ctx.getGallery() === workspaceTable.cardsGallery;
    }

    // The deck the right pane has open, while the left is in deck-edit mode.
    #openDeck()
    {
        if (!this.#editing)
        {
            return null;
        }
        return resolveStudioDeck(this.#state, this.#ctx.activeDeckId());
    }

    /** Shows the deck list, the card gallery in deck-edit mode, or the plain gallery. */
    refresh()
    {
        const active = this.#isActive();
        if (!active)
        {
            this.#editing = false;
        }
        const deck = active
            ? this.#openDeck()
            : null;
        const showList = active && !deck;
        this.#pane.classList.toggle(classes.listMode, showList);
        this.#pane.classList.toggle(classes.editMode, Boolean(deck));
        this.#list.hidden = !showList;
        this.#bar.hidden = !deck;
        if (showList)
        {
            this.#renderList();
        }
        this.#paintBar(deck);
        this.#paintToggles(deck);
    }

    #renderList()
    {
        const newRow = this.#renderNewRow();
        const rows = deckCatalogOptions(this.#state).map(option => this.#renderRow(option));
        this.#list.replaceChildren(newRow, ...rows);
    }

    #renderNewRow()
    {
        const row = renderElement(
            this.#document,
            ElementTag.button,
            `${classes.row} ${classes.newRow}`,
            StudioText(TextKey.newDeck),
        );
        row.type = ElementTag.button;
        row.title = StudioText(TextKey.newDeckTip);
        row.dataset[data.newDeck] = '';
        row.addEventListener(DomEventName.click, () => this.#createDeck());
        return row;
    }

    #renderRow(option)
    {
        const deck = resolveStudioDeck(this.#state, option.id);
        const row = renderElement(
            this.#document,
            ElementTag.button,
            classes.row,
        );
        row.type = ElementTag.button;
        row.dataset[data.deckId] = option.id;
        row.classList.toggle(classes.readOnly, Boolean(deck.readOnly));
        row.classList.toggle(classes.current, option.id === this.#ctx.activeDeckId());
        row.title = this.#rowTip(deck);
        const name = renderElement(
            this.#document,
            ElementTag.span,
            classes.rowName,
            deck.name,
        );
        const info = renderElement(
            this.#document,
            ElementTag.span,
            classes.rowInfo,
            infoText(this.#state, deck),
        );
        row.append(name, info);
        row.addEventListener(DomEventName.click, () => this.open(option.id));
        return row;
    }

    #rowTip(deck)
    {
        const key = deck.readOnly
            ? TextKey.readOnlyTip
            : TextKey.rowTip;
        return StudioText(
            key,
            { name: deck.name },
        );
    }

    /** Opens a deck: the right pane shows it, then it calls startEditing for the left. */
    open(deckId)
    {
        this.#ctx.openDeck(deckId);
    }

    /** The left becomes the card gallery with toggles for the deck the right pane has open. */
    startEditing()
    {
        this.#editing = true;
        this.refresh();
    }

    #leaveEditing()
    {
        this.#editing = false;
        this.refresh();
        this.#ctx.onViewStateChange?.();
    }

    /** Puts deck-edit mode back after a reload; refresh() drops it when the deck is gone. */
    restore({ editing })
    {
        this.#editing = Boolean(editing);
        this.refresh();
    }

    viewState()
    {
        return { deckEditing: this.#editing };
    }

    #paintBar(deck)
    {
        if (!deck)
        {
            return;
        }
        this.#nameInput.value = deck.name;
        this.#nameInput.readOnly = Boolean(deck.readOnly);
    }

    #commit(customDecks)
    {
        this.#ctx.pushHistory();
        this.#state.customDecks = customDecks;
        this.#ctx.saveDraft({ autoName: false });
        this.#ctx.syncAllViews();
    }

    #createDeck()
    {
        const created = CreateEmptyDeck(this.#state);
        this.#commit(created.customDecks);
        this.open(created.deck.id);
        this.#ctx.toast?.(StudioText(
            TextKey.created,
            { name: created.deck.name },
        ));
        this.#nameInput.focus();
        this.#nameInput.select();
    }

    #rename(name)
    {
        const deck = this.#openDeck();
        if (!deck || deck.readOnly)
        {
            return;
        }
        this.#commit(RenameDeck(this.#state.customDecks, deck.id, name));
        this.#ctx.onViewStateChange?.();
    }

    /** Adds the one-click toggle to a card tile; the deck's membership paints it. */
    decorateTile(tile, card)
    {
        tile.querySelector(selectors.toggle)?.remove();
        const toggle = renderElement(
            this.#document,
            ElementTag.button,
            classes.toggle,
        );
        toggle.type = ElementTag.button;
        toggle.dataset[data.toggleCard] = card.id;
        toggle.addEventListener(DomEventName.click, (event) =>
        {
            event.stopPropagation();
            this.#toggleCard(card);
        });
        toggle.addEventListener(DomEventName.keydown, event => event.stopPropagation());
        tile.append(toggle);
        this.#paintToggle(toggle, this.#openDeck());
    }

    #paintToggles(deck)
    {
        for (const toggle of this.#pane.querySelectorAll(selectors.toggle))
        {
            this.#paintToggle(toggle, deck);
        }
    }

    #paintToggle(toggle, deck)
    {
        const visible = Boolean(deck) && !deck.readOnly;
        toggle.hidden = !visible;
        if (!visible)
        {
            return;
        }
        const holdsCard = deck.cardIds.includes(toggle.dataset[data.toggleCard]);
        toggle.classList.toggle(classes.inDeck, holdsCard);
        toggle.textContent = StudioText(
            holdsCard
                ? TextKey.inDeckMark
                : TextKey.addMark,
        );
        const title = StudioText(
            holdsCard
                ? TextKey.removeTip
                : TextKey.addTip,
            { deck: deck.name },
        );
        toggle.title = title;
        toggle.setAttribute('aria-label', title);
    }

    #toggleCard(card)
    {
        const deck = this.#openDeck();
        if (!deck || deck.readOnly)
        {
            return;
        }
        try
        {
            const result = ToggleCardInDeck(this.#state, deck.id, card.id);
            this.#commit(result.customDecks);
            this.#ctx.toast?.(StudioText(
                result.added
                    ? TextKey.added
                    : TextKey.removed,
                {
                    card: card.name,
                    deck: deck.name,
                },
            ));
        }
        catch (error)
        {
            this.#ctx.toast?.(error.message);
        }
    }
}

// ctx: state, pushHistory, saveDraft, syncAllViews, toast, and the page hooks getView,
// getGallery, activeDeckId, openDeck and onViewStateChange that studio/studioUis.js passes.
export function initDeckWorkspace(ctx)
{
    return new DeckWorkspace(ctx);
}
