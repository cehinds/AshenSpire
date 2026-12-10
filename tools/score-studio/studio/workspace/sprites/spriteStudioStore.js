// Live state, undo/redo history, class-level inheritance, dirty/diff/validation tracking, disk
// persistence (games/ashenspire/content/spriteRigOverrides.json), Split Beside Playtest, and instant live
// Playtest hot-patch bridge for Score Studio's Sprite & Animation Studio V2.
import playDebugConfig from '../../playDebug/playDebug.json' with { type: 'json' };
import { UpdateSandboxScenario } from '../../playDebug/playSandboxScenarioModel.js';
import { StartPlayFight } from '../../playView.js';
import { ShowGame } from '../topbar/showGame.js';
import { MovePane } from '../panels/panelsActions.js';
import { DropTypes } from '../panels/panelsShared.js';
import { LoadSourceText, SaveSourceText } from '../nav/sourceFiles.js';
import { DefaultActorGroups, SerializeSpriteRigTable } from './spriteCatalogModel.js';
import {
    DebugProtocol,
    DefaultActorId,
    StockRigLoaded,
    StockRigOverrides,
    RigSelection,
    ValidateRigTable,
} from './spriteGameContent.js';
import { BuildSpriteRigDiff } from './spriteRigAnalysis.js';
import config from './spriteStudioConfig.json' with { type: 'json' };

const {
    playPaneId,
    splitSide,
    codeFiles,
    storageKey,
    viewModes,
    defaults,
    galleryKinds,
    limits,
    strings,
} = config;

const listeners = new Set();
const undoStack = [];
const redoStack = [];

let initialStockTable = null;
let stockApplied = false;

const store = {
    overrides: {},
    classOverrides: {},
    actorId: strings.empty,
    groupId: strings.empty,
    frameIndex: defaults.frameIndex,
    playing: defaults.playing,
    speed: defaults.speed,
    rasterTier: defaults.rasterTier,
    zoom: defaults.zoom,
    usePaintedEquipment: defaults.usePaintedEquipment,
    compareStock: defaults.compareStock,
    viewMode: viewModes.stage,
    galleryMode: galleryKinds.all,
    galleryClass: strings.empty,
    galleryQuery: strings.empty,
    layers: cloneJson(defaults.defaultLayerState),
};

function cloneJson(value)
{
    return JSON.parse(JSON.stringify(value));
}

// The game's stock rigs load at boot, so the store takes them on first use, not at import.
function ensureStock()
{
    if (stockApplied || !StockRigLoaded())
    {
        return;
    }

    const stock = StockRigOverrides();
    stockApplied = true;
    store.overrides = cloneJson(stock.actors ?? {});
    store.classOverrides = cloneJson(stock.classes ?? {});
    store.actorId = store.actorId || DefaultActorId();
    initialStockTable = SerializeSpriteRigTable(
        stock.actors ?? {},
        stock.classes ?? {},
    );
}

function currentActorId()
{
    ensureStock();

    return store.actorId;
}

function snapshotState()
{
    ensureStock();

    return {
        overrides: cloneJson(store.overrides),
        classOverrides: cloneJson(store.classOverrides),
    };
}

function pushUndoSnapshot()
{
    undoStack.push(snapshotState());
    if (undoStack.length > limits.maxHistory)
    {
        undoStack.shift();
    }
    redoStack.length = defaults.frameIndex;
}

function notify()
{
    listeners.forEach((fn) => fn(store));
}

