// Section 5 of the Character Inspector: Starting Deck overview, cost/type summary, grouped
// badges (Class/Base, Signature/Ability, Weapon-Granted, Custom), deck assignment, and inline editing.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { SelectStudioCard } from '../../cardGallery.js';
import { registries } from '../../studioCore.js';
import { state } from '../../studioState.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { OpenRecordJson } from '../nav/navCode.js';
import { PatchCharacter } from './characterModel.js';
import {
    ActionButton,
    SearchablePicker,
    SectionCard,
    TextOf,
} from './characterUiHelpers.js';

const {
    tags,
    attributes,
    events,
    dragMime,
    classes,
    glyphs,
    deckGroups,
    deckGroupKeys,
    defaults,
    separators,
    strings,
} = config;
const { deck: dKeys, sections: secKeys } = textKeys;
const expandedCards = new Set();

function findCard(cardId)
{
    const fromState = state.cards.find((card) => card.id === cardId);
    if (fromState)
    {
        return fromState;
    }
    return registries.cards?.has?.(cardId)
        ? registries.cards.get(cardId)
        : null;
}

function deckSummaryNode(entries)
{
    const bar = El(tags.div, classes.deckSummary);
    let total = 0;
    let totalSp = 0;
    let totalMp = 0;
    const typeCounts = new Map();
    for (const row of entries)
    {
        const copies = Number(row.copies) || 1;
        const card = findCard(row.cardId);
        total += copies;
        totalSp += (Number(card?.cost ?? card?.staminaCost) || 0) * copies;
        totalMp += (Number(card?.manaCost) || 0) * copies;
        const type = card?.type || strings.defaultCardType;
        typeCounts.set(type, (typeCounts.get(type) ?? 0) + copies);
    }
    const divisor = Math.max(1, total);
    const avgSp = (totalSp / divisor).toFixed(1);
    const avgMp = (totalMp / divisor).toFixed(1);
    const typeText = [...typeCounts.entries()]
        .map(([type, count]) => [type, count].join(separators.colon + separators.space))
        .join(separators.comma);
    bar.append(
        El(tags.span, classes.slotBadge, TextOf(dKeys.totalCards, { count: total })),
        El(tags.span, classes.muted, TextOf(dKeys.summaryCosts, {
            sp: avgSp,
            mp: avgMp,
        })),
        El(tags.span, classes.muted, TextOf(dKeys.summaryTypes, { types: typeText })),
    );
    return {
        bar,
        total,
    };
}

function assignDeckToCharacter(characterId, deckId)
{
    const deck = (state.customDecks ?? []).find((item) => item.id === deckId);
    if (!deck)
    {
        return;
    }
    const counts = new Map();
    for (const cardId of deck.cardIds ?? [])
    {
        counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
    }
    PatchCharacter(characterId, (draft) =>
    {
        draft.deck.deckId = deck.id;
        draft.deck.entries = [...counts.entries()].map(([cardId, copies]) => ({
            cardId,
            copies,
            source: deckGroupKeys.class,
        }));
    });
    WorkspaceToast(TextOf(dKeys.assignedDeck, { deck: deck.name || deck.id }), null);
}

function addCardToCharacter(characterId, cardId)
{
    if (!cardId)
    {
        return;
    }
    PatchCharacter(characterId, (draft) =>
    {
        const existing = draft.deck.entries.find((row) => row.cardId === cardId);
        if (existing)
        {
            existing.copies = Math.min(defaults.deckMaxCopies, (Number(existing.copies) || 1) + 1);
            return;
        }
        draft.deck.entries.push({
            cardId,
            copies: 1,
            source: deckGroupKeys.custom,
        });
    });
    const card = findCard(cardId);
    WorkspaceToast(TextOf(dKeys.addedCard, { card: card?.name || cardId }), null);
}

function bindDeckDropzone(zone, characterId)
{
    zone.addEventListener(events.dragOver, (event) =>
    {
        event.preventDefault();
        if (event.dataTransfer)
        {
            event.dataTransfer.dropEffect = dragMime.copyEffect;
        }
        zone.classList.add(classes.dropHover);
    });
    zone.addEventListener(events.dragLeave, () => zone.classList.remove(classes.dropHover));
    zone.addEventListener(events.drop, (event) =>
    {
        event.preventDefault();
        zone.classList.remove(classes.dropHover);
        const deckId = event.dataTransfer?.getData(dragMime.studioDeck);
        if (deckId)
        {
            assignDeckToCharacter(characterId, deckId);
            return;
        }
        const cardId = event.dataTransfer?.getData(dragMime.studioCard)
            || event.dataTransfer?.getData(dragMime.text)
            || strings.empty;
        const trimmed = cardId.trim();
        if (!trimmed)
        {
            return;
        }
        if ((state.customDecks ?? []).some((deck) => deck.id === trimmed))
        {
            assignDeckToCharacter(characterId, trimmed);
            return;
        }
        addCardToCharacter(characterId, trimmed);
    });
}

