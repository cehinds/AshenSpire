// Box art on the records themselves: a deck list or a loadout with its art set or cleared, and
// the "Use art for" choices of a card. Pure, so a test can run them without the page.
import boxArtConfig from './boxArt.json' with { type: 'json' };
import {
    BoxArtFromCard,
    BoxArtOf,
    WithBoxArt,
} from './boxArtModel.js';

const kinds = boxArtConfig.recordKinds;

/** The deck list with one deck's art set (null clears it); other decks are the same objects. */
export function DecksWithBoxArt(decks, deckId, boxArt)
{
    return decks.map((deck) => deck.id === deckId
        ? WithBoxArt(deck, boxArt)
        : deck
    );
}

/** The loadout with its art set (null clears it). */
export function LoadoutWithBoxArt(loadout, boxArt)
{
    return WithBoxArt(loadout, boxArt);
}

function targetOf(kind, record)
{
    return {
        kind,
        id: record.id,
        name: record.name,
    };
}

/**
 * The decks, then the loadouts, then the custom classes, a card's art can be used for, as
 * { kind, id, name }.
 */
export function ArtTargets(decks, loadouts, classes = [])
{
    return [
        ...decks.map((deck) => targetOf(kinds.deck, deck)),
        ...loadouts.map((loadout) => targetOf(kinds.loadout, loadout)),
        ...classes.map((record) => targetOf(kinds.class, record)),
    ];
}

/**
 * The "Use art for" menu entries of a card: a head and an entry for each kind that has targets.
 * apply(target, boxArt) sets the art; heads holds the words of the two heads.
 */
export function UseArtForEntries(cardId, targets, apply, heads)
{
    const entries = [];
    for (const kind of Object.values(kinds))
    {
        const ofKind = targets.filter((target) => target.kind === kind);
        if (!ofKind.length)
        {
            continue;
        }
        entries.push({ head: heads[kind] });
        for (const target of ofKind)
        {
            entries.push({
                label: target.name,
                run: () => apply(target, BoxArtFromCard(cardId)),
            });
        }
    }
    return entries;
}

/**
 * The cards an exported deck or loadout bundles: the member cards, then the card its art comes
 * from when that card is not already one. The art card is a dependency, never a member.
 */
export function BundleCards(record, cards, memberIds = [])
{
    const wanted = new Set(memberIds);
    const art = BoxArtOf(record);
    if (art?.source === boxArtConfig.sources.card)
    {
        wanted.add(art.cardId);
    }
    return (cards || []).filter((card) => wanted.has(card.id));
}
