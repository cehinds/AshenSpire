// Compact deck membership rows for the dockable customization pane.
import { StaminaCostOf } from '../../src/model/chargedCost.js';
import { createCustomDeck } from './customDecks.js';
import {
    removeSelectedCardsFromDeck,
    selectedCards,
} from './cardSelection.js';
import { deckCatalogOptions, resolveStudioDeck } from './deckCatalog.js';
import { CreateDeckSelectionBar } from './deckSelectionBar.js';
import barTable from './deckSelectionBar.json' with { type: 'json' };
import {
    CopiesOf,
    SetCopies,
} from './deckCopies.js';
import sortTable from './deckSort.json' with { type: 'json' };
import {
    CompareCards,
    DeckStats,
    GroupFor,
    StatsText,
} from './deckSort.js';
import {
    DeckRuleBreaks,
    DefaultRules,
} from './deckRules.js';
import { DeckWithRules } from './deckRulesModel.js';
import { CreateDeckRulesSection } from './deckRulesSection.js';
import { RenderRuleChips } from './deckRulesUi.js';
import { DeckSelectionHandlers } from './deckSelectionHandlers.js';
import { StudioText } from './studioText.js';
import { RemoveItemsFromLoadout } from './loadoutStore.js';
import {
    DomTag,
    DomEvent,
    InputType,
    DomAttr,
} from './studio/kit/dom.js';

const RESET_TIP_KEY = 'gallery.deckRules.resetTip';
// How far one stepper click moves a card's copies, and the fewest a held card has.
const CopyStep = Object.freeze({
    Fewer: -1,
    More: 1,
});
const MIN_COPIES = 1;

// Class names the panel, its groups and rows carry.
const DeckListClass = Object.freeze(
    {
        Panel: 'deck-list-panel',
        Row: 'deck-list-row',
        CardMain: 'deck-list-card-main',
        CardName: 'deck-list-card-name',
        CardDetails: 'deck-list-card-details',
        Current: 'is-current',
        Remove: 's-btn s-btn-sm deck-list-remove',
        Group: 'deck-list-group',
        Muted: 'studio-muted',
        Member: 'deck-member',
        MemberHead: 'deck-member-head',
        MemberThumb: 'deck-member-thumb',
        MemberName: 'deck-member-name',
        MemberEffect: 'deck-member-effect',
        MemberCost: 'deck-member-cost',
        MemberBody: 'deck-member-body',
        Expanded: 'is-expanded',
        Copies: 'deck-member-copies',
        Stepper: 'deck-member-stepper',
        Step: 's-btn s-btn-sm deck-member-step',
    },
);
// The first line the card face draws is its main effect.
const FACE_LINE_SELECTOR = '.face-line';
const THUMB_SIGNATURE_KEY = 'thumbSignature';
// Selectors for the panel's own controls.
const DeckListSelector = Object.freeze(
    {
        Search: '[data-deck-search]',
        Groups: '[data-deck-groups]',
        Count: '[data-deck-count]',
        Note: '[data-deck-note]',
        SelectShown: '[data-deck-select-shown]',
        Manage: '[data-deck-manage]',
        Sort: '[data-deck-sort]',
        Stats: '[data-deck-stats]',
        Actions: '.deck-list-actions',
    },
);
// Data ids used when a card, item or catalog row leaves one out.
const DeckDefault = Object.freeze(
    {
        ClassId: 'colorless',
        CardType: 'card',
        ItemKind: 'item',
        Rarity: 'common',
        DeckId: 'class:colorless',
        CustomKind: 'custom',
        AllKind: 'all',
    },
);
const SUBCLASS_LIST_PREFIX = 'subclass-list.';
const CLASS_LIST_PREFIX = 'class:';

const label = text =>
    String(text || StudioText('gallery.deckList.otherGroup')).replace(/[_-]/g, ' ').replace(
        /\b\w/g,
        ch => ch.toUpperCase(),
    );
