// The Decks view: a deck list and name box in the right pane, and a toggle on each card tile
// that adds or removes that card in the open deck, so the gallery never has to change.
import workspaceTable from './deckWorkspace.json' with { type: 'json' };
import tileTable from './deckTiles.json' with { type: 'json' };
import { createCustomDeck } from './customDecks.js';
import {
    addSelectedCardsToDeck,
    removeSelectedCardsFromDeck,
} from './cardSelection.js';
import {
    deckCatalogOptions,
    resolveStudioDeck,
} from './deckCatalog.js';
import { copyDeckList } from './deckListPanel.js';
import { ConfirmDeckChange } from './deckConfirm.js';
import { DeckSize } from './deckCopies.js';
import { DeckRuleBreaks } from './deckRules.js';
import { RuleBreakText } from './deckRulesUi.js';
import { DeckHeader } from './deckHeader.js';
import {
    DeckCostCurve,
    RenderDeckTileParts,
    RenderTileMenuButton,
} from './deckTiles.js';
import {
    AssignDeckClass,
    DeckExportBundle,
    DownloadDeckBundle,
    DuplicateDeck,
    MergeDeckInto,
    MoveDeckBefore,
    ShiftDeck,
    ToggleActiveDeck,
} from './deckActions.js';
import { CreateDeckReorder } from './deckTileReorder.js';
import { OpenDeckTileMenu } from './deckTileMenu.js';
import { DeckMenuEntries } from './deckTileMenuEntries.js';
import { StudioText } from './studioText.js';
import { MigrateDecksIntoStore } from './studio/deckItemMigrationApply.js';
import { DomAttr } from './studio/kit/dom.js';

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
    nameLabel: 'gallery.deckWorkspace.nameLabel',
    addMark: 'gallery.deckWorkspace.addMark',
    inDeckMark: 'gallery.deckWorkspace.inDeckMark',
    addTip: 'gallery.deckWorkspace.addTip',
    removeTip: 'gallery.deckWorkspace.removeTip',
    added: 'gallery.deckWorkspace.added',
    removed: 'gallery.deckWorkspace.removed',
    created: 'gallery.deckWorkspace.created',
    copiedName: 'gallery.deckWorkspace.copiedName',
    copied: 'gallery.deckWorkspace.copied',
    dropped: 'gallery.deckWorkspace.dropped',
    dropNone: 'gallery.deckWorkspace.dropNone',
    confirmHeading: 'gallery.deckWorkspace.confirmHeading',
    confirmNote: 'gallery.deckWorkspace.confirmNote',
    confirmYes: 'gallery.deckWorkspace.confirmYes',
    confirmNo: 'gallery.deckWorkspace.confirmNo',
    deckRemoved: 'gallery.deckWorkspace.deckRemoved',
});
const MenuText = Object.freeze({
    duplicated: 'gallery.deckMenu.duplicated',
    classAssigned: 'gallery.deckMenu.classAssigned',
    classCleared: 'gallery.deckMenu.classCleared',
    listMerged: 'gallery.deckMenu.listMerged',
    activeSet: 'gallery.deckMenu.activeSet',
    activeCleared: 'gallery.deckMenu.activeCleared',
    exported: 'gallery.deckMenu.exported',
    testWarn: 'gallery.deckRules.testWarn',
});
const ClassDeckPrefix = 'class:';
const DECK_ID_ATTRIBUTE = 'deck-id';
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
    dragstart: 'dragstart',
    dragend: 'dragend',
    dragover: 'dragover',
    dragleave: 'dragleave',
    drop: 'drop',
});
const DropEffect = Object.freeze({ copy: 'copy' });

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

/**
 * The deck list and id to edit: the deck itself when it is a custom deck, else an editable copy
 * of a built-in list. Null for the All list, which holds no cards of its own.
 */
