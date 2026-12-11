// Receives the game's Tune in place edits and writes them into the same Game rules section the
// fields edit, so the fields show them, the project counts as unsaved, and the usual sync sends
// them back to the game.
import config from './liveConfigSync.json' with { type: 'json' };
import { ApplyConfigEdit } from './liveConfigEdit.js';
import { LiveConfigMessages, RegisterPlayDebugHandlers } from './playDebugChannel.js';
import { ContentEditorStore, RedrawContentSection } from '../../contentEditor/contentEditor.js';

async function onEdit(edit)
{
    const store = await ContentEditorStore();
    if (await ApplyConfigEdit(store, edit))
    {
        RedrawContentSection(config.handFeelSectionId);
    }
}

/** Starts listening for the game's edits; later calls do nothing more. */
export function InstallLiveConfigEdit()
{
    RegisterPlayDebugHandlers({ [LiveConfigMessages.toStudio.edit]: onEdit });
}