const unique = ids => [...new Set(ids || [])];
export const isSubclassTemplate = deck => !!deck?.id?.startsWith(SUBCLASS_LIST_PREFIX);

/** Membership and search are independent of the gallery's current filter. */
export function groupedDeckCards(state, deckId, query = '', sortMode = sortTable.defaultMode)
{
    const deck = resolveStudioDeck(state, deckId);
    if (!deck)
    {
        return { deck: null, total: 0, shown: 0, groups: [], missingIds: [] };
    }
    const byId = new Map((state.cards || []).map(card => [card.id, card]));
    const ids = unique(deck.cardIds), search = String(query).trim().toLowerCase();
    const groups = new Map(), missingIds = [];
    for (const id of ids)
    {
        const card = byId.get(id);
        if (!card)
        {
            missingIds.push(id);
            continue;
        }
        const classId = card.class || DeckDefault.ClassId,
            type = card.type || DeckDefault.CardType,
            custom = GroupFor(card, sortMode),
            key = custom?.key ?? `${classId}:${type}`;
        if (!groups.has(key))
        {
            groups.set(key, { key, classId, type, cards: [], total: 0, ...custom });
        }
        const group = groups.get(key);
        group.total++;
        if (
            !search
            || `${card.name} ${card.id} ${classId} ${type} ${card.rarity || ''}`.toLowerCase()
                .includes(search)
        )
        {
            group.cards.push(card);
        }
    }
    const byClassType = (a, b) => a.classId.localeCompare(b.classId) || a.type.localeCompare(b.type);
    const byOrder = (a, b) => typeof a.order === 'number'
        ? a.order - b.order
        : String(a.order).localeCompare(String(b.order));
    const visible = [...groups.values()].filter(group => group.cards.length).sort(
        sortMode === sortTable.defaultMode ? byClassType : byOrder,
    );
    for (const group of visible)
    {
        group.cards.sort(CompareCards);
    }
    return {
        deck,
        total: ids.length,
        shown: visible.reduce((sum, group) => sum + group.cards.length, 0),
        groups: visible,
        missingIds,
    };
}

/** A subclass template is copied to a regular deck before membership can change. */
export function createDeckFromSelection(state, name, ids)
{
    const cardIds = selectedCards(state.cards, ids).map(card => card.id);
    const deck = createCustomDeck(
        { name: String(name || '').trim() || StudioText('gallery.decks.defaultName'), cardIds },
        new Set((state.customDecks || []).map(row => row.id)),
    );
    return { deck, customDecks: [...(state.customDecks || []), deck] };
}

export function groupedDeckItems(state, deckId, query = '')
{
    const deck = resolveStudioDeck(state, deckId);
    if (!deck)
    {
        return { deck: null, total: 0, shown: 0, groups: [], missingKeys: [] };
    }
    const byKey = new Map((state.items || []).map(item => [item.key, item]));
    const keys = unique(deck.itemKeys), search = String(query).trim().toLowerCase();
    const groups = new Map(), missingKeys = [];
    for (const key of keys)
    {
        const item = byKey.get(key);
        if (!item)
        {
            missingKeys.push(key);
            continue;
        }
        const kind = item.kind || DeckDefault.ItemKind;
        if (!groups.has(kind))
        {
            groups.set(kind, { key: kind, kind, items: [], total: 0 });
        }
        const group = groups.get(kind);
        group.total++;
        if (
            !search
            || `${item.name} ${item.key} ${kind} ${item.rarity || ''}`.toLowerCase().includes(
                search,
            )
        )
        {
            group.items.push(item);
        }
    }
    const visible = [...groups.values()].filter(group => group.items.length).sort((a, b) =>
        a.kind.localeCompare(b.kind)
    );
    for (const group of visible)
    {
        group.items.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
    }
    return {
        deck,
        total: keys.length,
        shown: visible.reduce((sum, group) => sum + group.items.length, 0),
        groups: visible,
        missingKeys,
    };
}