function buildCopyControls(characterId, entry)
{
    const wrap = El(tags.div, classes.copyCtl);
    const dec = ActionButton(glyphs.minus, classes.ctlBtn, () =>
    {
        PatchCharacter(characterId, (draft) =>
        {
            const row = draft.deck.entries.find((item) => item.cardId === entry.cardId);
            if (!row)
            {
                return;
            }
            if (row.copies <= defaults.deckMinCopies)
            {
                draft.deck.entries = draft.deck.entries.filter((item) => item.cardId !== entry.cardId);
                return;
            }
            row.copies -= 1;
        });
    });
    const count = El(tags.span, classes.slotBadge, TextOf(dKeys.copies, { count: entry.copies }));
    const inc = ActionButton(glyphs.plus, classes.ctlBtn, () =>
    {
        PatchCharacter(characterId, (draft) =>
        {
            const row = draft.deck.entries.find((item) => item.cardId === entry.cardId);
            if (row)
            {
                row.copies = Math.min(defaults.deckMaxCopies, row.copies + 1);
            }
        });
    });
    wrap.append(dec, count, inc);
    return wrap;
}

function buildCardRow(characterId, entry)
{
    const card = findCard(entry.cardId);
    const row = El(tags.div, classes.cardRow);
    row.dataset[attributes.cardData] = entry.cardId;
    const expanded = expandedCards.has(entry.cardId);
    const detail = El(tags.div, classes.cardRowDetail);
    detail.hidden = !expanded;
    detail.append(El(tags.div, classes.muted, [
        card?.type || strings.defaultCardType,
        card?.rarity || strings.empty,
        card?.text || card?.description || entry.cardId,
    ].filter(Boolean).join(separators.comma)));
    const main = El(tags.div, classes.cardRowMain);
    const expandBtn = ActionButton(
        expanded
            ? glyphs.open
            : glyphs.closed,
        classes.ctlBtn,
        () =>
        {
            const next = !expandedCards.has(entry.cardId);
            if (next)
            {
                expandedCards.add(entry.cardId);
            }
            else
            {
                expandedCards.delete(entry.cardId);
            }
            detail.hidden = !next;
            expandBtn.textContent = next
                ? glyphs.open
                : glyphs.closed;
        },
    );
    const name = El(tags.span, classes.slotName, card?.name || entry.cardId);
    const inspectBtn = ActionButton(
        TextOf(dKeys.inspectCard),
        classes.ctlBtn,
        () => SelectStudioCard(entry.cardId),
    );
    const codeBtn = ActionButton(
        TextOf(dKeys.openCode),
        classes.ctlBtn,
        () => OpenRecordJson(config.cardKindId, entry.cardId),
    );
    const removeBtn = ActionButton(glyphs.remove, classes.ctlBtn, () =>
    {
        PatchCharacter(characterId, (draft) =>
        {
            draft.deck.entries = draft.deck.entries.filter((item) => item.cardId !== entry.cardId);
        });
    });
    main.append(
        expandBtn,
        name,
        buildCopyControls(characterId, entry),
        inspectBtn,
        codeBtn,
        removeBtn,
    );
    row.append(main, detail);
    return row;
}

function buildGroupedList(character)
{
    const entries = character.deck?.entries ?? [];
    if (!entries.length)
    {
        return [El(tags.div, classes.muted, TextOf(dKeys.emptyDeck))];
    }
    const groups = [];
    for (const groupKey of deckGroups)
    {
        const rows = entries.filter((item) => (item.source || deckGroupKeys.class) === groupKey);
        if (!rows.length)
        {
            continue;
        }
        const wrap = El(tags.div, classes.deckGroup);
        const heading = TextOf(textKeys.deckGroupKeys[groupKey]);
        wrap.append(El(tags.div, classes.deckGroupHead, heading));
        rows.forEach((row) => wrap.append(buildCardRow(character.id, row)));
        groups.push(wrap);
    }
    return groups;
}

/** Builds Section 5 (Starting Deck) for the Character Inspector. */
export function BuildDeckSection(character)
{
    const entries = character.deck?.entries ?? [];
    const { bar, total } = deckSummaryNode(entries);
    const dropWrap = El(tags.div, classes.deckDrop);
    dropWrap.append(El(tags.div, classes.muted, TextOf(dKeys.dropHint)));
    bindDeckDropzone(dropWrap, character.id);
    const deckItems = (state.customDecks ?? []).map((deck) => ({
        id: deck.id,
        label: deck.name || deck.id,
        badge: String((deck.cardIds ?? []).length),
    }));
    const cardItems = state.cards.map((card) => ({
        id: card.id,
        label: card.name || card.id,
        badge: card.type || strings.empty,
    }));
    const controls = El(tags.div, classes.fieldGrid);
    const assignField = El(tags.div, classes.field);
    assignField.append(
        El(tags.label, classes.fieldLabel, TextOf(dKeys.assignDeck)),
        SearchablePicker({
            placeholder: TextOf(dKeys.assignDeckPlaceholder),
            ariaLabel: TextOf(dKeys.assignDeck),
            items: deckItems,
            value: character.deck?.deckId || strings.empty,
            onPick: (deckId) => assignDeckToCharacter(character.id, deckId),
        }),
    );
    const addField = El(tags.div, classes.field);
    addField.append(
        El(tags.label, classes.fieldLabel, TextOf(dKeys.addCard)),
        SearchablePicker({
            placeholder: TextOf(dKeys.addCardPlaceholder),
            ariaLabel: TextOf(dKeys.addCard),
            items: cardItems,
            value: strings.empty,
            onPick: (cardId) => addCardToCharacter(character.id, cardId),
        }),
    );
    controls.append(assignField, addField);
    dropWrap.append(controls, ...buildGroupedList(character));
    return SectionCard(
        secKeys.deck,
        TextOf(secKeys.deck),
        TextOf(dKeys.totalCards, { count: total }),
        [bar, dropWrap],
    );
}
