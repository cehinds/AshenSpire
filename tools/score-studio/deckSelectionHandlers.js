// What each selection bar action does to the checked cards of the open deck.
import barTable from './deckSelectionBar.json' with { type: 'json' };
import {
    CopyToDeck,
    DuplicateInDeck,
    MoveToDeck,
    RemoveFromDeck,
} from './deckSelectionActions.js';
import { resolveStudioDeck } from './deckCatalog.js';
import { StudioText } from './studioText.js';

const TextKey = Object.freeze({
    removed: 'gallery.deckBar.removed',
    duplicated: 'gallery.deckBar.duplicated',
    moved: 'gallery.deckBar.moved',
    copied: 'gallery.deckBar.copied',
    cardsMore: 'gallery.deckBar.cardsMore',
    costChanged: 'gallery.deckBar.costChanged',
    rarityChanged: 'gallery.deckBar.rarityChanged',
});

export class DeckSelectionHandlers
{
    #ctx;
    #state;
    #checked;
    #getDeck;
    #shownIds;
    #refresh;
    #table;

    /** ctx hooks used: mutateDeck, toast, adjustCost, setRarity and applyAutoNames. */
    constructor({ ctx, state, checked, getDeck, shownIds, refresh })
    {
        this.#ctx = ctx;
        this.#state = state;
        this.#checked = checked;
        this.#getDeck = getDeck;
        this.#shownIds = shownIds;
        this.#refresh = refresh;
        this.#table = {
            selectAll: () => this.#shownIds().forEach(id => this.#checked.add(id)),
            selectNone: () => this.#checked.clear(),
            remove: () => this.#editOpenDeck(RemoveFromDeck, TextKey.removed),
            duplicate: () => this.#editOpenDeck(DuplicateInDeck, TextKey.duplicated),
            moveTo: targetId => this.#moveOrCopy(targetId, true),
            copyTo: targetId => this.#moveOrCopy(targetId, false),
            costDown: () => this.#adjustCost(-barTable.costStep),
            costUp: () => this.#adjustCost(barTable.costStep),
            autoRename: () => this.#ctx.applyAutoNames?.([...this.#checked]),
            setRarity: rarity => this.#setRarity(rarity),
        };
    }

    /** Runs one bar action, then repaints the panel. */
    run(actionId, argument)
    {
        this.#table[actionId](argument);
        this.#refresh();
    }

    #toast(key, tokens)
    {
        this.#ctx.toast?.(StudioText(key, tokens));
    }

    // The checked cards by name; a long list shows the first few and counts the rest.
    #cardNames(ids)
    {
        const named = ids.map(id => this.#state.cards?.find(card => card.id === id)?.name ?? id);
        const shown = named.slice(0, barTable.nameLimit).join(barTable.nameSeparator);
        const more = named.length - barTable.nameLimit;
        return more > 0
            ? StudioText(TextKey.cardsMore, {
                names: shown,
                more,
            })
            : shown;
    }

    #editOpenDeck(change, textKey)
    {
        const deck = this.#getDeck();
        const ids = [...this.#checked];
        const editedId = this.#ctx.mutateDeck(deck.id, (decks, id) => change(decks, id, ids));
        const edited = resolveStudioDeck(this.#state, editedId) ?? deck;
        this.#toast(textKey, {
            cards: this.#cardNames(ids),
            deck: edited.name,
        });
        if (change === RemoveFromDeck)
        {
            this.#checked.clear();
        }
    }

    #moveOrCopy(targetId, move)
    {
        const deck = this.#getDeck();
        const ids = [...this.#checked];
        const target = resolveStudioDeck(this.#state, targetId);
        const edit = move
            ? (decks, id) => MoveToDeck(decks, id, targetId, ids)
            : decks => CopyToDeck(decks, targetId, ids);
        this.#ctx.mutateDeck(move ? deck.id : targetId, edit);
        this.#toast(
            move
                ? TextKey.moved
                : TextKey.copied,
            {
                cards: this.#cardNames(ids),
                target: target?.name,
            },
        );
        if (move)
        {
            this.#checked.clear();
        }
    }

    #adjustCost(delta)
    {
        const count = this.#ctx.adjustCost([...this.#checked], delta);
        this.#toast(TextKey.costChanged, { count });
    }

    #setRarity(rarity)
    {
        const count = this.#ctx.setRarity([...this.#checked], rarity);
        this.#toast(TextKey.rarityChanged, {
            count,
            rarity,
        });
    }
}
