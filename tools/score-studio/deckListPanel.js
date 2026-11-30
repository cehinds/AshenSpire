// Compact deck membership rows for the dockable customization pane.
import { StaminaCostOf } from '../../src/model/chargedCost.js';
import { createCustomDeck } from './customDecks.js';
import {
    addSelectedCardsToDeck,
    removeSelectedCardsFromDeck,
    selectedCards,
} from './cardSelection.js';
import { deckCatalogOptions, resolveStudioDeck } from './deckCatalog.js';
import { StudioText } from './studioText.js';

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
    },
);
// The first line the card face draws is its main effect.
const FACE_LINE_SELECTOR = '.face-line';
const THUMB_SIGNATURE_KEY = 'thumbSignature';
// Selectors for the panel's own controls.
const DeckListSelector = Object.freeze(
    {
        Select: '[data-deck-select]',
        Search: '[data-deck-search]',
        Groups: '[data-deck-groups]',
        Name: '[data-deck-name]',
        Count: '[data-deck-count]',
        Note: '[data-deck-note]',
        Add: '[data-deck-add]',
        RemoveSelected: '[data-deck-remove-selected]',
        Copy: '[data-deck-copy]',
        SelectShown: '[data-deck-select-shown]',
        Create: '[data-deck-create]',
        Manage: '[data-deck-manage]',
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

const label = text =>
    String(text || StudioText('gallery.deckList.otherGroup')).replace(/[_-]/g, ' ').replace(
        /\b\w/g,
        ch => ch.toUpperCase(),
    );
const unique = ids => [...new Set(ids || [])];
export const isSubclassTemplate = deck => !!deck?.id?.startsWith(SUBCLASS_LIST_PREFIX);

/** Membership and search are independent of the gallery's current filter. */
export function groupedDeckCards(state, deckId, query = '')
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
            key = `${classId}:${type}`;
        if (!groups.has(key))
        {
            groups.set(key, { key, classId, type, cards: [], total: 0 });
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
    const visible = [...groups.values()].filter(group => group.cards.length).sort((a, b) =>
        a.classId.localeCompare(b.classId) || a.type.localeCompare(b.type)
    );
    for (const group of visible)
    {
        group.cards.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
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

export function addSelectedItemsToDeck(decks, deckId, keys)
{
    if (!(decks || []).some(deck => deck.id === deckId))
    {
        throw new Error(StudioText('gallery.decks.chooseFirst'));
    }
    if (deckId.startsWith(SUBCLASS_LIST_PREFIX))
    {
        throw new Error(StudioText('gallery.deckList.templateItems'));
    }
    return decks.map(deck =>
        deck.id === deckId
            ? { ...deck, itemKeys: unique([...(deck.itemKeys || []), ...keys]) }
            : deck
    );
}

export function removeSelectedItemsFromDeck(decks, deckId, keys)
{
    if (!(decks || []).some(deck => deck.id === deckId))
    {
        throw new Error(StudioText('gallery.decks.chooseFirst'));
    }
    if (deckId.startsWith(SUBCLASS_LIST_PREFIX))
    {
        throw new Error(StudioText('gallery.decks.chooseCustom'));
    }
    const wanted = new Set(keys || []);
    return decks.map(deck =>
        deck.id === deckId
            ? { ...deck, itemKeys: (deck.itemKeys || []).filter(key => !wanted.has(key)) }
            : deck
    );
}

export function createDeckFromItems(state, name, keys)
{
    const available = new Set((state.items || []).map(item => item.key));
    const deck = createCustomDeck({
        name: String(name || '').trim() || StudioText('gallery.decks.defaultName'),
        itemKeys: unique(keys).filter(key => available.has(key)),
    }, new Set((state.customDecks || []).map(row => row.id)));
    return { deck, customDecks: [...(state.customDecks || []), deck] };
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
        itemKeys: source.itemKeys || [],
        assignedClassId: source.assignedClassId || null,
    }, new Set((state.customDecks || []).map(row => row.id)));
    return { deck, customDecks: [...(state.customDecks || []), deck] };
}

function nounFor(isItem)
{
    return isItem
        ? StudioText('gallery.nouns.item')
        : StudioText('gallery.nouns.card');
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

function createText(selectedCount, isItem)
{
    if (!selectedCount)
    {
        return StudioText('gallery.deckList.create');
    }
    return isItem
        ? StudioText('gallery.deckList.createWithItem')
        : StudioText('gallery.deckList.createWithSelection');
}

// A group's name with its shown count, and the full count when the search hides some.
function groupHeading(group, shown, isItem)
{
    const name = isItem
        ? label(group.kind)
        : StudioText(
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
    const element = document.createElement('section');
    element.className = DeckListClass.Panel;
    element.setAttribute('aria-label', StudioText('gallery.deckList.label'));
    element.innerHTML = `<div class="deck-list-heading"><h3>${
        StudioText('gallery.deckList.heading')
    }</h3><button type="button" class="s-btn s-btn-sm" data-deck-manage>${
        StudioText('gallery.deckList.manage')
    }</button></div>
    <label class="deck-list-field" hidden>${
        StudioText('gallery.deckList.deck')
    }<select data-deck-select aria-label="${
        StudioText('gallery.deckList.deckLabel')
    }"></select></label>
    <div class="deck-list-create"><label class="deck-list-field">${
        StudioText('gallery.deckList.newName')
    }<input data-deck-name placeholder="${
        StudioText('gallery.deckList.newNamePlaceholder')
    }" maxlength="80" /></label><button type="button" class="s-btn" data-deck-create>${
        StudioText('gallery.deckList.create')
    }</button></div>
    <div class="deck-list-actions"><button type="button" class="s-btn" data-deck-add>${
        StudioText('gallery.deckList.addCards')
    }</button><button type="button" class="s-btn" data-deck-remove-selected>${
        StudioText('gallery.deckList.removeCards')
    }</button><button type="button" class="s-btn" data-deck-copy>${
        StudioText('gallery.deckList.copyTemplate')
    }</button><button type="button" class="s-btn s-btn-sm" data-deck-select-shown>${
        StudioText('gallery.deckList.selectShown')
    }</button></div>
    <p class="studio-muted deck-list-note" data-deck-note></p>
    <label class="deck-list-field">${
        StudioText('gallery.deckList.find')
    }<input type="search" data-deck-search placeholder="${
        StudioText('gallery.deckList.searchCards')
    }" /></label>
    <output class="deck-list-count" data-deck-count aria-live="polite"></output><div class="deck-list-groups" data-deck-groups></div>`;
    const el = selector => element.querySelector(selector);
    const select = el(DeckListSelector.Select);
    const search = el(DeckListSelector.Search);
    const groups = el(DeckListSelector.Groups);
    let activeDeckId = null, previousContext = null;
    let expandedCardId = null, lastSignature = null, expandedBody = null;
    const thumbCache = new Map();
    const context = () => ctx.getContext?.() === 'items' ? 'items' : 'cards';
    const selectionIds = () =>
    {
        if (context() !== 'items')
        {
            return selectedCards(
                state.cards,
                ctx.selectionIds?.() || ctx.getSelectedCardIds?.() || [],
            ).map(card => card.id);
        }
        const available = new Set((state.items || []).map(item => item.key));
        return unique(ctx.selectedItemKeys?.()).filter(key => available.has(key));
    };
    function changed()
    {
        ctx.saveDraft?.({ autoName: false });
        ctx.syncAllViews?.();
        refresh();
        ctx.onViewStateChange?.();
    }
    function commitCreated(result)
    {
        ctx.pushHistory();
        state.customDecks = result.customDecks;
        activeDeckId = result.deck.id;
        el(DeckListSelector.Name).value = '';
        changed();
        ctx.toast?.(StudioText(
            'gallery.deckList.created',
            {
                name: result.deck.name,
                cards: result.deck.cardIds.length,
                items: result.deck.itemKeys.length,
            },
        ));
    }
    function create(name, ids)
    {
        commitCreated(
            context() === 'items'
                ? createDeckFromItems(state, name, ids)
                : createDeckFromSelection(state, name, ids),
        );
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
        const thumb = document.createElement('span');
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
        const head = document.createElement('button');
        head.type = 'button';
        head.className = DeckListClass.MemberHead;
        const name = document.createElement('span');
        name.className = DeckListClass.MemberName;
        const effect = document.createElement('span');
        effect.className = DeckListClass.MemberEffect;
        const cost = document.createElement('span');
        cost.className = DeckListClass.MemberCost;
        const thumb = document.createElement('span');
        thumb.className = DeckListClass.MemberThumb;
        head.append(thumb, name, effect, cost);
        paintMemberHead(head, card);
        head.title = StudioText('gallery.deckList.expand', { name: card.name });
        head.setAttribute('aria-expanded', String(card.id === expandedCardId));
        head.addEventListener('click', () => toggleExpanded(card.id));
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
    function renderMember(card, deck)
    {
        const row = document.createElement('div');
        row.className = `${DeckListClass.Row} ${DeckListClass.Member}`;
        row.dataset.deckCardId = card.id;
        const isExpanded = card.id === expandedCardId;
        row.classList.toggle(DeckListClass.Expanded, isExpanded);
        row.append(renderMemberHead(card));
        if (deck.kind !== DeckDefault.AllKind)
        {
            row.append(renderRemove(card, deck));
        }
        if (isExpanded)
        {
            expandedBody = document.createElement('div');
            expandedBody.className = DeckListClass.MemberBody;
            row.append(expandedBody);
        }
        return row;
    }
    function renderRemove(card, deck)
    {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = DeckListClass.Remove;
        remove.textContent = StudioText('gallery.deckList.remove');
        remove.setAttribute(
            'aria-label',
            StudioText('gallery.deckList.removeLabel', { card: card.name, deck: deck.name }),
        );
        remove.addEventListener('click', () =>
        {
            ctx.mutateDeck?.(
                deck.id,
                (decks, id) => removeSelectedCardsFromDeck(decks, id, [card.id]),
            );
            ctx.toast?.(
                StudioText('gallery.deckList.removed', { card: card.name, deck: deck.name }),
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
        return JSON.stringify([activeDeckId, mode, search.value, expandedCardId, ids]);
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
        const row = document.createElement('div');
        row.className = DeckListClass.Row;
        if (isItem)
        {
            row.dataset.deckItemKey = id;
        }
        else
        {
            row.dataset.deckCardId = id;
        }
        const main = document.createElement('button');
        main.type = 'button';
        main.className = DeckListClass.CardMain;
        const name = document.createElement('span');
        name.className = DeckListClass.CardName;
        name.textContent = card.name;
        const details = document.createElement('span');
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
        main.addEventListener('click', () =>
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
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = DeckListClass.Remove;
            remove.textContent = StudioText('gallery.deckList.remove');
            remove.setAttribute(
                'aria-label',
                StudioText('gallery.deckList.removeLabel', { card: card.name, deck: deck.name }),
            );
            remove.addEventListener('click', () =>
            {
                try
                {
                    const decks = isItem
                        ? removeSelectedItemsFromDeck(state.customDecks, deck.id, [id])
                        : removeSelectedCardsFromDeck(state.customDecks, deck.id, [id]);
                    ctx.pushHistory();
                    state.customDecks = decks;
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
        select.replaceChildren();
        const optgroups = new Map();
        for (const row of options)
        {
            const option = document.createElement('option');
            option.value = row.value;
            option.textContent = StudioText(
                'gallery.deckList.option',
                {
                    label: row.label,
                    count: isItem
                        ? row.itemCount
                        : row.cardCount,
                    noun,
                },
            );
            if (!row.group)
            {
                select.append(option);
            }
            else
            {
                if (!optgroups.has(row.group))
                {
                    const group = document.createElement('optgroup');
                    group.label = row.group;
                    optgroups.set(row.group, group);
                    select.append(group);
                }
                optgroups.get(row.group).append(option);
            }
        }
        select.value = activeDeckId || '';
        const view = isItem
                ? groupedDeckItems(state, activeDeckId, search.value)
                : groupedDeckCards(state, activeDeckId, search.value),
            readonly = !!view.deck?.readOnly,
            selected = selectionIds();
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
        const add = el(DeckListSelector.Add);
        add.disabled = !view.deck || readonly || !selected.length;
        add.hidden = !selected.length;
        add.textContent = selected.length
            ? StudioText('gallery.deckList.addCount', { count: selected.length, noun })
            : StudioText('gallery.deckList.addAll', { noun });
        const removeSelected = el(DeckListSelector.RemoveSelected);
        removeSelected.disabled = !view.deck || readonly || !selected.length;
        removeSelected.hidden = !selected.length;
        removeSelected.textContent = StudioText('gallery.deckList.removeAll', { noun });
        el(DeckListSelector.Copy).hidden = !readonly;
        el(DeckListSelector.Copy).textContent = StudioText('gallery.deckList.copy');
        el(DeckListSelector.SelectShown).disabled = !view.shown
            || !(ctx.selectCards || ctx.setSelectedCardIds);
        el(DeckListSelector.SelectShown).hidden = isItem;
        el(DeckListSelector.Create).textContent = createText(selected.length, isItem);
        followSelection(view);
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
            const section = document.createElement('section');
            section.className = DeckListClass.Group;
            const members = isItem ? group.items : group.cards;
            const heading = document.createElement('h4');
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
            const empty = document.createElement('p');
            empty.className = DeckListClass.Muted;
            empty.textContent = emptyText(view, noun);
            groups.append(empty);
        }
        if (missing.length)
        {
            const note = document.createElement('p');
            note.className = DeckListClass.Muted;
            const list = missing.join(StudioText('gallery.deckList.listSeparator'));
            note.textContent = isItem
                ? StudioText('gallery.deckList.missingItems', { list })
                : StudioText('gallery.deckList.missingCards', { list });
            groups.append(note);
        }
        ctx.hostEntity?.(expandedBody);
    }
    select.addEventListener('change', () =>
    {
        activeDeckId = select.value;
        search.value = '';
        refresh();
        ctx.onViewStateChange?.();
    });
    search.addEventListener('input', () =>
    {
        refresh();
        ctx.onViewStateChange?.();
    });
    el(DeckListSelector.Create).addEventListener('click', () =>
    {
        try
        {
            create(el(DeckListSelector.Name).value, selectionIds());
        }
        catch (error)
        {
            ctx.toast?.(error.message);
        }
    });
    el(DeckListSelector.Copy).addEventListener('click', () =>
    {
        try
        {
            commitCreated(copyDeckList(state, activeDeckId, el(DeckListSelector.Name).value));
        }
        catch (error)
        {
            ctx.toast?.(error.message);
        }
    });
    el(DeckListSelector.Add).addEventListener('click', () =>
    {
        try
        {
            const ids = selectionIds();
            if (!ids.length)
            {
                return;
            }
            const isItem = context() === 'items';
            const decks = isItem
                ? addSelectedItemsToDeck(state.customDecks, activeDeckId, ids)
                : addSelectedCardsToDeck(state.customDecks, activeDeckId, ids);
            ctx.pushHistory();
            state.customDecks = decks;
            changed();
            ctx.toast?.(StudioText(
                'gallery.deckList.addedToDeck',
                { count: ids.length, noun: nounFor(isItem) },
            ));
        }
        catch (error)
        {
            ctx.toast?.(error.message);
        }
    });
    el(DeckListSelector.RemoveSelected).addEventListener('click', () =>
    {
        try
        {
            const ids = selectionIds();
            if (!ids.length)
            {
                return;
            }
            const isItem = context() === 'items';
            const decks = isItem
                ? removeSelectedItemsFromDeck(state.customDecks, activeDeckId, ids)
                : removeSelectedCardsFromDeck(state.customDecks, activeDeckId, ids);
            ctx.pushHistory();
            state.customDecks = decks;
            changed();
            ctx.toast?.(StudioText('gallery.deckList.removedFromDeck', { noun: nounFor(isItem) }));
        }
        catch (error)
        {
            ctx.toast?.(error.message);
        }
    });
    el(DeckListSelector.SelectShown).addEventListener('click', () =>
    {
        const ids = groupedDeckCards(state, activeDeckId, search.value).groups.flatMap(group =>
            group.cards.map(card => card.id)
        );
        (ctx.selectCards || ctx.setSelectedCardIds)?.(ids, { replace: true });
        refresh();
    });
    el(DeckListSelector.Manage).addEventListener(
        'click',
        () => (ctx.openDeckManager || ctx.openDecksModal)?.(),
    );
    refresh();
    return {
        element,
        refresh,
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