export function copyDeckList(state, deckId, name)
{
    const source = resolveStudioDeck(state, deckId);
    if (!source)
    {
        throw new Error(StudioText('gallery.deckList.chooseCopy'));
    }
    const deck = createCustomDeck({
        name: String(name || '').trim()
            || StudioText('gallery.deckList.copyName', { name: source.name }),
        cardIds: source.cardIds || [],
        copies: source.copies,
        assignedClassId: source.assignedClassId || null,
        boxArt: source.boxArt,
    }, new Set((state.customDecks || []).map(row => row.id)));
    return { deck, customDecks: [...(state.customDecks || []), deck] };
}

// The deck's size, then how many the search shows and how many are missing, when they apply.
function deckCountText(view, noun, query, missing)
{
    const tokens = {
        count: view.total,
        noun,
        shown: view.shown,
        missing: missing.length,
    };
    const parts = [
        view.total === 1
            ? StudioText('gallery.deckList.countOne', tokens)
            : StudioText('gallery.deckList.countMany', tokens),
    ];
    if (query)
    {
        parts.push(StudioText('gallery.deckList.countShown', tokens));
    }
    if (missing.length)
    {
        parts.push(StudioText('gallery.deckList.countMissing', tokens));
    }
    return parts.join('');
}

// A group's name with its shown count, and the full count when the search hides some.
function groupHeading(group, shown, isItem)
{
    const name = isItem
        ? label(group.kind)
        : group.title ?? StudioText(
            'gallery.deckList.cardGroup',
            {
                class: label(group.classId),
                type: label(group.type),
            },
        );
    const tokens = {
        name,
        count: shown,
        total: group.total,
    };
    return shown !== group.total
        ? StudioText('gallery.deckList.groupPartial', tokens)
        : StudioText('gallery.deckList.group', tokens);
}

function emptyText(view, noun)
{
    if (!view.deck)
    {
        return StudioText('gallery.deckList.emptyNoDeck', { noun });
    }
    return view.total
        ? StudioText('gallery.deckList.emptyNoMatch', { noun })
        : StudioText('gallery.deckList.emptyDeck', { noun });
}

