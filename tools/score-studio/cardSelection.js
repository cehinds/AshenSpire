// Gallery selection is independent of the inspector and survives filtering.
import { createCustomDeck } from './customDecks.js';
import { WithoutCopiesOf } from './deckCopies.js';
import { StudioText } from './studioText.js';
import {
    DomTag,
    DomEvent,
    InputType,
    DomAttr,
} from './studio/kit/dom.js';

// Page ids the selection toolbar creates or finds.
const SelectionId = Object.freeze(
    {
        Grid: 'cards-grid',
        Toolbar: 'card-selection-toolbar',
        Search: 'card-search',
    },
);
// Class names the toolbar, tiles and dialogs carry.
const SelectionClass = Object.freeze(
    {
        Toolbar: 'card-selection-toolbar',
        CountSlot: 'card-selection-count-slot',
        SelectionMode: 'is-card-selection-mode',
        Control: 'card-select-control',
        Checked: 'is-checked',
        BulkSelected: 'is-bulk-selected',
        Dialog: 'studio-modal card-selection-dialog',
        CardTile: 'studio-card-tile',
    },
);
// Selectors for the toolbar, tile boxes and dialog parts.
const SelectionSelector = Object.freeze(
    {
        Mode: '#card-selection-mode',
        Count: '#card-selection-count',
        Scope: '#card-selection-scope',
        Deck: '#card-selection-deck',
        FilterRow: '.filter-row',
        ModeOnly: '[data-selection-mode-only]',
        Options: '[data-selection-options]',
        NeedsSelection: '[data-needs-selection]',
        Action: '[data-selection-action]',
        DeleteAction: '[data-selection-action="delete"]',
        RemoveDeckAction: '[data-selection-action="remove-deck"]',
        CardBox: 'input[data-card-selection]',
        CardSelection: '[data-card-selection]',
        Control: '.card-select-control',
        CardTile: '.studio-card-tile',
        CardStage: '.studio-card-stage',
        DialogScope: '[data-dialog-scope]',
        DialogBody: '[data-dialog-body]',
        DialogApply: '[data-dialog-apply]',
        DialogCancel: '[data-dialog-cancel]',
        GeneratedNames: '[data-generated-names]',
        RemoveSummary: '[data-remove-summary]',
        DeckName: '[name="deck-name"]',
    },
);
// Id prefixes that mark subclass templates and added cards.
const CardIdPrefix = Object.freeze(
    {
        SubclassList: 'subclass-list.',
        Core: 'core.',
        Custom: 'custom.',
        Subclass: 'subclass.',
    },
);
// Each toolbar button's data-selection-action.
const SelectionAction = Object.freeze(
    {
        Visible: 'visible',
        Clear: 'clear',
        NewDeck: 'new-deck',
        Rename: 'rename',
        Balance: 'balance',
        Delete: 'delete',
        Add: 'add',
        RemoveDeck: 'remove-deck',
    },
);
const DIALOG_TITLE_ID_PREFIX = 'card-selection-dialog-title-';
// The rename dialog's fields, read into renameSelectedCards options.
const RENAME_FIELDS = Object.freeze(
    [
        'prefix',
        'suffix',
        'pattern',
        'start',
    ],
);

const unique = ids => [...new Set(ids || [])];
/** Selection mode never leaves an invisible actionable selection behind. */
export function createCardSelectionMode()
{
    let enabled = false;
    const selected = new Set();
    return {
        selected,
        get enabled()
        {
            return enabled;
        },
        setEnabled(value)
        {
            enabled = value === true;
            if (!enabled)
            {
                selected.clear();
            }
        },
        toggle(id, checked)
        {
            if (!enabled)
            {
                return;
            }
            if (checked ?? !selected.has(id))
            {
                selected.add(id);
            }
            else
            {
                selected.delete(id);
            }
        },
    };
}

export const selectedCards = (cards, ids) =>
{
    const wanted = new Set(ids || []);
    return (cards || []).filter(card => wanted.has(card.id));
};

