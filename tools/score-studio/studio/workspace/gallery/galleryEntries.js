// The adapter from Studio's data to the mockup's gallery rows: { kind, id, name, cls, meta, cp,
// items, def }. Pure: the caller passes the records and the scoring, so a test can feed fixtures.
import gallery from '../config/gallery.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { PluralStudioText } from '../../kit/plural.js';

const { kinds, classlessId, orderKeys } = gallery;
const NO_ITEMS = [];
const NO_ORDER = [];

function capitalise(text)
{
    return text
        ? text[0].toUpperCase() + text.slice(1)
        : '';
}

function classLabel(source, classId)
{
    const hasClass = classId && classId !== classlessId;
    return hasClass
        ? source.classNameOf(classId)
        : StudioText('workspaceGallery.meta.classless');
}

function namesOf(ids, records, idOf)
{
    const byId = new Map(records.map(record => [idOf(record), record.name]));
    return ids.map(id => byId.get(id) || id);
}

// What Row B's More filters narrow by: the rank, whether it moved, and the decks holding it.
function cardFilterFacts(source, def)
{
    const rank = source.cardRank?.(def);
    if (rank === undefined)
    {
        return {};
    }
    return {
        rank: String(rank),
        shifted: rank !== source.baselineRankOf?.(def.id),
        deckIds: source.deckIdsOf?.(def.id) ?? [],
    };
}

function cardEntry(source, def)
{
    const cp = source.cardPower(def);
    return {
        ...cardFilterFacts(source, def),
        kind: kinds.card,
        id: def.id,
        name: def.name,
        classId: def.class,
        cls: classLabel(source, def.class),
        meta: StudioText('workspaceGallery.meta.card', {
            type: capitalise(def.type),
            cp,
        }),
        cp,
        def,
    };
}

function itemClassId(item)
{
    return item.class || item.classId || item.assignedClassId;
}

function itemMeta(item)
{
    const kind = capitalise(item.kind);
    return item.rarity
        ? StudioText('workspaceGallery.meta.item', {
            kind,
            rarity: capitalise(item.rarity),
        })
        : StudioText('workspaceGallery.meta.itemKindOnly', { kind });
}

function itemEntry(source, item)
{
    const classId = itemClassId(item);
    return {
        kind: kinds.item,
        id: item.key,
        name: item.name,
        classId,
        cls: classLabel(source, classId),
        meta: itemMeta(item),
        cp: source.itemPower(item),
        def: item,
    };
}

function deckEntry(source, deck)
{
    const cardIds = deck.cardIds || NO_ITEMS;
    return {
        kind: kinds.deck,
        id: deck.id,
        name: deck.name,
        classId: deck.assignedClassId,
        cls: classLabel(source, deck.assignedClassId),
        meta: PluralStudioText('workspaceGallery.meta.deck', cardIds.length),
        cp: 0,
        items: namesOf(cardIds, source.cards, card => card.id),
        def: deck,
    };
}

function loadoutEntry(source, loadout)
{
    const itemKeys = loadout.itemKeys || NO_ITEMS;
    return {
        kind: kinds.loadout,
        id: loadout.id,
        name: loadout.name,
        classId: loadout.assignedClassId,
        cls: classLabel(source, loadout.assignedClassId),
        meta: PluralStudioText('workspaceGallery.meta.loadout', itemKeys.length),
        cp: 0,
        items: namesOf(itemKeys, source.items, item => item.key),
        def: loadout,
    };
}

/** Rows in `order` first, the rest after in their own order; an empty order keeps them all. */
export function InCustomOrder(rows, order, idOf)
{
    if (!order?.length)
    {
        return rows;
    }
    const rank = new Map(order.map((id, at) => [id, at]));
    const known = rows.filter(row => rank.has(idOf(row)));
    const unknown = rows.filter(row => !rank.has(idOf(row)));
    known.sort((first, second) => rank.get(idOf(first)) - rank.get(idOf(second)));
    return [...known, ...unknown];
}

/**
 * Every gallery row from the records. source: { cards, items, decks, loadouts, galleryOrder,
 * classNameOf(classId), cardPower(card), itemPower(item) }. Rows come in kind order.
 */
export function BuildGalleryEntries(source)
{
    const order = source.galleryOrder || {};
    const cards = InCustomOrder(
        source.cards,
        order[orderKeys.card] || NO_ORDER,
        card => card.id,
    );
    const items = InCustomOrder(
        source.items,
        order[orderKeys.item] || NO_ORDER,
        item => item.key,
    );
    return [
        ...source.loadouts.map(loadout => loadoutEntry(source, loadout)),
        ...source.decks.map(deck => deckEntry(source, deck)),
        ...cards.map(card => cardEntry(source, card)),
        ...items.map(item => itemEntry(source, item)),
    ];
}

/** The rows of one kind. */
export function EntriesOfKind(entries, kind)
{
    return entries.filter(entry => entry.kind === kind);
}
