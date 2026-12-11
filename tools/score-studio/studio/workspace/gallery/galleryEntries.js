// The adapter from Studio's data to the mockup's gallery rows: { kind, id, name, cls, meta, cp,
// items, def, typeText, rarity, costOf(), effectOf() }. Pure: the caller passes the records and
// the scoring, so a test can feed fixtures. costOf and effectOf read the box and list views'
// facts when asked, so a redraw in the card view does not price every card.
import gallery from '../config/galleryConfig.js';
import { StudioText } from '../../../studioText.js';
import { PluralStudioText } from '../../kit/plural.js';
import { ResolveBoxArt } from '../../boxArt/boxArtModel.js';
import { KindOf } from '../kinds/kindRegistry.js';
import { FieldText } from '../kinds/fieldText.js';
import { CharacterBoxArt } from '../character/characterSprites.js';

const { kinds, classlessId, orderKeys, textKeys } = gallery;
const NO_ITEMS = [];
const NO_STARTER = 0;
const NO_ORDER = [];
const NO_COST = () => null;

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

// A deck or loadout has no type or rarity: its kind is its type and its count its effect.
function containerFacts(kind, meta)
{
    return {
        typeText: capitalise(StudioText(`workspaceGallery.badge.${kind}`)),
        rarity: '',
        costOf: NO_COST,
        effectOf: () => meta,
    };
}

function heldBy(source, rule, record)
{
    return source.recordsOf(rule.kind).filter(held => held[rule.field] === record.id);
}

// A class holds what points at it: its tile counts each held kind and previews their names.
function holdings(source, record)
{
    return KindOf(kinds.class).tile.counts.map(rule => (
        {
            rule,
            held: heldBy(source, rule, record),
        }
    ));
}

// A built-in class counts its starter deck or kits too, and says how many of the count they are.
function countText(rule, records, record)
{
    const starter = record[rule.starterField] ?? NO_STARTER;
    const text = PluralStudioText(rule.textKey, records.length + starter);
    return starter
        ? `${text} (${StudioText(rule.starterTextKey, { starter })})`
        : text;
}

function classEntry(source, record)
{
    const held = holdings(source, record);
    const separator = StudioText(textKeys.classSeparator);
    const origin = StudioText(record.builtin
        ? textKeys.classBuiltIn
        : textKeys.classCustom);
    const counts = held.map(({ rule, held: records }) => countText(rule, records, record));
    const meta = [origin, ...counts].join(separator);
    return {
        ...containerFacts(kinds.class, meta),
        kind: kinds.class,
        id: record.id,
        name: record.name,
        classId: record.id,
        cls: record.name,
        meta,
        metaOnly: true,
        builtin: Boolean(record.builtin),
        tint: record.tint,
        cp: 0,
        items: [
            ...(record.starterNames ?? NO_ITEMS),
            ...held.flatMap(({ held: records }) => records.map(row => row.name)),
        ],
        boxArt: ResolveBoxArt(record.boxArt, source.cards),
        def: record,
    };
}

// A character's tile reads its facts from the kind file: the flag it is marked with (an enemy)
// and the fields its second line prints, those the record has a value for.
function characterEntry(source, record)
{
    const { tile, fields } = KindOf(kinds.character);
    const fieldOf = id => fields.find(candidate => candidate.id === id);
    const nameOf = source.recordNameOf ?? ((kind, id) => id);
    const textOf = id => FieldText(fieldOf(id), record, nameOf);
    const held = tile.facts.filter(id => record[id] !== undefined && record[id] !== '');
    const meta = held
        .map(textOf)
        .join(StudioText(textKeys.classSeparator));
    const lines = held.map(id => StudioText(
        tile.factLineKey,
        {
            label: StudioText(fieldOf(id).labelKey),
            value: textOf(id),
        },
    ));
    const flagged = Boolean(record[tile.flag.field]);
    const flagKey = flagged
        ? tile.flag.textKey
        : tile.flag.noTextKey;
    return {
        ...containerFacts(kinds.character, meta),
        kind: kinds.character,
        id: record.id,
        name: record.name,
        classId: record.classId,
        cls: classLabel(source, record.classId),
        meta,
        metaOnly: true,
        builtin: record.builtin !== false,
        badgeText: StudioText(flagKey),
        badgeClass: flagged
            ? tile.flag.badgeClass
            : undefined,
        typeText: StudioText(flagKey),
        cp: 0,
        items: lines,
        boxArt: CharacterBoxArt(record),
        def: record,
    };
}

// A card type the source names keeps its own word; one that no deck can hold has no CP.
function cardMetaOf(source, def, cp)
{
    const type = source.cardTypeName?.(def) ?? capitalise(def.type);
    const scored = source.cardScored?.(def) ?? true;
    const textKey = scored
        ? 'workspaceGallery.meta.card'
        : 'workspaceGallery.meta.cardUnscored';
    return {
        type,
        text: StudioText(
            textKey,
            {
                type,
                cp,
            },
        ),
    };
}

function cardEntry(source, def)
{
    const cp = source.cardPower(def);
    const cardMeta = cardMetaOf(source, def, cp);
    return {
        ...cardFilterFacts(source, def),
        kind: kinds.card,
        id: def.id,
        name: def.name,
        classId: def.class,
        cls: classLabel(source, def.class),
        meta: cardMeta.text,
        cp,
        def,
        typeText: cardMeta.type,
        rarity: capitalise(def.rarity),
        costOf: () => source.cardCosts?.(def) ?? null,
        effectOf: () => source.cardEffectText?.(def) ?? '',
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
        typeText: capitalise(item.kind),
        rarity: capitalise(item.rarity),
        costOf: NO_COST,
        effectOf: () => source.itemEffectText?.(item) ?? '',
    };
}

function deckEntry(source, deck)
{
    const cardIds = deck.cardIds || NO_ITEMS;
    const meta = PluralStudioText('workspaceGallery.meta.deck', cardIds.length);
    return {
        ...containerFacts(kinds.deck, meta),
        kind: kinds.deck,
        id: deck.id,
        name: deck.name,
        classId: deck.assignedClassId,
        cls: classLabel(source, deck.assignedClassId),
        meta,
        active: Boolean(deck.isActiveDeckList),
        cp: 0,
        items: namesOf(cardIds, source.cards, card => card.id),
        boxArt: ResolveBoxArt(deck.boxArt, source.cards),
        def: deck,
    };
}

function loadoutEntry(source, loadout)
{
    const itemKeys = loadout.itemKeys || NO_ITEMS;
    const meta = PluralStudioText('workspaceGallery.meta.loadout', itemKeys.length);
    return {
        ...containerFacts(kinds.loadout, meta),
        kind: kinds.loadout,
        id: loadout.id,
        name: loadout.name,
        classId: loadout.assignedClassId,
        cls: classLabel(source, loadout.assignedClassId),
        meta,
        cp: 0,
        items: namesOf(itemKeys, source.items, item => item.key),
        boxArt: ResolveBoxArt(loadout.boxArt, source.cards),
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
 * Every gallery row from the records. source: { cards, items, decks, loadouts, classes and characters (optional),
 * recordsOf(kind) (needed with classes), galleryOrder, classNameOf(classId), cardPower(card),
 * itemPower(item) }. Rows come in kind order.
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
        ...(source.characters ?? NO_ITEMS).map(record => characterEntry(source, record)),
        ...(source.classes ?? NO_ITEMS).map(record => classEntry(source, record)),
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
