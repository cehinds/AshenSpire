// Grouping and sorting of the open deck's rows, and the counts of the stats strip.
import sortTable from './deckSort.json' with { type: 'json' };
import { StaminaCostOf } from '../../src/model/chargedCost.js';
import { CopiesOf } from './deckCopies.js';
import { StudioText } from './studioText.js';

const NO_GROUP_KEY = 'all';

function costOf(card)
{
    return Math.max(0, Math.round(Number(StaminaCostOf(card)) || 0));
}

const groupers = Object.freeze({
    cost: card => ({
        key: `cost:${costOf(card)}`,
        order: costOf(card),
        title: StudioText(
            'gallery.deckSort.costGroup',
            { cost: costOf(card) },
        ),
    }),
    type: (card) =>
    {
        const type = card.type || sortTable.fallbackType;
        return {
            key: `type:${type}`,
            order: type,
            title: type,
        };
    },
    rarity: (card) =>
    {
        const rarity = card.rarity || sortTable.fallbackRarity;
        const rank = sortTable.rarityOrder.indexOf(rarity);
        return {
            key: `rarity:${rarity}`,
            order: rank < 0
                ? sortTable.rarityOrder.length
                : rank,
            title: rarity,
        };
    },
    none: () => ({
        key: NO_GROUP_KEY,
        order: 0,
        title: StudioText('gallery.deckSort.allGroup'),
    }),
});

/** The group a card sits in for a sort mode, or null for the default class-and-type groups. */
export function GroupFor(card, modeId)
{
    const mode = sortTable.modes.find(row => row.id === modeId);
    const grouper = groupers[mode?.groupBy];
    return grouper
        ? grouper(card)
        : null;
}

/** The order of cards inside a group: by name, then id. */
export function CompareCards(left, right)
{
    return left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
}

function tally(counts, key, amount)
{
    counts.set(key, (counts.get(key) || 0) + amount);
}

/** Counts by type, rarity and SP cost for a deck, each card counted by its copies. */
export function DeckStats(deck, cards)
{
    const byId = new Map((cards || []).map(card => [card.id, card]));
    const stats = {
        type: new Map(),
        rarity: new Map(),
        cost: new Array(sortTable.stats.costBuckets).fill(0),
    };
    for (const cardId of deck.cardIds)
    {
        const card = byId.get(cardId);
        if (!card)
        {
            continue;
        }
        const copies = CopiesOf(deck, cardId);
        tally(stats.type, card.type || sortTable.fallbackType, copies);
        tally(stats.rarity, card.rarity || sortTable.fallbackRarity, copies);
        stats.cost[Math.min(costOf(card), stats.cost.length - 1)] += copies;
    }
    return stats;
}

/** The stats as one line of words. */
export function StatsText(stats)
{
    const list = counts => [...counts].map(([name, count]) => `${name} ${count}`).join(
        StudioText('gallery.deckSort.separator'),
    );
    const last = stats.cost.length - 1;
    const costs = stats.cost.map((count, cost) => cost === last
        ? `${cost}+ ${count}`
        : `${cost} ${count}`
    ).join(StudioText('gallery.deckSort.separator'));
    return StudioText(
        'gallery.deckSort.stats',
        {
            types: list(stats.type),
            rarities: list(stats.rarity),
            costs,
        },
    );
}
