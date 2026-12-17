// Live state, undo/redo history, Solo layer isolation, A/B stock compare, dirty/diff/validation
// tracking, Split Beside Playtest, disk persistence (games/ashenspire/content/combatBackdropOverrides.json),
// and instant live Playtest hot-patch bridge for Score Studio's Combat Backdrop Studio V2.
import stockOverrides from '../../../../../games/ashenspire/content/combatBackdropOverrides.json' with { type: 'json' };
import protocol from '../../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { ValidateBackdropOverrides } from '../../../../../src/model/combatBackdropOverrides.js';
import playDebugConfig from '../../playDebug/playDebug.json' with { type: 'json' };
import { StartPlayFight } from '../../playView.js';
import { ShowGame } from '../topbar/showGame.js';
import { MovePane } from '../panels/panelsActions.js';
import { DropTypes } from '../panels/panelsShared.js';
import { LoadSourceText, SaveSourceText } from '../nav/sourceFiles.js';
import {
    HydrateBackdropScene,
    SerializeBackdropOverrides,
} from './backdropCatalogModel.js';
import { BuildBackdropDiff } from './backdropStudioAnalysis.js';
import config from './backdropStudioConfig.json' with { type: 'json' };

const {
    playPaneId,
    splitSide,
    codeFiles,
    storageKey,
    viewportPresets,
    defaults,
    limits,
    strings,
} = config;

const listeners = new Set();
const undoStack = [];
const redoStack = [];

const initialStockTable = SerializeBackdropOverrides(
    stockOverrides?.scenes ?? {},
    stockOverrides?.rules ?? [],
);

const store = {
    scenes: cloneJson(stockOverrides?.scenes ?? {}),
    rules: cloneJson(stockOverrides?.rules ?? []),
    sceneId: strings.defaultSceneId,
    selectedLayerId: strings.empty,
    soloLayerId: strings.empty,
    presetId: viewportPresets[defaults.zero].id,
    playingLoop: defaults.playingLoop,
    showSafeZones: defaults.showSafeZones,
    showMultiAspect: defaults.showMultiAspect,
    seamCheck: defaults.seamCheck,
    compareStock: defaults.compareStock,
    stageTool: defaults.stageTool,
    parallaxScrub: defaults.parallaxScrub,
    assetQuery: strings.empty,
    sim: {
        seatId: config.seats[defaults.one],
        regionId: config.regions[defaults.one],
        nodeType: config.nodeTypes[defaults.one],
        nodeTag: config.nodeTags[defaults.zero],
        timeId: config.times[defaults.one],
        weatherId: config.weathers[defaults.one],
    },
};

function cloneJson(value)
{
    return JSON.parse(JSON.stringify(value));
}

function snapshotState()
{
    return {
        scenes: cloneJson(store.scenes),
        rules: cloneJson(store.rules),
    };
}

function pushUndo()
{
    undoStack.push(snapshotState());
    if (undoStack.length > limits.maxHistory)
    {
        undoStack.shift();
    }
    redoStack.length = defaults.zero;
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

/** Returns the active hydrated scene (or unmodified stock scene during A/B Compare) & selected layer. */
export function ActiveBackdropScene()
{
    const override = store.compareStock
        ? (stockOverrides?.scenes?.[store.sceneId] ?? null)
        : store.scenes[store.sceneId];
    const scene = HydrateBackdropScene(store.sceneId, override);
    const layers = scene?.layers ?? [];
    const chosen = layers.find((layer) => layer.id === store.selectedLayerId) ?? layers[defaults.zero] ?? null;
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
    store.soloLayerId = strings.empty;
    notify();
}

/** Toggles Solo isolation for a single layer in the stage preview. */
export function ToggleSoloBackdropLayer(layerId)
{
    store.soloLayerId = store.soloLayerId === layerId
        ? strings.empty
        : (layerId || strings.empty);
    notify();
}

/** Updates UI-only controls (selected layer, viewport preset, tool mode, safe zones, simulator). */
export function PatchBackdropUi(patch)
{
    Object.assign(store, patch);
    notify();
}

/** Records an undo snapshot and mutates the active scene's editable backdrop config, pushing live. */
export function MutateBackdropScene(mutator, sceneId = store.sceneId)
{
    pushUndo();
    const id = sceneId || strings.defaultSceneId;
    const draft = cloneJson(HydrateBackdropScene(id, store.scenes[id]));
    mutator(draft);
    store.scenes[id] = draft;
    PushBackdropLive();
    notify();
}

/** Records an undo snapshot and mutates the Seat / Node-Tag generation rules array, pushing live. */
export function MutateBackdropRules(mutator)
{
    pushUndo();
    const draft = cloneJson(store.rules);
    mutator(draft);
    store.rules = draft;
    PushBackdropLive();
    notify();
}

/** Returns whether undo snapshots are available. */
export function CanUndoBackdropStudio()
{
    return undoStack.length > defaults.zero;
}

/** Returns whether redo snapshots are available. */
export function CanRedoBackdropStudio()
{
    return redoStack.length > defaults.zero;
}

/** Undoes the last Backdrop Studio edit. */
export function UndoBackdropStudio()
{
    if (!undoStack.length)
    {
        return false;
    }
    redoStack.push(snapshotState());
    const prev = undoStack.pop();
    store.scenes = prev.scenes;
    store.rules = prev.rules;
    PushBackdropLive();
    notify();
    return true;
}

/** Redoes the previously undone Backdrop Studio edit. */
export function RedoBackdropStudio()
{
    if (!redoStack.length)
    {
        return false;
    }
    undoStack.push(snapshotState());
    const next = redoStack.pop();
    store.scenes = next.scenes;
    store.rules = next.rules;
    PushBackdropLive();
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
    store.soloLayerId = strings.empty;
    PushBackdropLive();
    notify();
    return true;
}

/** Returns the serialized combatBackdropOverrides.json table reflecting live edits. */
export function CurrentBackdropOverrideTable()
{
    return SerializeBackdropOverrides(store.scenes, store.rules);
}

/** Returns structured diff rows comparing stock JSON vs. current live edits. */
export function BackdropStudioDiff()
{
    return BuildBackdropDiff(initialStockTable, CurrentBackdropOverrideTable());
}

/** Runs pre-save contract validation on the live backdrop overrides table. */
export function BackdropStudioValidationIssues()
{
    return ValidateBackdropOverrides(CurrentBackdropOverrideTable());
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
    const frameWin = globalThis.document?.getElementById(playDebugConfig.frameId)?.contentWindow;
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

/** Splits Playtest side-by-side beside Backdrop Studio in the Well for instant live feedback. */
export function SplitBackdropStudioBesidePlaytest()
{
    MovePane(playPaneId, {
        type: DropTypes.wellSplit,
        side: splitSide,
    });
    PushBackdropLive();
}

/** Saves `games/ashenspire/content/combatBackdropOverrides.json` via PUT /__content/file. */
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
