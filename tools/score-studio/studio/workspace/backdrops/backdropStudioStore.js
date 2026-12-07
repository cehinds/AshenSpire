// Live state, undo history, disk persistence (content/source/combatBackdropOverrides.json),
// and live Playtest hot-patch bridge for Score Studio's Combat Backdrop Studio.
import stockOverrides from '../../../../../content/source/combatBackdropOverrides.json' with { type: 'json' };
import protocol from '../../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import playDebugConfig from '../../playDebug/playDebug.json' with { type: 'json' };
import { StartPlayFight } from '../../playView.js';
import { ShowGame } from '../topbar/showGame.js';
import { LoadSourceText, SaveSourceText } from '../nav/sourceFiles.js';
import {
    HydrateBackdropScene,
    SerializeBackdropOverrides,
} from './backdropCatalogModel.js';
import config from './backdropStudioConfig.json' with { type: 'json' };

const {
    codeFiles,
    storageKey,
    viewportPresets,
    limits,
    strings,
} = config;

const listeners = new Set();
const history = [];

const store = {
    scenes: cloneJson(stockOverrides?.scenes ?? {}),
    rules: cloneJson(stockOverrides?.rules ?? []),
    sceneId: strings.defaultSceneId,
    selectedLayerId: strings.empty,
    presetId: viewportPresets[0].id,
    playingLoop: true,
    assetQuery: strings.empty,
    sim: {
        seatId: config.seats[1],
        regionId: config.regions[1],
        nodeType: config.nodeTypes[1],
        nodeTag: config.nodeTags[0],
        timeId: config.times[1],
        weatherId: config.weathers[1],
    },
};

function cloneJson(value)
{
    return JSON.parse(JSON.stringify(value));
}

function notify()
{
    listeners.forEach((fn) => fn(store));
}

/** Subscribes a view callback to Backdrop Studio state changes. */
export function SubscribeBackdropStudio(fn)
{
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Returns the live Backdrop Studio state object. */
export function BackdropStudioState()
{
    return store;
}

/** Returns the active hydrated scene and selected layer object. */
export function ActiveBackdropScene()
{
    const scene = HydrateBackdropScene(store.sceneId, store.scenes[store.sceneId]);
    const layers = scene?.layers ?? [];
    const chosen = layers.find((layer) => layer.id === store.selectedLayerId) ?? layers[0] ?? null;
    if (chosen && chosen.id !== store.selectedLayerId)
    {
        store.selectedLayerId = chosen.id;
    }
    return {
        scene,
        layer: chosen,
    };
}

/** Selects a combat scene in Backdrop Studio. */
export function SelectBackdropScene(sceneId)
{
    if (!sceneId)
    {
        return;
    }
    store.sceneId = sceneId;
    store.selectedLayerId = strings.empty;
    notify();
}

/** Updates UI-only controls (selected layer, viewport preset, scroll playback, simulator fields). */
export function PatchBackdropUi(patch)
{
    Object.assign(store, patch);
    notify();
}

function pushUndo()
{
    history.push({
        scenes: cloneJson(store.scenes),
        rules: cloneJson(store.rules),
    });
    if (history.length > limits.maxHistory)
    {
        history.shift();
    }
}

/** Records an undo snapshot and mutates the active scene's editable backdrop config. */
export function MutateBackdropScene(mutator, sceneId = store.sceneId)
{
    pushUndo();
    const id = sceneId || strings.defaultSceneId;
    const draft = cloneJson(HydrateBackdropScene(id, store.scenes[id]));
    mutator(draft);
    store.scenes[id] = draft;
    SyncBackdropSession();
    notify();
}

/** Records an undo snapshot and mutates the Seat / Node-Tag generation rules array. */
export function MutateBackdropRules(mutator)
{
    pushUndo();
    const draft = cloneJson(store.rules);
    mutator(draft);
    store.rules = draft;
    SyncBackdropSession();
    notify();
}

/** Undoes the last Backdrop Studio edit. */
export function UndoBackdropStudio()
{
    if (!history.length)
    {
        return false;
    }
    const prev = history.pop();
    store.scenes = prev.scenes;
    store.rules = prev.rules;
    SyncBackdropSession();
    notify();
    return true;
}

/** Resets the active scene override back to stock defaults. */
export function ResetBackdropScene(sceneId = store.sceneId)
{
    if (!store.scenes[sceneId])
    {
        return false;
    }
    pushUndo();
    delete store.scenes[sceneId];
    store.selectedLayerId = strings.empty;
    SyncBackdropSession();
    notify();
    return true;
}

/** Returns the serialized combatBackdropOverrides.json table reflecting live edits. */
export function CurrentBackdropOverrideTable()
{
    return SerializeBackdropOverrides(store.scenes, store.rules);
}

/** Syncs live backdrop overrides into sessionStorage for Playtest boot/reload. */
export function SyncBackdropSession()
{
    try
    {
        globalThis.sessionStorage?.setItem(
            storageKey,
            JSON.stringify(CurrentBackdropOverrideTable()),
        );
    }
    catch
    {
        // Ignore storage errors in headless/restricted contexts.
    }
}

/** Sends a live `backdrop` hot-patch to the running Playtest iframe via studioDebugProtocol. */
export function PushBackdropLive()
{
    SyncBackdropSession();
    const frameWin = document.getElementById(playDebugConfig.frameId)?.contentWindow;
    if (!frameWin)
    {
        return false;
    }
    frameWin.postMessage(
        {
            channel: protocol.channel,
            version: protocol.version,
            kind: protocol.patch.toGame.apply,
            payload: {
                requestId: String(Date.now()),
                now: true,
                changes: [
                    {
                        kind: protocol.patch.kinds.backdrop,
                        value: CurrentBackdropOverrideTable(),
                    },
                ],
            },
        },
        globalThis.location.origin,
    );
    return true;
}

/** Saves `content/source/combatBackdropOverrides.json` via PUT /__content/file. */
export async function SaveBackdropOverridesToDisk()
{
    SyncBackdropSession();
    const table = CurrentBackdropOverrideTable();
    await LoadSourceText(codeFiles.overrides);
    const saved = await SaveSourceText(
        codeFiles.overrides,
        JSON.stringify(table, null, limits.jsonIndent),
    );
    return {
        savedToFile: !saved?.problem,
        path: codeFiles.overrides,
    };
}

/** Launches Playtest combat with the live backdrop overrides active. */
export function TestBackdropInCombat()
{
    SyncBackdropSession();
    ShowGame();
    const pushed = PushBackdropLive();
    StartPlayFight();
    return pushed;
}