export function initDeckListPanel(ctx)
{
    const { state } = ctx;
    const document = ctx.document || globalThis.document;
    const element = document.createElement(DomTag.Section);
    element.className = DeckListClass.Panel;
    element.setAttribute(DomAttr.ariaLabel, StudioText('gallery.deckList.label'));
    element.innerHTML = `<div class="deck-list-heading"><h3>${
        StudioText('gallery.deckList.heading')
    }</h3><button type="button" class="s-btn s-btn-sm" data-deck-manage>${
        StudioText('gallery.deckList.manage')
    }</button></div>
    <div class="deck-list-actions">
    <button type="button" class="s-btn s-btn-sm" data-deck-select-shown>${
        StudioText('gallery.deckList.selectShown')
    }</button></div>
    <p class="studio-muted deck-list-note" data-deck-note></p>
    <label class="deck-list-field">${
        StudioText('gallery.deckList.find')
    }<input type="search" data-deck-search placeholder="${
        StudioText('gallery.deckList.searchCards')
    }" /></label>
    <label class="deck-list-field">${
        StudioText('gallery.deckSort.label')
    }<select data-deck-sort></select></label>
    <p class="studio-muted deck-stats" data-deck-stats></p>
    <output class="deck-list-count" data-deck-count aria-live="polite"></output>
    <div class="deck-list-groups" data-deck-groups></div>`;
    const el = selector => element.querySelector(selector);
    const search = el(DeckListSelector.Search);
    const sortSelect = el(DeckListSelector.Sort);
    sortSelect.replaceChildren(...sortTable.modes.map((mode) =>
    {
        const option = document.createElement(DomTag.Option);
        option.value = mode.id;
        option.textContent = StudioText(mode.textKey);
        return option;
    }));
    sortSelect.addEventListener(DomEvent.Change, () => refresh());
    const groups = el(DeckListSelector.Groups);
    let activeDeckId = null, previousContext = null;
    let expandedCardId = null, lastSignature = null, expandedBody = null;
    const thumbCache = new Map();
    const checked = new Set();
    const bar = CreateDeckSelectionBar({
        document,
        run: (actionId, argument) => selectionHandlers.run(actionId, argument),
    });
    const classOptions = () => deckCatalogOptions(state)
        .filter(option => option.id.startsWith(CLASS_LIST_PREFIX))
        .map(option => ({
            id: option.id.slice(CLASS_LIST_PREFIX.length),
            name: option.name,
        }));
    const classLabel = classId => classOptions().find(option => option.id === classId)?.name
        ?? classId;
    const rulesSection = CreateDeckRulesSection({
        document,
        rarities: barTable.rarities,
        classOptions,
        classLabel,
        baseline: DefaultRules,
        resetTipKey: RESET_TIP_KEY,
        change: rules => ctx.mutateDeck(
            activeDeckId,
            (decks, id) => decks.map(deck => deck.id === id
                ? DeckWithRules(deck, rules)
                : deck
            ),
        ),
    });
    let currentBreaks = [];
    groups.before(bar.element);
    // Right under the deck list, so the open deck's rules sit beside the deck they belong to.
    el(DeckListSelector.Actions).before(rulesSection.element);
    const selectionHandlers = new DeckSelectionHandlers({
        ctx,
        state,
        checked,
        getDeck: () => resolveStudioDeck(state, activeDeckId),
        shownIds: () => groupedDeckCards(state, activeDeckId, search.value, sortSelect.value).groups.flatMap(group =>
            group.cards.map(card => card.id)
        ),
        refresh: () => refresh(),
    });
    const context = () => ctx.getContext?.() === 'items' ? 'items' : 'cards';
    function changed()
    {
        ctx.saveDraft?.({ autoName: false });
        ctx.syncAllViews?.();
        refresh();
        ctx.onViewStateChange?.();
    }
    function costText(card)
    {
        return StudioText(
            'gallery.deckList.memberCost',
            {
                sp: StaminaCostOf(card) ?? 0,
                mp: card.manaCost ?? 0,
            },
        );
    }
    function renderThumb(card)
    {
        const thumb = document.createElement(DomTag.Span);
        thumb.className = DeckListClass.MemberThumb;
        const signature = JSON.stringify(card);
        const cached = thumbCache.get(card.id);
        if (cached?.signature === signature)
        {
            thumb.append(cached.node.cloneNode(true));
            return thumb;
        }
        ctx.renderCardThumb?.(card, thumb);
        thumbCache.set(card.id, { signature, node: thumb.cloneNode(true) });
        return thumb;
    }
    // The thumbnail is redrawn only when the card changed; the effect line is read from it.
    function paintMemberHead(head, card)
    {
        const signature = JSON.stringify(card);
        if (head.dataset[THUMB_SIGNATURE_KEY] !== signature)
        {
            head.dataset[THUMB_SIGNATURE_KEY] = signature;
            head.querySelector(`.${DeckListClass.MemberThumb}`).replaceWith(renderThumb(card));
        }
        const line = head.querySelector(FACE_LINE_SELECTOR)?.textContent ?? '';
        head.querySelector(`.${DeckListClass.MemberName}`).textContent = card.name;
        head.querySelector(`.${DeckListClass.MemberEffect}`).textContent = line.trim();
        head.querySelector(`.${DeckListClass.MemberCost}`).textContent = costText(card);
    }
    function renderMemberHead(card)
    {
        const head = document.createElement(DomTag.Button);
        head.type = InputType.button;
        head.className = DeckListClass.MemberHead;
        const name = document.createElement(DomTag.Span);
        name.className = DeckListClass.MemberName;
        const effect = document.createElement(DomTag.Span);
        effect.className = DeckListClass.MemberEffect;
        const cost = document.createElement(DomTag.Span);
        cost.className = DeckListClass.MemberCost;
        const thumb = document.createElement(DomTag.Span);
        thumb.className = DeckListClass.MemberThumb;
        head.append(thumb, name, effect, cost);
        paintMemberHead(head, card);
        head.title = StudioText('gallery.deckList.expand', { name: card.name });
        head.setAttribute(DomAttr.ariaExpanded, String(card.id === expandedCardId));
        head.addEventListener(DomEvent.Click, () => toggleExpanded(card.id));
        return head;
    }
    function toggleExpanded(cardId)
    {
        expandedCardId = expandedCardId === cardId
            ? null
            : cardId;
        if (expandedCardId)
        {
            ctx.selectCard?.(expandedCardId);
        }
        refresh();
        ctx.onViewStateChange?.();
    }
    function renderCheck(card)
    {
        const box = document.createElement(DomTag.Input);
        box.type = InputType.checkbox;
        box.className = barTable.classes.check;
        box.checked = checked.has(card.id);
        box.setAttribute(
            DomAttr.ariaLabel,
            StudioText('gallery.deckBar.checkCard', { name: card.name }),
        );
        box.addEventListener(DomEvent.Change, () =>
        {
            if (box.checked)
            {
                checked.add(card.id);
            }
            else
            {
                checked.delete(card.id);
            }
            paintBar(resolveStudioDeck(state, activeDeckId));
        });
        return box;
    }
    function renderCopies(count)
    {
        const mark = document.createElement(DomTag.Span);
        mark.className = DeckListClass.Copies;
        mark.textContent = StudioText('gallery.deckBar.copiesMark', { count });
        return mark;
    }
    function paintBar(deck)
    {
        const isItem = context() === 'items';
        bar.element.hidden = isItem || !deck;
        if (!deck)
        {
            return;
        }
        for (const id of [...checked].filter(id => !deck.cardIds.includes(id)))
        {
            checked.delete(id);
        }
        bar.paint({
            count: checked.size,
            editable: !deck.readOnly,
            decks: (state.customDecks || [])
                .filter(other => other.id !== deck.id && !isSubclassTemplate(other))
                .map(other => ({ id: other.id, name: other.name })),
        });
    }
    function renderMember(card, deck)
    {
        const row = document.createElement(DomTag.Div);
        row.className = `${DeckListClass.Row} ${DeckListClass.Member}`;
        row.dataset.deckCardId = card.id;
        const isExpanded = card.id === expandedCardId;
        row.classList.toggle(DeckListClass.Expanded, isExpanded);
        row.append(renderCheck(card));
        row.append(renderMemberHead(card));
        const cardBreaks = currentBreaks.filter(ruleBreak => ruleBreak.cardId === card.id);
        if (cardBreaks.length)
        {
            row.append(RenderRuleChips(document, cardBreaks, classLabel));
        }
        const copies = CopiesOf(deck, card.id);
        const editable = deck.kind !== DeckDefault.AllKind && !deck.readOnly;
        if (editable)
        {
            row.append(renderStepper(card, deck, copies));
        }
        else if (copies > 1)
        {
            row.append(renderCopies(copies));
        }
        if (deck.kind !== DeckDefault.AllKind)
        {
            row.append(renderRemove(card, deck));
        }
        if (isExpanded)
        {
            expandedBody = document.createElement(DomTag.Div);
            expandedBody.className = DeckListClass.MemberBody;
            row.append(expandedBody);
        }
        return row;
    }
    function renderStepButton(card, deck, copies, change)
    {
        const button = document.createElement(DomTag.Button);
        button.type = InputType.button;
        button.className = DeckListClass.Step;
        const labelKey = change === CopyStep.More
            ? 'gallery.deckList.copiesMoreLabel'
            : 'gallery.deckList.copiesFewerLabel';
        const textKey = change === CopyStep.More
            ? 'gallery.deckList.copiesMore'
            : 'gallery.deckList.copiesFewer';
        button.textContent = StudioText(textKey);
        button.setAttribute(
            DomAttr.ariaLabel,
            StudioText(labelKey, { card: card.name, deck: deck.name }),
        );
        button.disabled = copies + change < MIN_COPIES;
        button.addEventListener(DomEvent.Click, () =>
        {
            ctx.mutateDeck?.(
                deck.id,
                (decks, id) => SetCopies(decks, id, card.id, copies + change),
            );
        });
        return button;
    }
    function renderStepper(card, deck, copies)
    {
        const stepper = document.createElement(DomTag.Span);
        stepper.className = DeckListClass.Stepper;
        stepper.append(
            renderStepButton(card, deck, copies, CopyStep.Fewer),
            renderCopies(copies),
            renderStepButton(card, deck, copies, CopyStep.More),
        );
        return stepper;
    }
    function renderRemove(card, deck)
    {
        const remove = document.createElement(DomTag.Button);
        remove.type = InputType.button;
        remove.className = DeckListClass.Remove;
        remove.textContent = StudioText('gallery.deckList.remove');
        remove.setAttribute(
            DomAttr.ariaLabel,
            StudioText('gallery.deckList.removeLabel', { card: card.name, deck: deck.name }),
        );
        remove.addEventListener(DomEvent.Click, () =>
        {
            const editedId = ctx.mutateDeck?.(
                deck.id,
                (decks, id) => removeSelectedCardsFromDeck(decks, id, [card.id]),
            );
            const editedName = resolveStudioDeck(state, editedId)?.name ?? deck.name;
            ctx.toast?.(
                StudioText('gallery.deckList.removed', { card: card.name, deck: editedName }),
            );
        });
        return remove;
    }
    // A card the left gallery selects takes the expansion if the deck holds it, else it closes.
    function followSelection(view)
    {
        if (!expandedCardId || expandedCardId === state.selectedCardId)
        {
            return;
        }
        const holds = view.deck?.cardIds.includes(state.selectedCardId);
        expandedCardId = holds
            ? state.selectedCardId
            : null;
    }
    function rowsSignature(view, mode)
    {
        const ids = view.groups.flatMap(group => group.cards?.map(card => card.id) ?? []);
        return JSON.stringify([
            activeDeckId,
            mode,
            search.value,
            sortSelect.value,
            expandedCardId,
            ids,
            [...checked],
            view.deck?.copies,
            currentBreaks,
        ]);
    }
    function updateMemberHeads(view)
    {
        for (const card of view.groups.flatMap(group => group.cards))
        {
            const head = groups.querySelector(
                `[data-deck-card-id="${CSS.escape(card.id)}"] .${DeckListClass.MemberHead}`,
            );
            if (head)
            {
                paintMemberHead(head, card);
            }
        }
    }
    function renderRow(card, deck, readonly, mode)
    {
        if (mode !== 'items')
        {
            return renderMember(card, deck);
        }
        const isItem = mode === 'items', id = isItem ? card.key : card.id;
        const row = document.createElement(DomTag.Div);
        row.className = DeckListClass.Row;
        if (isItem)
        {
            row.dataset.deckItemKey = id;
        }
        else
        {
            row.dataset.deckCardId = id;
        }
        const main = document.createElement(DomTag.Button);
        main.type = InputType.button;
        main.className = DeckListClass.CardMain;
        const name = document.createElement(DomTag.Span);
        name.className = DeckListClass.CardName;
        name.textContent = card.name;
        const details = document.createElement(DomTag.Span);
        details.className = DeckListClass.CardDetails;
        const rarity = label(card.rarity || DeckDefault.Rarity);
        details.textContent = isItem
            ? StudioText('gallery.deckList.itemDetails', { kind: label(card.kind), rarity })
            : StudioText(
                'gallery.deckList.cardDetails',
                {
                    sp: StaminaCostOf(card) ?? 0,
                    mp: card.manaCost ?? 0,
                    rarity,
                },
            );
        main.append(name, details);
        main.title = StudioText('gallery.deckList.inspect', { name: card.name });
        if (id === (isItem ? state.selectedItemKey : state.selectedCardId))
        {
            row.classList.add(DeckListClass.Current);
            main.setAttribute('aria-current', 'true');
        }
        // A row opens the properties it promises, not just a selection.
        main.addEventListener(DomEvent.Click, () =>
        {
            if (isItem)
            {
                ctx.selectItem?.(id);
            }
            else
            {
                ctx.selectCard?.(id);
            }
            ctx.onRowSelect?.(id, isItem);
            refresh();
        });
        row.append(main);
        if (!readonly)
        {
            const remove = document.createElement(DomTag.Button);
            remove.type = InputType.button;
            remove.className = DeckListClass.Remove;
            remove.textContent = StudioText('gallery.deckList.remove');
            remove.setAttribute(
                DomAttr.ariaLabel,
                StudioText('gallery.deckList.removeLabel', { card: card.name, deck: deck.name }),
            );
            remove.addEventListener(DomEvent.Click, () =>
            {
                try
                {
                    if (isItem)
                    {
                        RemoveItemsFromLoadout(deck.id, [id]);
                    }
                    else
                    {
                        const decks = removeSelectedCardsFromDeck(state.customDecks, deck.id, [id]);
                        ctx.pushHistory();
                        state.customDecks = decks;
                    }
                    changed();
                    ctx.toast?.(
                        StudioText('gallery.deckList.removed', {
                            card: card.name,
                            deck: deck.name,
                        }),
                    );
                }
                catch (error)
                {
                    ctx.toast?.(error.message);
                }
            });
            row.append(remove);
        }
        return row;
    }
    function refresh()
    {
        const mode = context();
        const isItem = mode === 'items';
        const noun = isItem
            ? StudioText('gallery.nouns.item')
            : StudioText('gallery.nouns.card');
        if (mode !== previousContext)
        {
            search.value = '';
            previousContext = mode;
        }
        const options = deckCatalogOptions(state);
        if (!resolveStudioDeck(state, activeDeckId))
        {
            activeDeckId = options.find(row => row.kind === DeckDefault.CustomKind)?.value
                || DeckDefault.DeckId;
        }
        const view = isItem
                ? groupedDeckItems(state, activeDeckId, search.value)
                : groupedDeckCards(state, activeDeckId, search.value, sortSelect.value),
            readonly = !!view.deck?.readOnly;
        const missing = isItem ? view.missingKeys : view.missingIds;
        el(DeckListSelector.Count).textContent = view.deck
            ? deckCountText(view, noun, search.value, missing)
            : StudioText('gallery.deckList.noDeck');
        el(DeckListSelector.Note).textContent = readonly
            ? StudioText('gallery.deckList.readOnlyNote')
            : StudioText('gallery.deckList.rowsNote', { noun });
        search.placeholder = isItem
            ? StudioText('gallery.deckList.searchItems')
            : StudioText('gallery.deckList.searchCards');
        el(DeckListSelector.SelectShown).disabled = !view.shown
            || !(ctx.selectCards || ctx.setSelectedCardIds);
        el(DeckListSelector.SelectShown).hidden = isItem;
        followSelection(view);
        paintBar(view.deck);
        el(DeckListSelector.Stats).textContent = view.deck && !isItem
            ? StatsText(DeckStats(view.deck, state.cards))
            : '';
        const ruleDeck = resolveStudioDeck(state, activeDeckId);
        currentBreaks = ruleDeck && ruleDeck.kind !== DeckDefault.AllKind && !isItem
            ? DeckRuleBreaks(ruleDeck, state.cards)
            : [];
        rulesSection.paint(isItem ? null : ruleDeck, currentBreaks);
        const signature = rowsSignature(view, mode);
        if (!isItem && signature === lastSignature)
        {
            updateMemberHeads(view);
            return;
        }
        lastSignature = isItem
            ? null
            : signature;
        ctx.hostEntity?.(null);
        expandedBody = null;
        groups.replaceChildren();
        for (const group of view.groups)
        {
            const section = document.createElement(DomTag.Section);
            section.className = DeckListClass.Group;
            const members = isItem ? group.items : group.cards;
            const heading = document.createElement(DomTag.Heading4);
            heading.textContent = groupHeading(group, members.length, isItem);
            section.append(heading);
            for (const card of members)
            {
                section.append(renderRow(card, view.deck, readonly, mode));
            }
            groups.append(section);
        }
        if (!view.groups.length)
        {
            const empty = document.createElement(DomTag.Paragraph);
            empty.className = DeckListClass.Muted;
            empty.textContent = emptyText(view, noun);
            groups.append(empty);
        }
        if (missing.length)
        {
            const note = document.createElement(DomTag.Paragraph);
            note.className = DeckListClass.Muted;
            const list = missing.join(StudioText('gallery.deckList.listSeparator'));
            note.textContent = isItem
                ? StudioText('gallery.deckList.missingItems', { list })
                : StudioText('gallery.deckList.missingCards', { list });
            groups.append(note);
        }
        ctx.hostEntity?.(expandedBody);
    }
    search.addEventListener(DomEvent.Input, () =>
    {
        refresh();
        ctx.onViewStateChange?.();
    });
    el(DeckListSelector.SelectShown).addEventListener(DomEvent.Click, () =>
    {
        const ids = groupedDeckCards(state, activeDeckId, search.value, sortSelect.value).groups.flatMap(group =>
            group.cards.map(card => card.id)
        );
        (ctx.selectCards || ctx.setSelectedCardIds)?.(ids, { replace: true });
        refresh();
    });
    el(DeckListSelector.Manage).addEventListener(
        DomEvent.Click,
        () => ctx.openDeckManager?.(),
    );
    refresh();
    return {
        element,
        refresh,
        // Puts the expanded card's block back into its row, after the view returned to Decks.
        rehost: () => ctx.hostEntity?.(expandedBody?.isConnected
            ? expandedBody
            : null),
        // Opens the Default deck rules modal; the page supplies the dialog and its save.
        openDefaultRules: () => ctx.openDefaultRules?.({
            document,
            rarities: barTable.rarities,
            classOptions,
            classLabel,
        }),
        // Focuses the Deck rules input with this id; true when the focus landed there.
        focusRule: fieldId => rulesSection.focusField(fieldId),
        viewState: () => ({
            deckId: activeDeckId,
            search: search.value,
            expandedCardId,
        }),
        expand: cardId =>
        {
            expandedCardId = cardId;
            ctx.selectCard?.(cardId);
            refresh();
            ctx.onViewStateChange?.();
        },
        // An unknown stored deck keeps the default one; refresh() settles that.
        restore: ({ deckId, search: storedSearch, expandedCardId: storedExpanded }) =>
        {
            expandedCardId = storedExpanded || null;
            if (deckId && resolveStudioDeck(state, deckId))
            {
                activeDeckId = deckId;
            }
            search.value = storedSearch || '';
            refresh();
        },
        open: deckId =>
        {
            if (deckId)
            {
                activeDeckId = deckId;
            }
            refresh();
            ctx.onOpen?.();
            ctx.onViewStateChange?.();
            return element;
        },
    };
}

export const initDeckListsPanel = initDeckListPanel;
