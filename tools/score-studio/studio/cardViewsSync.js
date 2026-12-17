// Keeps the card views the faces follow in step with the Card views Game rules section: live as
// it is edited, and from the open project's saved draft when it loads.
import config from './cardViewsSync.json' with { type: 'json' };
import { SetCardViewsPreview } from '../engineAdapter.js';
import { state } from './studioState.js';

function parsed(text)
{
    if (!text)
    {
        return undefined;
    }
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return undefined;
    }
}

function applyTexts(texts)
{
    return SetCardViewsPreview(parsed(texts.get(config.file)));
}

function onContentSync(event)
{
    const files = event?.detail?.files ?? [];
    applyTexts(new Map(files.map((file) => [file.path, file.text])));
}

/** Applies the open project's saved draft of the section; call when a project loads. */
export function SyncCardViewsFromDraft()
{
    applyTexts(new Map(Object.entries(state.gameContent ?? {})));
}

/** Starts following the section live; later calls do nothing more. */
export function InstallCardViewsSync()
{
    window.removeEventListener(config.syncEvent, onContentSync);
    window.addEventListener(config.syncEvent, onContentSync);
}
