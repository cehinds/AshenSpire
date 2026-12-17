// Live state, undo/redo history, class-level inheritance, dirty/diff/validation tracking, disk
// persistence, Split Beside Playtest, and instant live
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
    SpritePlayerSources,
    ValidateRigTable,
} from './spriteGameContent.js';
import { BuildSpriteRigDiff } from './spriteRigAnalysis.js';
import config from './spriteStudioConfig.json' with { type: 'json' };
import sourceConfig from './spriteSourcePreviewConfig.json' with { type: 'json' };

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
let previewSource = null;

const store = {
    overrides: {},
    classOverrides: {},
    actorId: strings.empty,
    groupId: strings.empty,
    frameIndex: defaults.frameIndex,
    playing: defaults.playing,
    previewProfileId: strings.empty,
    previewOriginStance: null,
    playbackRevision: defaults.frameIndex,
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

function defaultGroupsFor(actorId)
{
    return previewSource?.actorId === actorId
        ? previewSource.defaults.groups
        : DefaultActorGroups(actorId);
}

function explicitGroups(table, actorId, classId)
{
    return {
        ...table.classes?.[classId || actorId]?.groups,
        ...table.actors?.[actorId]?.groups,
    };
}

function editableRig(actorId, classId = strings.empty)
{
    const draft = cloneJson(ActorRigOf(actorId, classId));
    draft.groups = cloneJson(explicitGroups(CurrentSpriteRigTable(), actorId, classId));
    return draft;
}

function authoredBoundary()
{
    store.playing = defaults.playing;
    store.playbackRevision += defaults.combatScale;
}

function selectedClassId()
{
    return previewSource?.actorId === store.actorId
        ? previewSource.context.classId
        : store.actorId;
}

function validatedUiPatch(patch)
{
    const next = { ...patch };
    if (Object.hasOwn(next, sourceConfig.uiFields.profile))
    {
        const profiles = SpritePlayerSources()?.Profiles(selectedClassId()) || [];
        if (!profiles.some(profile => profile.id === next.previewProfileId))
        {
            next.previewProfileId = profiles[defaults.frameIndex]?.id ?? strings.empty;
        }
    }
    if (Object.hasOwn(next, sourceConfig.uiFields.origin))
    {
        const held = previewSource?.actorId === store.actorId
            ? previewSource.context.assembly.heldFrames
            : {};
        if (!Object.hasOwn(held, next.previewOriginStance))
        {
            next.previewOriginStance = null;
        }
    }
    return next;
}

/** Installs nonserialized source metadata without notifying the pane that owns its redraw. */
export function SetSpritePreviewSource(owner, source)
{
    previewSource = { ...source, owner };
}

/** Clears only the current source owner, so a retired pane cannot clear its replacement. */
export function ClearSpritePreviewSource(owner)
{
    if (previewSource?.owner === owner)
    {
        previewSource = null;
    }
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
    return resolved?.rig
        ? {
            ...resolved.rig,
            groups: { ...defaultGroupsFor(actorId), ...resolved.rig.groups },
        }
        : null;
}

/** Returns the unmodified stock rig entry for an actor (for A/B Stock Compare). */
export function StockActorRigOf(actorId, classId = strings.empty)
{
    const id = actorId || currentActorId() || DefaultActorId();
    const resolved = resolvedActorRig(StockRigOverrides(), id, classId || id);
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
        groups: defaultGroupsFor(id),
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
            lockIdlePixelScale: Boolean(
                classDefault.lockIdlePixelScale ?? defaults.lockIdlePixelScale,
            ),
            usePaintedEquipment: store.usePaintedEquipment,
            inheritedFromClass: true,
            groups: {
                ...defaultGroupsFor(id),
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
        groups: defaultGroupsFor(id),
    };
}

/** Reports explicit actor overrides and inherited class defaults. */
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

/** Selects a group with ownership metadata derived before virtual defaults are merged. */
export function SpriteGroupSelection(actorId, groupId, {
    classId = strings.empty,
    compareStock = false,
} = {})
{
    const rig = compareStock
        ? StockActorRigOf(actorId, classId)
        : ActorRigOf(actorId, classId);
    const table = compareStock ? StockRigOverrides() : CurrentSpriteRigTable();
    const origins = sourceConfig.groupOrigins;
    const actorGroups = table.actors?.[actorId]?.groups || {};
    const classGroups = table.classes?.[classId || actorId]?.groups || {};
    let groupOrigin = origins.virtual;
    if (Object.hasOwn(classGroups, groupId))
    {
        groupOrigin = origins.class;
    }
    if (Object.hasOwn(actorGroups, groupId))
    {
        groupOrigin = origins.actor;
    }
    const source = previewSource?.actorId === actorId ? previewSource : null;
    return {
        rig,
        groupId,
        group: rig.groups?.[groupId] || null,
        groupOrigin,
        sourceContext: source?.context || null,
        defaultAliases: groupOrigin === origins.virtual
            ? source?.defaults.aliases[groupId] || null
            : null,
    };
}

/** Returns the selected group with source metadata derived from raw ownership membership. */
export function ActiveSpriteGroup(classId = strings.empty)
{
    const options = { classId, compareStock: store.compareStock };
    let selection = SpriteGroupSelection(currentActorId(), store.groupId, options);
    const { rig } = selection;
    const keys = Object.keys(rig.groups ?? {});
    const chosen = rig.groups?.[store.groupId]
        ? store.groupId
        : (keys[defaults.frameIndex] || strings.empty);
    if (chosen !== store.groupId)
    {
        store.groupId = chosen;
        selection = SpriteGroupSelection(currentActorId(), chosen, options);
    }
    const group = chosen
        ? rig.groups[chosen]
        : null;
    const maxIdx = Math.max(
        defaults.frameIndex,
        (group?.frames?.length ?? defaults.combatScale) - defaults.combatScale,
    );
    if (store.frameIndex > maxIdx)
    {
        store.frameIndex = maxIdx;
    }
    return selection;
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
    store.previewProfileId = strings.empty;
    store.previewOriginStance = null;
    store.playbackRevision += defaults.combatScale;
    notify();
}

/** Updates UI-only Sprite Studio controls (gallery filters, layer toggles, view mode, playback). */
export function PatchSpriteUi(patch)
{
    ensureStock();
    Object.assign(store, validatedUiPatch(patch));
    if (sourceConfig.playbackBoundaryKeys.some(key => Object.hasOwn(patch, key)))
    {
        store.playbackRevision += defaults.combatScale;
    }
    notify();
}

/** Advances the owned playback clock without turning its internal frame tick into a new intent. */
export function PatchSpritePlaybackFrame(frameIndex)
{
    store.frameIndex = frameIndex;
    notify();
}

/** Records an undo snapshot and mutates the active actor's editable sprite rig, pushing live. */
export function MutateActorRig(mutator, actorId = currentActorId(), {
    materializeGroupId,
    classId = strings.empty,
} = {})
{
    const id = actorId || DefaultActorId();
    const draft = editableRig(id, classId);
    if (materializeGroupId && !Object.hasOwn(draft.groups, materializeGroupId))
    {
        const group = ActorRigOf(id, classId).groups?.[materializeGroupId];
        if (group)
        {
            draft.groups[materializeGroupId] = cloneJson(group);
        }
    }
    mutator(draft);
    pushUndoSnapshot();
    store.overrides[id] = draft;
    authoredBoundary();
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
    const draft = editableRig(actorId, classId);
    store.classOverrides[classId] = {
        combatScale: draft.combatScale ?? defaults.combatScale,
        anchorX: draft.anchorX ?? defaults.anchorX,
        anchorY: draft.anchorY ?? defaults.anchorY,
        lockIdlePixelScale: Boolean(draft.lockIdlePixelScale ?? defaults.lockIdlePixelScale),
        usePaintedEquipment: Boolean(draft.usePaintedEquipment ?? defaults.usePaintedEquipment),
        groups: cloneJson(draft.groups ?? {}),
    };
    authoredBoundary();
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
    authoredBoundary();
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
    authoredBoundary();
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
    authoredBoundary();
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