export function addSelectedCardsToDeck(decks, deckId, ids)
{
    if (!(decks || []).some(deck => deck.id === deckId))
    {
        throw new Error(StudioText('gallery.decks.chooseFirst'));
    }
    if (deckId.startsWith(CardIdPrefix.SubclassList))
    {
        throw new Error(StudioText('gallery.selection.templateDeck'));
    }
    return decks.map(deck =>
    {
        if (deck.id !== deckId)
        {
            return deck;
        }
        const held = new Set(deck.cardIds || []);
        const cleared = WithoutCopiesOf(deck, ids.filter(id => !held.has(id)));
        return { ...cleared, cardIds: unique([...(deck.cardIds || []), ...ids]) };
    });
}

export function removeSelectedCardsFromDeck(decks, deckId, ids)
{
    if (!(decks || []).some(deck => deck.id === deckId))
    {
        throw new Error(StudioText('gallery.decks.chooseFirst'));
    }
    if (deckId.startsWith(CardIdPrefix.SubclassList))
    {
        throw new Error(StudioText('gallery.decks.chooseCustom'));
    }
    const wanted = new Set(ids || []);
    return decks.map(deck =>
        deck.id === deckId
            ? {
                ...WithoutCopiesOf(deck, ids || []),
                cardIds: (deck.cardIds || []).filter(id => !wanted.has(id)),
            }
            : deck
    );
}

/** Pattern accepts {name} and {n}; numbering follows gallery order, never hidden filter state. */
export function renameSelectedCards(
    cards,
    ids,
    { prefix = '', suffix = '', pattern = '', start = 1 } = {},
)
{
    if (!Number.isInteger(Number(start)) || Number(start) < 0)
    {
        throw new Error(StudioText('gallery.dialog.badStart'));
    }
    const wanted = new Set(ids || []);
    let number = Number(start);
    return (cards || []).map(card =>
    {
        if (!wanted.has(card.id))
        {
            return card;
        }
        const stem = pattern
            ? String(pattern).replaceAll('{name}', () => card.name).replaceAll(
                '{n}',
                String(number),
            )
            : card.name;
        const name = `${prefix}${stem}${suffix}`.trim();
        number++;
        if (!name || name.length > 120)
        {
            throw new Error(StudioText('gallery.dialog.badLength'));
        }
        return { ...card, name, _autoName: false, _edited: true };
    });
}

export function isAddedCard(card)
{
    // The shipped Core fixtures stay protected even if an earlier operation marked one generated.
    return !!card && !card.id?.startsWith(CardIdPrefix.Core)
        && !!(card._custom || card._generated || card.id?.startsWith(CardIdPrefix.Custom)
            || card.id?.startsWith(CardIdPrefix.Subclass));
}

/** Exact, already-authorized removal plan, including every deck/catalog reference.
 * Ordinary Delete actions must use removeAddedCardsFromState for Core protection. */
