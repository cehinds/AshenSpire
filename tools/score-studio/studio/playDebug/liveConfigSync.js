// Pushes every changed Game rules section into the running Playtest at once, so a setting can be
// tuned while the fight runs: no restart, no deploy. One message carries each changed
// file#key and its new value; the game applies it in place (src/dev/studioDebugConfig.js).
import config from './liveConfigSync.json' with { type: 'json' };
import {
    LiveConfigMessages,
    OnPlayDebugReady,
    PlayDebugState,
    SendPlayDebug,
} from './playDebugChannel.js';

const liveConfig = LiveConfigMessages;
const lastSent = new Map();
let latestFiles = [];

function parsed(text)
{
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return undefined;
    }
}

/** The sections of `files` that differ from what was last sent, as { key, value } changes. */
export function ChangedSections(files, sent = lastSent)
{
    return files
        .filter((file) => file.path.includes(config.sectionPrefix))
        .filter((file) => sent.get(file.path) !== file.text)
        .map((file) => ({ key: file.path, text: file.text, value: parsed(file.text) }))
        .filter((change) => change.value !== undefined);
}

function pushChanges(changes, sent = lastSent)
{
    if (changes.length === 0 || !PlayDebugState().ready)
    {
        return false;
    }
    SendPlayDebug(liveConfig.toGame.changed, {
        changes: changes.map(({ key, value }) => ({ key, value })),
    });
    changes.forEach((change) => sent.set(change.key, change.text));
    return true;
}

function onContentSync(event)
{
    latestFiles = event?.detail?.files ?? [];
    pushChanges(ChangedSections(latestFiles));
}

// A game that has just connected knows only what was deployed, so it is sent the open sections.
function onGameReady()
{
    lastSent.clear();
    pushChanges(ChangedSections(latestFiles.filter((file) => file.dirty)));
}

/** Starts following the sections; later calls do nothing more. */
export function InstallLiveConfigSync()
{
    window.removeEventListener(config.syncEvent, onContentSync);
    window.addEventListener(config.syncEvent, onContentSync);
    OnPlayDebugReady(onGameReady);
}

/** For tests: forgets what was sent. */
export function ResetLiveConfigSent()
{
    lastSent.clear();
}