export function EnsureEditableDeck(state, deckId)
{
    const deck = resolveStudioDeck(state, deckId);
    if (!deck || deck.kind === workspaceTable.allKind)
    {
        return null;
    }
    const decks = state.customDecks || [];
    if (!deck.readOnly)
    {
        return {
            customDecks: decks,
            deckId,
            copied: false,
        };
    }
    const name = UniqueDeckName(
        decks,
        StudioText(TextKey.copiedName, { name: deck.name }),
    );
    const copy = copyDeckList(state, deckId, name);
    return {
        customDecks: copy.customDecks,
        deckId: copy.deck.id,
        copied: true,
    };
}

/** The deck list with the cards added to one deck, and how many of them were new to it. */
export function AddCardsToDeck(decks, deckId, cardIds)
{
    const deck = decks.find(row => row.id === deckId);
    const held = new Set(deck?.cardIds || []);
    const added = [...new Set(cardIds)].filter(id => !held.has(id)).length;
    return {
        customDecks: addSelectedCardsToDeck(
            decks,
            deckId,
            cardIds,
        ),
        added,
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
    const count = cardCountText(DeckSize(deck));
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
    #host;
    #list;
    #nameInput;
    #dragIds = [];
    #header;
    // Built-in list id to the copy made from it, so later edits keep landing in that copy.
    #copies = new Map();
    #dragBound = new WeakSet();
    #reorder;

    constructor(ctx)
    {
        this.#ctx = ctx;
        this.#state = ctx.state;
        this.#document = ctx.document || globalThis.document;
        this.#pane = this.#document.querySelector(workspaceTable.paneSelector);
        this.#reorder = CreateDeckReorder({
            document: this.#document,
            nextDeckId: deckId => this.#nextCustomDeckId(deckId),
            move: (deckId, beforeId) => this.#reorderDeck(MoveDeckBefore, deckId, beforeId),
            shift: (deckId, step) => this.#reorderDeck(ShiftDeck, deckId, step),
        });
        this.#list = this.#renderListShell();
        this.#nameInput = this.#renderNameInput();
        this.#host = renderElement(
            this.#document,
            ElementTag.div,
            classes.host,
        );
        this.#header = new DeckHeader({
            mutateDeck: (deckId, change) => this.mutateDeck(deckId, change),
            isUnsaved: ctx.isDecksUnsaved,
            save: ctx.save,
            testDeck: deckId => this.#testDeck(deckId),
            toast: ctx.toast,
            document: this.#document,
        });
        this.#host.append(this.#list, this.#nameInput, this.#header.element);
        const afterNode = ctx.getPanelElement().querySelector(workspaceTable.afterSelector);
        afterNode.after(this.#host);
        const panel = ctx.getPanelElement();
        panel.dataset[data.dropZone] = '';
        this.#wireDropTarget(panel, () => ctx.activeDeckId(), false);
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
        list.setAttribute(DomAttr.ariaLabel, StudioText(TextKey.listLabel));
        return list;
    }

    #renderNameInput()
    {
        const input = this.#document.createElement(ElementTag.input);
        input.id = ids.name;
        input.className = classes.nameInput;
        input.maxLength = workspaceTable.nameMaxLength;
        input.setAttribute(DomAttr.ariaLabel, StudioText(TextKey.nameLabel));
        input.title = StudioText(TextKey.nameLabel);
        input.addEventListener(DomEventName.change, () => this.#rename(input.value));
        return input;
    }

    #isActive()
    {
        const onDecksView = this.#ctx.getView() === workspaceTable.decksView;
        return onDecksView && this.#ctx.getGallery() === workspaceTable.cardsGallery;
    }

    #openDeck()
    {
        return resolveStudioDeck(this.#state, this.#ctx.activeDeckId());
    }

    // The deck the tile toggles act on: the open one, only while the Decks view is showing.
    #toggleDeck()
    {
        return this.#isActive()
            ? this.#openDeck()
            : null;
    }

    /** Repaints the deck rows, the name box and the tile toggles from the open deck. */
    refresh()
    {
        this.#pane.classList.toggle(classes.editMode, this.#isActive());
        this.#renderList();
        const deck = this.#openDeck();
        this.#paintName(deck);
        this.#header.refresh(
            deck?.kind === workspaceTable.allKind
                ? null
                : deck,
            this.#state,
        );
        this.#paintToggles(this.#toggleDeck());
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
        row.addEventListener(DomEventName.click, () => this.#startNewDeck());
        return row;
    }

    #renderRow(option)
    {
        const deck = resolveStudioDeck(this.#state, option.id);
        const row = renderElement(
            this.#document,
            ElementTag.div,
            `${classes.row} ${tileTable.classes.tile}`,
        );
        row.dataset[data.deckId] = option.id;
        row.classList.toggle(classes.readOnly, Boolean(deck.readOnly));
        row.classList.toggle(classes.current, option.id === this.#ctx.activeDeckId());
        row.title = this.#rowTip(deck);
        const main = RenderDeckTileParts(
            this.#document,
            {
                name: deck.name,
                info: infoText(this.#state, deck),
                curve: DeckCostCurve(this.#state.cards, deck),
                isActive: Boolean(deck.isActiveDeckList),
                warnings: this.#warningCount(deck),
            },
        );
        row.append(main);
        row.append(this.#renderMenuButton(deck));
        if (!deck.readOnly)
        {
            row.tabIndex = 0;
            this.#reorder.wire(row, deck.id);
        }
        row.addEventListener(DomEventName.click, () =>
        {
            this.open(option.id);
            this.#focusRow(option.id);
        });
        this.#wireDropTarget(row, () => option.id, true);
        return row;
    }

    #renderMenuButton(deck)
    {
        const button = RenderTileMenuButton(this.#document, deck.name);
        button.addEventListener(DomEventName.click, (event) =>
        {
            event.stopPropagation();
            OpenDeckTileMenu(
                this.#document,
                button,
                DeckMenuEntries(this.#state, deck, this.#menuHandlers(deck)),
            );
        });
        button.addEventListener(DomEventName.keydown, event => event.stopPropagation());
        return button;
    }

    #warningCount(deck)
    {
        if (deck.readOnly || deck.kind === workspaceTable.allKind)
        {
            return 0;
        }
        return DeckRuleBreaks(deck, this.#state.cards).length;
    }

    // Test deck plays whatever the deck holds; broken rules only show as a warning.
    #testDeck(deckId)
    {
        const deck = resolveStudioDeck(this.#state, deckId);
        const breaks = deck && !deck.readOnly
            ? DeckRuleBreaks(deck, this.#state.cards)
            : [];
        if (breaks.length)
        {
            const classLabel = classId => resolveStudioDeck(
                this.#state,
                `${ClassDeckPrefix}${classId}`,
            )?.name ?? classId;
            this.#ctx.toast?.(StudioText(
                MenuText.testWarn,
                {
                    deck: deck.name,
                    count: breaks.length,
                    first: RuleBreakText(breaks[0], classLabel),
                },
            ));
        }
        this.#ctx.testDeck(deckId);
    }

    #nextCustomDeckId(deckId)
    {
        const decks = this.#state.customDecks || [];
        return decks[decks.findIndex(deck => deck.id === deckId) + 1]?.id ?? null;
    }

    #focusRow(deckId)
    {
        const selector = `[data-${DECK_ID_ATTRIBUTE}="${CSS.escape(deckId)}"] .${tileTable.classes.main}`;
        this.#list.querySelector(selector)?.focus();
    }

    // Reorders through the deck list and keeps the keyboard focus on the moved tile.
    #reorderDeck(reorder, deckId, argument)
    {
        const decks = this.#state.customDecks || [];
        const next = reorder(decks, deckId, argument);
        if (next === decks)
        {
            return;
        }
        this.#commit(next);
        this.#focusRow(deckId);
    }

    #menuHandlers(deck)
    {
        return {
            open: () => this.open(deck.id),
            rename: () => this.#startRename(deck),
            duplicate: () => this.#duplicate(deck),
            assignClass: classId => this.#assignClass(deck, classId),
            assignList: targetId => this.#mergeInto(deck, targetId),
            setActive: () => this.#toggleActive(deck),
            test: () => this.#testDeck(deck.id),
            export: () => this.#exportDeck(deck),
            defaultRules: () => this.#ctx.openDefaultRules?.(),
            delete: () => this.#confirmRemoveDeck(deck),
        };
    }

    #startRename(deck)
    {
        this.open(deck.id);
        this.#nameInput.focus();
        this.#nameInput.select();
    }

    #duplicate(deck)
    {
        const name = UniqueDeckName(
            this.#state.customDecks || [],
            StudioText(TextKey.copiedName, { name: deck.name }),
        );
        const copy = DuplicateDeck(this.#state, deck.id, name);
        this.#commit(copy.customDecks);
        this.open(copy.deck.id);
        this.#ctx.toast?.(StudioText(
            MenuText.duplicated,
            {
                name: deck.name,
                copy: copy.deck.name,
            },
        ));
    }

    #assignClass(deck, classId)
    {
        this.mutateDeck(deck.id, decks => AssignDeckClass(decks, deck.id, classId));
        const className = resolveStudioDeck(this.#state, `${ClassDeckPrefix}${classId}`)?.name;
        this.#ctx.toast?.(StudioText(
            classId
                ? MenuText.classAssigned
                : MenuText.classCleared,
            {
                deck: deck.name,
                class: className,
            },
        ));
    }

    #mergeInto(deck, targetId)
    {
        this.#commit(MergeDeckInto(this.#state.customDecks, deck.id, targetId));
        this.#ctx.toast?.(StudioText(
            MenuText.listMerged,
            {
                deck: deck.name,
                target: resolveStudioDeck(this.#state, targetId)?.name,
            },
        ));
    }

    #toggleActive(deck)
    {
        const becomesActive = !deck.isActiveDeckList;
        this.mutateDeck(deck.id, decks => ToggleActiveDeck(decks, deck.id));
        this.#ctx.toast?.(StudioText(
            becomesActive
                ? MenuText.activeSet
                : MenuText.activeCleared,
            { deck: deck.name },
        ));
    }

    #exportDeck(deck)
    {
        DownloadDeckBundle(this.#document, deck, DeckExportBundle(this.#state, deck));
        this.#ctx.toast?.(StudioText(
            MenuText.exported,
            { name: deck.name },
        ));
    }

    async #confirmRemoveDeck(deck)
    {
        const confirmed = await ConfirmDeckChange(
            this.#document,
            {
                heading: StudioText(TextKey.confirmHeading),
                note: StudioText(
                    TextKey.confirmNote,
                    {
                        name: deck.name,
                        count: cardCountText(deck.cardIds.length),
                    },
                ),
                confirmText: StudioText(TextKey.confirmYes),
                cancelText: StudioText(TextKey.confirmNo),
            },
        );
        if (!confirmed)
        {
            return;
        }
        this.#commit(this.#state.customDecks.filter(row => row.id !== deck.id));
        this.#ctx.toast?.(StudioText(
            TextKey.deckRemoved,
            { name: deck.name },
        ));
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

    /** Opens a deck in the right pane; the left gallery stays as it is. */
    open(deckId)
    {
        this.#ctx.openDeck(deckId);
    }

    #paintName(deck)
    {
        const hasDeck = Boolean(deck);
        this.#nameInput.hidden = !hasDeck;
        if (!hasDeck)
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

    /**
     * Edits one deck through change(decks, deckId). A built-in list is copied first, so the
     * edit lands in an editable custom deck, which then opens unless open is false. Returns the
     * edited deck id.
     */
    mutateDeck(deckId, change, { open = true } = {})
    {
        const known = this.#copies.get(deckId);
        const redirected = Boolean(known) && Boolean(resolveStudioDeck(this.#state, known));
        const target = EnsureEditableDeck(
            this.#state,
            redirected
                ? known
                : deckId,
        );
        if (!target)
        {
            return null;
        }
        this.#commit(change(target.customDecks, target.deckId));
        if (target.copied)
        {
            this.#copies.set(deckId, target.deckId);
            this.#announceCopy(deckId, target.deckId);
        }
        if ((target.copied || redirected) && open)
        {
            this.open(target.deckId);
        }
        return target.deckId;
    }

    #announceCopy(sourceId, copyId)
    {
        const source = resolveStudioDeck(this.#state, sourceId);
        const copy = resolveStudioDeck(this.#state, copyId);
        this.#ctx.toast?.(StudioText(
            TextKey.copied,
            {
                name: source?.name,
                copy: copy?.name,
            },
        ));
    }

    // The File > New deck dialog when the page gives one; else a blank deck as before.
    #startNewDeck()
    {
        if (this.#ctx.newDeck)
        {
            this.#ctx.newDeck();
            return;
        }
        this.#createDeck();
    }

    /** Adds a deck made by the File menu ({ deck, customDecks }) and opens it. */
    adoptDeck(created)
    {
        this.#commit(created.customDecks);
        this.open(created.deck.id);
    }

    /** Adopts an imported deck bundle, adding any bundled custom cards not yet in the workspace. */
    adoptImportedDeck(imported)
    {
        this.#ctx.pushHistory();
        if (imported.importedCards?.length)
        {
            this.#state.cards = [
                ...(this.#state.cards || []),
                ...imported.importedCards,
            ];
        }
        MigrateDecksIntoStore([
            {
                ...imported.deck,
                itemKeys: imported.deckItemKeys,
            },
        ]);
        this.#state.customDecks = imported.customDecks;
        this.#ctx.saveDraft({ autoName: false });
        this.#ctx.syncAllViews();
        this.open(imported.deck.id);
    }

    /** Renames a deck by id (copying a built-in list first). */
    renameDeck(deckId, name)
    {
        return this.mutateDeck(
            deckId,
            (decks, targetId) => RenameDeck(
                decks,
                targetId,
                name,
            ),
        );
    }

    /** Confirms and deletes a custom deck by id. */
    deleteDeck(deckId)
    {
        const deck = resolveStudioDeck(this.#state, deckId);
        if (!deck || deck.readOnly)
        {
            return Promise.resolve();
        }
        return this.#confirmRemoveDeck(deck);
    }

    /** Downloads a deck's JSON export bundle. */
    exportDeck(deckId)
    {
        const deck = resolveStudioDeck(this.#state, deckId);
        if (deck)
        {
            this.#exportDeck(deck);
        }
    }

    /** Tests a deck in the sandbox, warning if any deck rules fail. */
    testDeck(deckId)
    {
        this.#testDeck(deckId);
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
        if (!deck)
        {
            return;
        }
        this.mutateDeck(
            deck.id,
            (decks, targetId) => RenameDeck(decks, targetId, name),
        );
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
        this.#wireDragSource(tile, card);
        this.#paintToggle(toggle, this.#toggleDeck());
    }

    /** Repaints the header's Save button after a Save or any dirty-state change. */
    refreshSave()
    {
        this.#header.refreshSave();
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
        const visible = Boolean(deck) && deck.kind !== workspaceTable.allKind;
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
        toggle.setAttribute(DomAttr.ariaLabel, title);
    }

    #wireDragSource(tile, card)
    {
        tile.draggable = true;
        if (this.#dragBound.has(tile))
        {
            return;
        }
        this.#dragBound.add(tile);
        tile.addEventListener(DomEventName.dragstart, (event) =>
        {
            const selected = [...this.#ctx.selectedCardIds()];
            this.#dragIds = selected.includes(card.id)
                ? [...selected]
                : [card.id];
            event.dataTransfer.effectAllowed = DropEffect.copy;
            event.dataTransfer.setData(workspaceTable.dragType, JSON.stringify(this.#dragIds));
        });
        tile.addEventListener(DomEventName.dragend, () =>
        {
            this.#dragIds = [];
            this.#clearDropHighlights();
        });
    }

    #clearDropHighlights()
    {
        const lit = this.#document.querySelectorAll(`.${classes.dropTarget}`);
        for (const node of lit)
        {
            node.classList.remove(classes.dropTarget);
        }
    }

    #draggedCardIds(event)
    {
        if (this.#dragIds.length)
        {
            return this.#dragIds;
        }
        const raw = event?.dataTransfer?.getData?.(workspaceTable.dragType);
        if (!raw)
        {
            return [];
        }
        try
        {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed)
                ? parsed.filter(id => typeof id === 'string' && id)
                : [];
        }
        catch
        {
            return raw.split(',').filter(Boolean);
        }
    }

    #canDrop(deckId, event)
    {
        const deck = resolveStudioDeck(this.#state, deckId);
        const ids = this.#draggedCardIds(event);
        return ids.length > 0 && Boolean(deck) && deck.kind !== workspaceTable.allKind;
    }

    // A row takes the drop for its own deck; the panel takes it for the open deck.
    #wireDropTarget(element, deckIdOf, isRow)
    {
        const stop = event => isRow && event.stopPropagation();
        element.addEventListener(DomEventName.dragover, (event) =>
        {
            stop(event);
            if (!this.#canDrop(deckIdOf(), event))
            {
                return;
            }
            event.preventDefault();
            event.dataTransfer.dropEffect = DropEffect.copy;
            element.classList.add(classes.dropTarget);
        });
        element.addEventListener(DomEventName.dragleave, (event) =>
        {
            if (!element.contains(event.relatedTarget))
            {
                element.classList.remove(classes.dropTarget);
            }
        });
        element.addEventListener(DomEventName.drop, (event) =>
        {
            stop(event);
            element.classList.remove(classes.dropTarget);
            if (this.#canDrop(deckIdOf(), event))
            {
                event.preventDefault();
                this.#dropCards(deckIdOf(), event);
            }
        });
    }

    #dropCards(deckId, event)
    {
        const ids = this.#draggedCardIds(event);
        this.#dragIds = [];
        let added = 0;
        const targetId = this.mutateDeck(deckId, (decks, id) =>
        {
            const result = AddCardsToDeck(decks, id, ids);
            added = result.added;
            return result.customDecks;
        });
        const deck = resolveStudioDeck(this.#state, targetId);
        const key = added
            ? TextKey.dropped
            : TextKey.dropNone;
        this.#ctx.toast?.(StudioText(
            key,
            {
                count: cardCountText(added),
                deck: deck?.name,
            },
        ));
    }

    #toggleCard(card)
    {
        const deck = this.#openDeck();
        if (!deck || deck.kind === workspaceTable.allKind)
        {
            return;
        }
        try
        {
            const holdsCard = deck.cardIds.includes(card.id);
            const result = { added: !holdsCard };
            const editedId = this.mutateDeck(deck.id, (decks, targetId) =>
            {
                const toggled = ToggleCardInDeck(
                    {
                        ...this.#state,
                        customDecks: decks,
                    },
                    targetId,
                    card.id,
                );
                return toggled.customDecks;
            });
            this.#ctx.toast?.(StudioText(
                result.added
                    ? TextKey.added
                    : TextKey.removed,
                {
                    card: card.name,
                    deck: resolveStudioDeck(this.#state, editedId)?.name,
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
// getGallery, getPanelElement, selectedCardIds, isDecksUnsaved, save, testDeck, activeDeckId
// and openDeck that studio/studioUis.js passes.
export function initDeckWorkspace(ctx)
{
    return new DeckWorkspace(ctx);
}