export function removeCardsAndReferences(state, ids)
{
    const removedIds = selectedCards(state.cards, ids).map(card => card.id);
    const removed = new Set(removedIds);
    if (!removed.size)
    {
        return { nextState: state, removedIds };
    }
    const cards = state.cards.filter(card => !removed.has(card.id));
    const cleanMetadata = rows => (rows || []).filter(row => !removed.has(row.cardId));
    const customDecks = (state.customDecks || []).map(deck => ({
        ...deck,
        cardIds: (deck.cardIds || []).filter(id => !removed.has(id)),
        ...(Array.isArray(deck.subclassMetadata)
            ? { subclassMetadata: cleanMetadata(deck.subclassMetadata) }
            : {}),
    })).filter(deck => !deck.id?.startsWith(CardIdPrefix.SubclassList) || deck.cardIds.length);
    const deckIds = new Set(customDecks.map(deck => deck.id));
    const removedDeckIds = new Set(
        (state.customDecks || []).filter(deck => !deckIds.has(deck.id)).map(deck => deck.id),
    );
    let subclassCatalog = state.subclassCatalog;
    if (subclassCatalog)
    {
        const lists = (subclassCatalog.lists || []).map(list => ({
            ...list,
            cardIds: list.cardIds.filter(id => !removed.has(id)),
        })).filter(list => list.cardIds.length);
        subclassCatalog = lists.length
            ? {
                ...subclassCatalog,
                lists,
                ...(Array.isArray(subclassCatalog.cards)
                    ? { cards: subclassCatalog.cards.filter(card => !removed.has(card.id)) }
                    : {}),
                ...(Array.isArray(subclassCatalog.metadata)
                    ? { metadata: cleanMetadata(subclassCatalog.metadata) }
                    : {}),
            }
            : null;
    }
    const withoutIds = map =>
        Object.fromEntries(Object.entries(map || {}).filter(([id]) => !removed.has(id)));
    const nextState = {
        ...state,
        cards,
        customDecks,
        subclassCatalog,
        customClasses: (state.customClasses || []).map(row =>
            removedDeckIds.has(row.deckId) ? { ...row, deckId: null } : row
        ),
        // The caller picks any replacement for a removed active card.
        selectedCardId: removed.has(state.selectedCardId)
            ? null
            : state.selectedCardId,
        ...(state.baselineRanks ? { baselineRanks: withoutIds(state.baselineRanks) } : {}),
        ...(state.scoring?.overrides
            ? { scoring: { ...state.scoring, overrides: withoutIds(state.scoring.overrides) } }
            : {}),
        ...(state.sandbox?.customCardId && removed.has(state.sandbox.customCardId)
            ? { sandbox: { ...state.sandbox, customCardId: null } }
            : {}),
    };
    return { nextState, removedIds };
}

/** Normal deletion protects authored cards; explicit Advanced trims authorize
 * their exact removedIds separately, then share the same reference cleanup. */
export function removeAddedCardsFromState(state, ids)
{
    const chosen = selectedCards(state.cards, ids);
    const protectedIds = chosen.filter(card => !isAddedCard(card)).map(card => card.id);
    return {
        ...removeCardsAndReferences(state, chosen.filter(isAddedCard).map(card => card.id)),
        protectedIds,
    };
}

