// Selection sync, Studio's half. A press on a game object selects its record here and lights its
// Watch row; a record selected here is outlined in the fight. It never takes focus from the game,
// and the Link selection button turns it off.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playDebugInspect.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../studioEnv.js';
import { CurrentExplorerFiles } from '../workspace/explorer/explorerSource.js';
import { OnGallerySelected } from '../workspace/gallery/galleryRedraw.js';
import { SelectEntry } from '../workspace/gallery/galleryActions.js';
import { SelectedRecord } from '../workspace/code/codeSelection.js';
import { RevealPane } from '../workspace/hosted/revealPane.js';
import {
    OnPlayDebugReady,
    RegisterPlayDebugHandlers,
    SendPlayDebug,
} from './playDebugChannel.js';
import { FileOf } from './playDebugInspectModel.js';
import { HighlightTargets } from './playSelectionModel.js';
import { ScopedKey } from './playWatchScope.js';
import { LocateWatchPath } from './watchState.js';

const { toGame, toStudio } = protocol.selection;
const { selection, panes } = config;
const STORAGE_KEY = ScopedKey(selection.storageKey);
const listeners = new Set();
let linked = null;
let installed = false;

/** True while Link selection is on. It is kept in this browser; on until turned off. */
export function IsSelectionLinked()
{
    if (linked === null)
    {
        const stored = ReadStoredJson(STORAGE_KEY, null);
        linked = stored === null
            ? selection.defaultLinked
            : stored === selection.storedOn;
    }
    return linked;
}

/** Calls the listener when Link selection changes; returns the remover. */
export function SubscribeSelectionLink(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function sendLink()
{
    SendPlayDebug(toGame.link, { on: IsSelectionLinked() });
}

function selectedRecords()
{
    const record = SelectedRecord();
    return record
        ? [record]
        : [];
}

/** Outlines, in the fight, every instance of the records selected here. */
function sendHighlight()
{
    SendPlayDebug(toGame.highlight, { targets: HighlightTargets(selectedRecords()) });
}

/** Turns Link selection on or off; the game is told, and outlines come back or go. */
export function SetSelectionLinked(on)
{
    linked = on;
    WriteStoredJson(STORAGE_KEY, on
        ? selection.storedOn
        : selection.storedOff);
    sendLink();
    sendHighlight();
    listeners.forEach((listener) => listener(on));
}

// Selecting the record only changes what Studio shows; no pane takes focus unless configured.
function onPick(payload)
{
    if (!IsSelectionLinked() || !payload?.hit)
    {
        return;
    }
    const file = FileOf(payload.hit, CurrentExplorerFiles());
    if (file)
    {
        SelectEntry({
            kind: file.kind,
            id: file.ref,
        });
        if (selection.revealInspector)
        {
            RevealPane(panes.inspector);
        }
    }
    if (payload.watch)
    {
        LocateWatchPath(payload.watch);
    }
}

function onConnected()
{
    sendLink();
    sendHighlight();
}

/** Listens for presses in the game and for the selection here. Safe to call once at start. */
export function InstallPlaySelection()
{
    if (installed)
    {
        return;
    }
    installed = true;
    RegisterPlayDebugHandlers({ [toStudio.pick]: onPick });
    OnGallerySelected(sendHighlight);
    OnPlayDebugReady(onConnected);
}
