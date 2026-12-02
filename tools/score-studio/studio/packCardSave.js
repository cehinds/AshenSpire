// What File > Save writes into the game's card file: each pack card's changed keys, measured
// against the cards as the game loaded them and as the last Save left them.
import { state } from './studioState.js';
import { Clone, registries } from './studioCore.js';
import { NormalizeStudioCard } from './cardModel.js';
import { EditedCards, RemovedCoreIds } from './history.js';
import { CreatePackCardBaseline } from '../packCardChanges.js';
import { IsStudioPackCardId } from '../studioSaveFiles.js';

// A card as the game loaded it, normalised as the Studio list is, or null for a new card.
function gameCardOf(id)
{
    if (!registries.cards.has(id))
    {
        return null;
    }
    return NormalizeStudioCard(Clone(registries.cards.get(id)));
}

const packCardBaseline = CreatePackCardBaseline(gameCardOf);

function isEditedCard(card)
{
    return Boolean(card._edited || card._custom);
}

// Cards outside the game card file's id namespaces (generated, subclass) stay in the draft.
function packNamespaceCards()
{
    return state.cards.filter((card) => IsStudioPackCardId(card.id));
}

/** The card as the game file holds it now (the last Save, else as loaded), or null if new. */
export function PackBaselineCardOf(id)
{
    return packCardBaseline.baselineOf(id);
}

export function PackCardChanges()
{
    return packCardBaseline.changes(packNamespaceCards(), isEditedCard);
}

export function PackRemovedIds()
{
    return RemovedCoreIds().filter(IsStudioPackCardId);
}

export function SnapshotPackCards()
{
    return packCardBaseline.snapshot(packNamespaceCards(), isEditedCard, PackRemovedIds());
}

export function MarkPackCardsSaved(snapshot)
{
    packCardBaseline.markSaved(snapshot);
}

// Edits and removals a Save cannot write to the game's card file.
export function HeldBackCardCount()
{
    const isHeldBack = (id) => !IsStudioPackCardId(id);
    const heldEdits = EditedCards().filter((card) => isHeldBack(card.id));
    const heldRemovals = RemovedCoreIds().filter(isHeldBack);
    return heldEdits.length + heldRemovals.length;
}