/** ctx callbacks own selected auto-naming and balancing; local edits get one undo point. */
export function initCardSelectionUi(ctx)
{
    const { state, pushHistory, saveDraft, syncAllViews, toast, getFilteredCards } = ctx;
    const document = ctx.document || globalThis.document;
    const mode = createCardSelectionMode(), selected = mode.selected;
    const grid = document.getElementById(SelectionId.Grid);
    if (!grid)
    {
        throw new Error('Card selection requires #cards-grid.');
    }
    const toolbar = document.createElement(DomTag.Section);
    toolbar.id = SelectionId.Toolbar;
    toolbar.className = SelectionClass.Toolbar;
    toolbar.setAttribute(DomAttr.ariaLabel, StudioText('gallery.selection.toolbarLabel'));
    toolbar.innerHTML =
        `<div class="filter-row"><label class="card-selection-mode-control"><input type="checkbox" id="card-selection-mode" aria-label="${
            StudioText('gallery.selection.select')
        }" /> <span>${StudioText('gallery.selection.select')}</span></label>
    <button type="button" class="s-btn s-btn-sm" data-selection-action="visible" data-selection-mode-only>${
        StudioText('gallery.selection.selectVisible')
    }</button>
    <button type="button" class="s-btn s-btn-sm" data-selection-action="clear" data-selection-mode-only>${
        StudioText('gallery.selection.clear')
    }</button>
    <output id="card-selection-count" aria-live="polite" data-selection-mode-only>${
        StudioText('gallery.selection.countStart')
    }</output></div>
    <p id="card-selection-scope" class="studio-muted">${StudioText('gallery.selection.hint')}</p>
    <div class="filter-row" data-selection-options><label for="card-selection-deck">${
        StudioText('gallery.selection.deck')
    }</label><select id="card-selection-deck" aria-label="${
        StudioText('gallery.selection.deckLabel')
    }"></select>
    <button type="button" class="s-btn" data-selection-action="add" data-needs-selection>${
        StudioText('gallery.selection.addToDeck')
    }</button>
    <button type="button" class="s-btn" data-selection-action="remove-deck" data-needs-selection>${
        StudioText('gallery.selection.removeFromDeck')
    }</button>
    <button type="button" class="s-btn" data-selection-action="new-deck">${
        StudioText('gallery.selection.newDeck')
    }</button></div>
    <div class="filter-row" data-selection-options><button type="button" class="s-btn" data-selection-action="rename" data-needs-selection>${
        StudioText('gallery.selection.rename')
    }</button>
    <button type="button" class="s-btn" data-selection-action="balance" data-needs-selection>${
        StudioText('gallery.selection.balance')
    }</button>
    <button type="button" class="s-btn s-btn-warn" data-selection-action="delete" data-needs-selection>${
        StudioText('gallery.selection.removeAdded')
    }</button></div>`;
    grid.before(toolbar);
    const el = selector => toolbar.querySelector(selector);
    const modeInput = el(SelectionSelector.Mode);
    const countOutput = el(SelectionSelector.Count);
    const countSlot = document.createElement(DomTag.Span);
    countSlot.className = SelectionClass.CountSlot;
    countSlot.append(countOutput);
    modeInput.closest('label').append(countSlot);
    const searchRow = document.getElementById(SelectionId.Search)?.closest(
        SelectionSelector.FilterRow,
    );
    if (searchRow)
    {
        searchRow.prepend(modeInput.closest('label'));
    }
    const deckSelect = el(SelectionSelector.Deck);
    let dialogNumber = 0;
    const selectedIds = () => selectedCards(state.cards, selected).map(card => card.id);
    const scopeText = ids =>
    {
        const visible = new Set((getFilteredCards?.() || state.cards).map(card => card.id));
        const hidden = ids.filter(id => !visible.has(id)).length;
        const tokens = { count: ids.length, hidden };
        if (ids.length === 1)
        {
            return hidden
                ? StudioText('gallery.scope.oneHidden', tokens)
                : StudioText('gallery.scope.one', tokens);
        }
        return hidden
            ? StudioText('gallery.scope.manyHidden', tokens)
            : StudioText('gallery.scope.many', tokens);
    };
    const changed = () =>
    {
        saveDraft?.({ autoName: false });
        syncAllViews?.();
        refresh();
    };
    const selectionChanged = () =>
    {
        refresh();
        ctx.onSelectionChange?.(selectedIds());
    };
    function refresh()
    {
        const existing = new Set(state.cards.map(card => card.id));
        for (const id of selected)
        {
            if (!existing.has(id))
            {
                selected.delete(id);
            }
        }
        const ids = selectedIds();
        modeInput.checked = mode.enabled;
        toolbar.hidden = !mode.enabled;
        grid.classList.toggle(SelectionClass.SelectionMode, mode.enabled);
        for (const control of toolbar.querySelectorAll(SelectionSelector.ModeOnly))
        {
            control.hidden = !mode.enabled;
        }
        countOutput.textContent = String(ids.length);
        countOutput.setAttribute(
            DomAttr.ariaLabel,
            StudioText('gallery.selection.countLabel', { count: ids.length }),
        );
        countOutput.title = scopeText(ids);
        countOutput.hidden = !ids.length;
        el(SelectionSelector.Scope).hidden = !ids.length;
        for (const row of toolbar.querySelectorAll(SelectionSelector.Options))
        {
            row.hidden = !ids.length;
        }
        el(SelectionSelector.Scope).textContent = ids.length
            ? StudioText('gallery.scope.actions', { scope: scopeText(ids) })
            : StudioText('gallery.selection.hint');
        for (const button of toolbar.querySelectorAll(SelectionSelector.NeedsSelection))
        {
            button.disabled = !ids.length;
        }
        const removeButton = el(SelectionSelector.DeleteAction);
        const removable = selectedCards(state.cards, ids).filter(isAddedCard).length;
        removeButton.disabled = !removable;
        removeButton.title = ids.length && !removable
            ? StudioText('gallery.selection.protectedTitle')
            : StudioText('gallery.selection.removeTitle');
        const previousDeck = deckSelect.value;
        deckSelect.replaceChildren();
        for (
            const deck of (state.customDecks || []).filter(row =>
                !row.id?.startsWith(CardIdPrefix.SubclassList)
            )
        )
        {
            const option = document.createElement(DomTag.Option);
            option.value = deck.id;
            option.textContent = deck.name;
            deckSelect.append(option);
        }
        if (!deckSelect.options.length)
        {
            const option = document.createElement(DomTag.Option);
            option.value = '';
            option.textContent = StudioText('gallery.selection.noDecks');
            deckSelect.append(option);
        }
        if ([...deckSelect.options].some(option => option.value === previousDeck))
        {
            deckSelect.value = previousDeck;
        }
        el(SelectionSelector.RemoveDeckAction).disabled = !ids.length || !deckSelect.value;
        for (const box of grid.querySelectorAll(SelectionSelector.CardBox))
        {
            box.checked = mode.enabled && selected.has(box.dataset.cardSelection);
            const control = box.closest(SelectionSelector.Control);
            control.hidden = !mode.enabled;
            control.classList.toggle(SelectionClass.Checked, box.checked);
            const tile = box.closest(SelectionSelector.CardTile);
            tile?.classList.toggle(SelectionClass.BulkSelected, box.checked);
        }
    }
    function makeDialog(title, body, buttonText, apply, ids = [])
    {
        const dialog = document.createElement(DomTag.Dialog);
        dialog.className = SelectionClass.Dialog;
        const titleId = `${DIALOG_TITLE_ID_PREFIX}${++dialogNumber}`;
        dialog.setAttribute(DomAttr.ariaLabelledBy, titleId);
        dialog.innerHTML =
            `<form><h3 id="${titleId}"></h3><p class="studio-muted" data-dialog-scope></p><div data-dialog-body></div><div class="filter-row"><button type="button" class="s-btn" data-dialog-cancel>${
                StudioText('gallery.dialog.cancel')
            }</button><button type="submit" class="s-btn s-btn-primary" data-dialog-apply></button></div></form>`;
        dialog.querySelector('h3').textContent = title;
        dialog.querySelector(SelectionSelector.DialogScope).textContent = ids.length
            ? scopeText(ids)
            : '';
        dialog.querySelector(SelectionSelector.DialogBody).innerHTML = body;
        dialog.querySelector(SelectionSelector.DialogApply).textContent = buttonText;
        dialog.querySelector(SelectionSelector.DialogCancel).addEventListener(
            DomEvent.Click,
            () => dialog.close(),
        );
        dialog.querySelector('form').addEventListener(DomEvent.Submit, event =>
        {
            event.preventDefault();
            try
            {
                apply(dialog);
                dialog.close();
            }
            catch (error)
            {
                toast?.(error.message);
            }
        });
        dialog.addEventListener(DomEvent.Close, () => dialog.remove());
        document.body.append(dialog);
        dialog.showModal();
        return dialog;
    }
    function newDeck(ids = selectedIds())
    {
        makeDialog(
            StudioText('gallery.dialog.createTitle'),
            `<label>${
                StudioText('gallery.dialog.deckName')
            }<input name="deck-name" required maxlength="80" value="${
                StudioText('gallery.decks.defaultName')
            }" /></label>`,
            ids.length
                ? StudioText('gallery.dialog.createAndAdd')
                : StudioText('gallery.dialog.create'),
            dialog =>
            {
                const name = dialog.querySelector(SelectionSelector.DeckName).value.trim();
                if (!name)
                {
                    throw new Error(StudioText('gallery.dialog.enterName'));
                }
                const available = new Set(state.cards.map(card => card.id));
                const deck = createCustomDeck({
                    name,
                    cardIds: ids.filter(id => available.has(id)),
                }, new Set((state.customDecks || []).map(row => row.id)));
                pushHistory();
                state.customDecks = [...(state.customDecks || []), deck];
                changed();
                deckSelect.value = deck.id;
                toast?.(StudioText(
                    'gallery.dialog.created',
                    { name: deck.name, count: deck.cardIds.length },
                ));
            },
            ids,
        );
    }
    function rename(ids)
    {
        const dialog = makeDialog(
            StudioText('gallery.dialog.renameTitle'),
            `<div class="gen-grid"><label>${
                StudioText('gallery.dialog.prefix')
            }<input name="prefix" maxlength="80" /></label><label>${
                StudioText('gallery.dialog.suffix')
            }<input name="suffix" maxlength="80" /></label><label>${
                StudioText('gallery.dialog.pattern')
            }<input name="pattern" placeholder="${
                StudioText('gallery.dialog.patternPlaceholder')
            }" maxlength="120" /></label><label>${
                StudioText('gallery.dialog.start')
            }<input name="start" type="number" min="0" value="1" /></label></div><p class="studio-muted">${
                StudioText('gallery.dialog.renameHint')
            }</p><button type="button" class="s-btn" data-generated-names>${
                StudioText('gallery.dialog.generate')
            }</button>`,
            StudioText('gallery.dialog.applyNames'),
            modal =>
            {
                const options = Object.fromEntries(
                    RENAME_FIELDS.map(
                        key => [key, modal.querySelector(`[name="${key}"]`).value],
                    ),
                );
                const cards = renameSelectedCards(state.cards, ids, options);
                if (!cards.some((card, i) => card.name !== state.cards[i].name))
                {
                    throw new Error(StudioText('gallery.dialog.noChange'));
                }
                pushHistory();
                state.cards = cards;
                for (const card of selectedCards(state.cards, ids))
                {
                    ctx.prepareSubclassEdit?.(card);
                }
                changed();
                toast?.(StudioText('gallery.dialog.renamed', { count: ids.length }));
            },
            ids,
        );
        const auto = dialog.querySelector(SelectionSelector.GeneratedNames);
        auto.disabled = !ctx.applyAutoNames;
        auto.addEventListener(DomEvent.Click, () =>
        {
            dialog.close();
            ctx.applyAutoNames?.([...ids]);
        });
    }
    function removeAdded(ids)
    {
        const plan = removeAddedCardsFromState(state, ids);
        if (!plan.removedIds.length)
        {
            return toast?.(StudioText('gallery.dialog.protected'));
        }
        const body = `<p data-remove-summary></p><p class="studio-muted">${
            StudioText('gallery.dialog.removeHint')
        }</p>`;
        const dialog = makeDialog(
            StudioText('gallery.dialog.removeTitle'),
            body,
            StudioText('gallery.dialog.removeButton', { count: plan.removedIds.length }),
            () =>
            {
                const current = removeAddedCardsFromState(state, ids);
                if (!current.removedIds.length)
                {
                    return;
                }
                const changes = Object.fromEntries(
                    Object.entries(current.nextState).filter(([key, value]) =>
                        value !== state[key]
                    ),
                );
                pushHistory();
                Object.assign(state, changes);
                for (const id of current.removedIds)
                {
                    selected.delete(id);
                }
                ctx.onCardsRemoved?.(current.removedIds);
                changed();
                toast?.(StudioText('gallery.dialog.removed', { count: current.removedIds.length }));
            },
            ids,
        );
        const summaryTokens = {
            count: plan.removedIds.length,
            protected: plan.protectedIds.length,
        };
        dialog.querySelector(SelectionSelector.RemoveSummary).textContent = plan.protectedIds.length
            ? StudioText('gallery.dialog.removeSummaryKeep', summaryTokens)
            : StudioText('gallery.dialog.removeSummary', summaryTokens);
    }
    function selectVisible()
    {
        mode.setEnabled(true);
        const available = new Set(state.cards.map(card => card.id));
        for (const card of getFilteredCards?.() || state.cards)
        {
            if (available.has(card.id))
            {
                mode.toggle(card.id, true);
            }
        }
        selectionChanged();
    }
    function withSelection(action)
    {
        const ids = selectedIds();
        if (!ids.length)
        {
            return toast?.(StudioText('gallery.selection.needOne'));
        }
        return action(ids);
    }
    toolbar.addEventListener(DomEvent.Click, event =>
    {
        const action = event.target.closest(SelectionSelector.Action)?.dataset.selectionAction;
        if (!action)
        {
            return;
        }
        const ids = selectedIds();
        try
        {
            if (action === SelectionAction.Visible)
            {
                selectVisible();
            }
            else if (action === SelectionAction.Clear)
            {
                selected.clear();
                selectionChanged();
            }
            else if (action === SelectionAction.NewDeck)
            {
                newDeck(ids);
            }
            else if (action === SelectionAction.Rename)
            {
                rename(ids);
            }
            else if (action === SelectionAction.Balance)
            {
                ctx.openBalanceSelection?.([...ids]);
            }
            else if (action === SelectionAction.Delete)
            {
                removeAdded(ids);
            }
            else if (action === SelectionAction.Add || action === SelectionAction.RemoveDeck)
            {
                if (!ids.length)
                {
                    return;
                }
                if (!deckSelect.value)
                {
                    return newDeck(ids);
                }
                const deck = state.customDecks.find(row => row.id === deckSelect.value);
                const decks = action === SelectionAction.Add
                    ? addSelectedCardsToDeck(state.customDecks, deckSelect.value, ids)
                    : removeSelectedCardsFromDeck(state.customDecks, deckSelect.value, ids);
                pushHistory();
                state.customDecks = decks;
                changed();
                toast?.(
                    action === SelectionAction.Add
                        ? StudioText('gallery.selection.addedToDeck', { deck: deck.name })
                        : StudioText('gallery.selection.removedFromDeck', { deck: deck.name }),
                );
            }
        }
        catch (error)
        {
            toast?.(error.message);
        }
    });
    modeInput.addEventListener(DomEvent.Change, event =>
    {
        mode.setEnabled(event.target.checked);
        selectionChanged();
    });
    function decorateTile(tile, def)
    {
        if (
            !def?.id || !tile.classList.contains(SelectionClass.CardTile)
            || !state.cards.some(card => card.id === def.id)
        )
        {
            return;
        }
        if (tile.querySelector(SelectionSelector.CardSelection))
        {
            return;
        }
        const stage = tile.querySelector(SelectionSelector.CardStage);
        if (!stage)
        {
            return;
        }
        const label = document.createElement(DomTag.Label);
        label.className = SelectionClass.Control;
        label.hidden = !mode.enabled;
        label.title = StudioText('gallery.selection.selectCard', { name: def.name });
        const box = document.createElement(DomTag.Input);
        box.type = InputType.checkbox;
        box.dataset.cardSelection = def.id;
        box.checked = mode.enabled && selected.has(def.id);
        box.setAttribute(
            DomAttr.ariaLabel,
            StudioText('gallery.selection.selectCard', { name: def.name }),
        );
        const text = document.createElement(DomTag.Span);
        text.textContent = StudioText('gallery.selection.select');
        label.append(box, text);
        label.addEventListener(DomEvent.Click, event => event.stopPropagation());
        label.addEventListener(DomEvent.KeyDown, event => event.stopPropagation());
        box.addEventListener(DomEvent.Change, () =>
        {
            mode.toggle(def.id, box.checked);
            selectionChanged();
        });
        tile.append(label);
        label.classList.toggle(SelectionClass.Checked, box.checked);
        tile.classList.toggle(SelectionClass.BulkSelected, box.checked);
    }
    refresh();
    return {
        decorateTile,
        refresh,
        selectedIds,
        clear: () =>
        {
            selected.clear();
            selectionChanged();
        },
        selectVisible,
        deselect: ids =>
        {
            for (const id of ids)
            {
                selected.delete(id);
            }
            selectionChanged();
        },
        renameSelected: () => withSelection(rename),
        balanceSelected: () => withSelection(ids => ctx.openBalanceSelection?.([...ids])),
        removeAdded: () => withSelection(removeAdded),
        createDeckFromSelection: () => withSelection(newDeck),
        select: (ids, { replace = false } = {}) =>
        {
            if (replace)
            {
                selected.clear();
            }
            const available = new Set(state.cards.map(card => card.id));
            const chosen = [...ids].filter(id => available.has(id));
            if (chosen.length)
            {
                mode.setEnabled(true);
            }
            for (const id of chosen)
            {
                mode.toggle(id, true);
            }
            selectionChanged();
        },
        setMode: enabled =>
        {
            mode.setEnabled(enabled);
            selectionChanged();
        },
        isEnabled: () => mode.enabled,
        toolbar,
    };
}
