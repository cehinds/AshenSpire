// The Code view follows what Studio has selected: a card or equipment chosen in the gallery opens
// its JSON, unless the file that shows has edits that are not applied yet.
import explorer from '../config/explorer.json' with { type: 'json' };
import { CurrentExplorerFiles } from '../explorer/explorerSource.js';
import { state } from '../../studioState.js';
import { CodeHasEdits } from './codeView.js';
import { OpenTab } from './codeState.js';

const { kinds } = explorer;
const follow = {
    cardId: null,
    itemKey: null,
};

/** The card and equipment Studio has selected, as { kind, ref } records. */
export function SelectedRecords()
{
    return [
        {
            kind: kinds.card,
            ref: state.selectedCardId,
        },
        {
            kind: kinds.item,
            ref: state.selectedItemKey,
        },
    ].filter((record) => record.ref);
}

function openRecord(record)
{
    const file = CurrentExplorerFiles()
        .find((listed) => listed.kind === record.kind && listed.ref === record.ref);
    if (file)
    {
        OpenTab(file);
    }
}

// The kind of record whose selection changed since the last call; a card wins over equipment.
function changedKind()
{
    if (follow.cardId !== state.selectedCardId)
    {
        return kinds.card;
    }
    return follow.itemKey !== state.selectedItemKey
        ? kinds.item
        : null;
}

/**
 * Opens the selected card or equipment when the selection changed since the last call (or always,
 * with force). Nothing opens while the shown file has edits not applied.
 */
export function FollowSelection(force = false)
{
    const records = SelectedRecords();
    const kind = changedKind();
    follow.cardId = state.selectedCardId;
    follow.itemKey = state.selectedItemKey;
    const target = force
        ? records[0]
        : records.find((record) => record.kind === kind);
    if (!target || CodeHasEdits())
    {
        return;
    }
    openRecord(target);
}