/** Subscribes a view callback to Sprite Studio state updates. */
export function SubscribeSpriteStudio(fn)
{
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Returns the live Sprite Studio UI state object. */
export function SpriteStudioState()
{
    ensureStock();

    return store;
}

function resolvedActorRig(table, actorId, classId)
{
    const resolved = RigSelection({ source: table, actorId, classId });
    return resolved?.rig ? {
        ...resolved.rig,
        groups: { ...DefaultActorGroups(actorId), ...resolved.rig.groups },
    } : null;
}

/** Returns the unmodified stock rig entry for an actor (for A/B Stock Compare). */
export function StockActorRigOf(actorId)
{
    const id = actorId || currentActorId() || DefaultActorId();
    const resolved = resolvedActorRig(StockRigOverrides(), id, id);
    if (resolved)
    {
        return resolved;
    }
    const stock = StockRigOverrides().actors?.[id];
    if (stock)
    {
        return cloneJson(stock);
    }
    return {
        combatScale: defaults.combatScale,
        anchorX: defaults.anchorX,
        anchorY: defaults.anchorY,
        lockIdlePixelScale: defaults.lockIdlePixelScale,
        usePaintedEquipment: defaults.usePaintedEquipment,
        groups: DefaultActorGroups(id),
    };
}

/** Ensures an editable rig entry exists for `actorId`, inheriting class defaults if defined. */
export function ActorRigOf(actorId, classId = strings.empty)
{
    const id = actorId || currentActorId() || DefaultActorId();
    const resolved = resolvedActorRig(CurrentSpriteRigTable(), id, classId || id);
    if (resolved)
    {
        return resolved;
    }
    const existing = store.overrides[id];
    const classDefault = classId ? store.classOverrides[classId] : store.classOverrides[id];
    if (existing)
    {
        return existing;
    }
    if (classDefault)
    {
        return {
            combatScale: classDefault.combatScale ?? defaults.combatScale,
            anchorX: classDefault.anchorX ?? defaults.anchorX,
            anchorY: classDefault.anchorY ?? defaults.anchorY,
            lockIdlePixelScale: Boolean(classDefault.lockIdlePixelScale ?? defaults.lockIdlePixelScale),
            usePaintedEquipment: store.usePaintedEquipment,
            inheritedFromClass: true,
            groups: {
                ...DefaultActorGroups(id),
                ...cloneJson(classDefault.groups ?? {}),
            },
        };
    }
    return {
        combatScale: defaults.combatScale,
        anchorX: defaults.anchorX,
        anchorY: defaults.anchorY,
        lockIdlePixelScale: defaults.lockIdlePixelScale,
        usePaintedEquipment: store.usePaintedEquipment,
        inheritedFromClass: false,
        groups: DefaultActorGroups(id),
    };
}

/** Returns whether `actorId` currently inherits a class-level default vs. having an explicit override. */
export function ActorInheritanceInfo(actorId, classId = strings.empty)
{
    ensureStock();

    const hasActor = Boolean(store.overrides[actorId]);
    const effectiveClass = classId || actorId;
    const hasClass = Boolean(effectiveClass && store.classOverrides[effectiveClass]);
    return {
        hasActorOverride: hasActor,
        hasClassDefault: hasClass,
        classId: effectiveClass,
    };
}

/** Returns the active animation group object and key for the currently selected actor. */
export function ActiveSpriteGroup(classId = strings.empty)
{
    const rig = store.compareStock
        ? StockActorRigOf(currentActorId())
        : ActorRigOf(currentActorId(), classId);
    const keys = Object.keys(rig.groups ?? {});
    const chosen = rig.groups?.[store.groupId]
        ? store.groupId
        : (keys[defaults.frameIndex] || strings.empty);
    if (chosen !== store.groupId)
    {
        store.groupId = chosen;
    }
    const group = chosen
        ? rig.groups[chosen]
        : null;
    const maxIdx = Math.max(defaults.frameIndex, (group?.frames?.length ?? defaults.combatScale) - defaults.combatScale);
    if (store.frameIndex > maxIdx)
    {
        store.frameIndex = maxIdx;
    }
    return {
        rig,
        groupId: chosen,
        group,
    };
}

/** Selects an actor (and optionally a specific group) inside Sprite Studio. */
export function SelectSpriteActor(actorId, groupId = strings.empty)
{
    if (!actorId)
    {
        return;
    }
    ensureStock();
    store.actorId = actorId;
    store.groupId = groupId || strings.empty;
    store.frameIndex = defaults.frameIndex;
    store.playing = defaults.playing;
    notify();
}

/** Updates UI-only Sprite Studio controls (gallery filters, layer toggles, view mode, playback). */
export function PatchSpriteUi(patch)
{
    ensureStock();
    Object.assign(store, patch);
    notify();
}

/** Records an undo snapshot and mutates the active actor's editable sprite rig, pushing live. */
export function MutateActorRig(mutator, actorId = currentActorId())
{
    pushUndoSnapshot();
    const id = actorId || DefaultActorId();
    const draft = cloneJson(ActorRigOf(id));
    mutator(draft);
    store.overrides[id] = draft;
    PushSpriteRigLive();
    notify();
}

/** Saves the active actor's calibration as the shared class-level default for `classId`. */
export function ApplyCalibrationToClassDefault(classId, actorId = currentActorId())
{
    if (!classId)
    {
        return false;
    }
    pushUndoSnapshot();
    const draft = cloneJson(ActorRigOf(actorId, classId));
    store.classOverrides[classId] = {
        combatScale: draft.combatScale ?? defaults.combatScale,
        anchorX: draft.anchorX ?? defaults.anchorX,
        anchorY: draft.anchorY ?? defaults.anchorY,
        lockIdlePixelScale: Boolean(draft.lockIdlePixelScale ?? defaults.lockIdlePixelScale),
        usePaintedEquipment: Boolean(draft.usePaintedEquipment ?? defaults.usePaintedEquipment),
        groups: cloneJson(draft.groups ?? {}),
    };
    PushSpriteRigLive();
    notify();
    return true;
}

/** Returns whether undo / redo snapshots are available. */
export function CanUndoSpriteStudio()
{
    return undoStack.length > defaults.frameIndex;
}

/** Returns whether redo snapshots are available. */
export function CanRedoSpriteStudio()
{
    return redoStack.length > defaults.frameIndex;
}

/** Undoes the last Sprite Studio rig edit. */
export function UndoSpriteStudio()
{
    if (!undoStack.length)
    {
        return false;
    }
    redoStack.push(snapshotState());
    const prev = undoStack.pop();
    store.overrides = prev.overrides;
    store.classOverrides = prev.classOverrides;
    PushSpriteRigLive();
    notify();
    return true;
}

/** Redoes the previously undone Sprite Studio rig edit. */
export function RedoSpriteStudio()
{
    if (!redoStack.length)
    {
        return false;
    }
    undoStack.push(snapshotState());
    const next = redoStack.pop();
    store.overrides = next.overrides;
    store.classOverrides = next.classOverrides;
    PushSpriteRigLive();
    notify();
    return true;
}

/** Resets an actor's sprite rig overrides back to stock defaults. */
export function ResetActorRig(actorId = currentActorId())
{
    if (!store.overrides[actorId])
    {
        return false;
    }
    pushUndoSnapshot();
    delete store.overrides[actorId];
    store.frameIndex = defaults.frameIndex;
    PushSpriteRigLive();
    notify();
    return true;
}

/** Returns the full serialized spriteRigOverrides.json object reflecting live edits. */
export function CurrentSpriteRigTable()
{
    ensureStock();

    return SerializeSpriteRigTable(store.overrides, store.classOverrides);
}

/** Returns structured diff rows comparing stock JSON vs. current live edits. */
export function SpriteStudioDiff()
{
    ensureStock();

    return BuildSpriteRigDiff(
        initialStockTable ?? SerializeSpriteRigTable({}, {}),
        CurrentSpriteRigTable(),
    );
}

/** Returns whether there are unsaved changes relative to stock spriteRigOverrides.json. */
export function IsSpriteStudioDirty()
{
    return SpriteStudioDiff().length > defaults.frameIndex;
}

/** Runs pre-save contract validation on the live rig table. */
export function SpriteStudioValidationIssues()
{
    return ValidateRigTable(CurrentSpriteRigTable());
}

/** Writes the live rig table to sessionStorage so Playtest reads it on boot/reload. */
export function SyncSpriteRigSession()
{
    try
    {
        const table = CurrentSpriteRigTable();
        globalThis.sessionStorage?.setItem(storageKey, JSON.stringify(table));
    }
    catch
    {
        // Ignore storage errors in headless/restricted contexts.
    }
}

/** Sends a live `spriteRig` hot-patch to the running Playtest iframe via studioDebugProtocol. */
export function PushSpriteRigLive()
{
    SyncSpriteRigSession();
    const table = CurrentSpriteRigTable();
    const protocol = DebugProtocol();
    const frameWin = globalThis.document?.getElementById(playDebugConfig.frameId)?.contentWindow;
    if (!frameWin || !protocol.patch)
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
                        kind: protocol.patch.kinds.spriteRig,
                        value: table,
                        usePaintedEquipment: store.usePaintedEquipment,
                    },
                ],
            },
        },
        globalThis.location.origin,
    );
    return true;
}

/** Splits Playtest side-by-side beside Sprite Studio in the Well for zero-switch live editing. */
export function SplitSpriteStudioBesidePlaytest()
{
    MovePane(playPaneId, {
        type: DropTypes.wellSplit,
        side: splitSide,
    });
    PushSpriteRigLive();
}

/** Saves `games/ashenspire/content/spriteRigOverrides.json` via PUT /__content/file. */
export async function SaveSpriteRigToDisk()
{
    SyncSpriteRigSession();
    const table = CurrentSpriteRigTable();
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

/** Pushes live sprite rigs and launches Playtest combat with the edited actor. */
export function TestSpriteRigInCombat(isEnemy)
{
    SyncSpriteRigSession();
    const patch = isEnemy
        ? {
            enemyId: currentActorId(),
            customActive: true,
        }
        : {
            classId: currentActorId(),
            customActive: true,
        };
    UpdateSandboxScenario(patch);
    ShowGame();
    const pushed = PushSpriteRigLive();
    StartPlayFight();
    return pushed;
}
