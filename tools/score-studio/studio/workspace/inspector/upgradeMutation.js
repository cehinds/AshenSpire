// One undoable edit of a card's upgrade block. Auto keeps the upgraded text written from the
// upgraded effects, in the same step as the edit.
import { MutateSelectedCard } from '../../cardEdit.js';
import { PruneEmptyUpgrade } from '../../upgradeEdit.js';
import { IsUpgradeAutoText, SyncUpgradeText } from '../../upgradeAutoText.js';
import { WithCardSelected } from './cardFieldEdits.js';

const KEPT_AS_TYPED = {
    autoName: false,
    autoText: false,
};

/** Runs change(def) on the card's upgrade as one history step, then syncs Auto text. */
export function MutateUpgrade(cardId, change)
{
    WithCardSelected(cardId, () => MutateSelectedCard((def) =>
    {
        const autoBefore = IsUpgradeAutoText(def);
        change(def);
        SyncUpgradeText(def, autoBefore);
        PruneEmptyUpgrade(def);
    }, KEPT_AS_TYPED));
}

/** Runs the edit on the card without Auto's rewrite of the words (the words are the edit). */
export function MutateCardAsTyped(cardId, change)
{
    WithCardSelected(cardId, () => MutateSelectedCard(change, KEPT_AS_TYPED));
}
