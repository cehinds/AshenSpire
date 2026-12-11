// Keeps the card wording the grammar reads in step with the lists as the Game rules sections
// edit them, then draws the selected card's text and trigger sentences again.
import config from './cardWordingSync.json' with { type: 'json' };
import { SetCardTextWording } from '../engineAdapter.js';
import { WordingFromFiles } from './cardWordingFiles.js';
import { SelectedCardDef } from './cardEdit.js';
import { IsAutoText, SetAutoText } from './workspace/inspector/cardFieldEdits.js';
import { RedrawInspector } from './workspace/inspector/inspectorRedraw.js';

function refreshSelectedCard()
{
    const card = SelectedCardDef();
    if (card && IsAutoText(card))
    {
        SetAutoText(card.id, true);
    }
    RedrawInspector();
}

let appliedWording = null;

function onContentSync(event)
{
    const lists = WordingFromFiles(event?.detail?.files ?? []);
    const wording = JSON.stringify(lists);
    // Only a change to the wording lists redraws the card text; other edits leave it alone.
    if (!Object.keys(lists).length || wording === appliedWording)
    {
        return;
    }
    appliedWording = wording;
    SetCardTextWording(lists);
    refreshSelectedCard();
}

/** Starts following the wording lists; later calls do nothing. */
export function InstallCardWordingSync()
{
    window.removeEventListener(config.syncEvent, onContentSync);
    window.addEventListener(config.syncEvent, onContentSync);
}
