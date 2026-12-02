// Edits to several cards at once from the Decks pane: one undo step, saved and shown everywhere.
import { state } from './studioState.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { ClearNewDraft, RefreshSubclassEdit } from './cardEdit.js';
import { ChargedCardCosts, PinStudioStamina } from './chargedCosts.js';
import { LiveCardIdFor } from './cardModel.js';
import { StaminaCostOf } from '../../../src/model/chargedCost.js';

function shownCosts(card)
{
    const charged = ChargedCardCosts(LiveCardIdFor(card));
    return charged ?? {
        stamina: Number(StaminaCostOf(card)) || 0,
        mana: card.manaCost ?? 0,
    };
}

/** Runs applyEdit on each card, as one undo step. Returns how many cards changed. */
export function EditCardsById(ids, applyEdit)
{
    const wanted = new Set(ids);
    const cards = state.cards.filter(card => wanted.has(card.id));
    const changed = cards.filter((card) =>
    {
        const before = JSON.stringify(card);
        const probe = structuredClone(card);
        applyEdit(probe);
        return JSON.stringify(probe) !== before;
    });
    if (!changed.length)
    {
        return 0;
    }
    PushHistory();
    for (const card of changed)
    {
        applyEdit(card);
        ClearNewDraft(card);
        card._edited = true;
        RefreshSubclassEdit(card);
    }
    SyncAllViews();
    SaveDraft({ autoName: false });
    return changed.length;
}

/** Moves each card's SP cost by `delta` through the same pin the card editor uses. */
export function AdjustStaminaCost(ids, delta)
{
    return EditCardsById(ids, (card) =>
    {
        const shown = shownCosts(card);
        PinStudioStamina(card, Math.max(0, shown.stamina + delta), shown);
    });
}

/** Sets the rarity of each card. */
export function SetCardsRarity(ids, rarity)
{
    return EditCardsById(ids, (card) =>
    {
        card.rarity = rarity;
    });
}
