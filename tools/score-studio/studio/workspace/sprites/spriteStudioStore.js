// Live state, undo history, disk persistence (content/source/spriteRigOverrides.json), and
// live Playtest hot-patch bridge for Score Studio's Sprite & Animation Studio.
import stockOverrides from '../../../../../content/source/spriteRigOverrides.json' with { type: 'json' };
import protocol from '../../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import playDebugConfig from '../../playDebug/playDebug.json' with { type: 'json' };
import { UpdateSandboxScenario } from '../../playDebug/playSandboxScenarioModel.js';
import { StartPlayFight } from '../../playView.js';
import { ShowGame } from '../topbar/showGame.js';
import { LoadSourceText, SaveSourceText } from '../nav/sourceFiles.js';
import { DefaultActorGroups, SerializeSpriteRigTable } from './spriteCatalogModel.js';
import config from './spriteStudioConfig.json' with { type: 'json' };

const {
    codeFiles,
    storageKey,
    galleryKinds,
    layerKeys,
    limits,
    strings,
} = config;

const listeners = new Set();
const history = [];

const store = {
    overrides: cloneJson(stockOverrides?.actors ?? {}),
    actorId: strings.defaultActorId,
    groupId: strings.empty,
    frameIndex: 0,
    playing: false,
    speed: 1,
    usePaintedEquipment: false,
    galleryMode: galleryKinds.all,
    galleryClass: strings.empty,
    galleryQuery: strings.empty,
    layers: Object.fromEntries(layerKeys.map((key) => [key, true])),
};

function cloneJson(value)
{
    return JSON.parse(JSON.stringify(value));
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
    return store;
}

/** Ensures an editable rig entry exists for `actorId`, seeded from stock animation groups. */
export function ActorRigOf(actorId)
{
    const id = actorId || store.actorId || strings.defaultActorId;
    const existing = store.overrides[id];
    if (existing)
    {
        return existing;
    }
    return {
        combatScale: 1,
        anchorX: 0,
        anchorY: 0,
        usePaintedEquipment: store.usePaintedEquipment,
        groups: DefaultActorGroups(id),
    };
}

/** Returns the active animation group object and key for the currently selected actor. */
export function ActiveSpriteGroup()
{
    const rig = ActorRigOf(store.actorId);
    const keys = Object.keys(rig.groups ?? {});
    const chosen = rig.groups?.[store.groupId]
        ? store.groupId
        : (keys[0] || strings.empty);
    if (chosen !== store.groupId)
    {
        store.groupId = chosen;
    }
    const group = chosen
        ? rig.groups[chosen]
        : null;
    const maxIdx = Math.max(0, (group?.frames?.length ?? 1) - 1);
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
    store.actorId = actorId;
    store.groupId = groupId || strings.empty;
    store.frameIndex = 0;
    store.playing = false;
    notify();
}

/** Updates UI-only Sprite Studio controls (gallery filters, layer toggles, playback speed). */
export function PatchSpriteUi(patch)
{
    Object.assign(store, patch);
    notify();
}

/** Records an undo snapshot and mutates the active actor's editable sprite rig. */
export function MutateActorRig(mutator, actorId = store.actorId)
{
    history.push(cloneJson(store.overrides));
    if (history.length > limits.maxHistory)
    {
        history.shift();
    }
    const id = actorId || strings.defaultActorId;
    const draft = cloneJson(ActorRigOf(id));
    mutator(draft);
    store.overrides[id] = draft;
    SyncSpriteRigSession();
    notify();
}

/** Undoes the last Sprite Studio rig edit. */
export function UndoSpriteStudio()
{
    if (!history.length)
    {
        return false;
    }
    store.overrides = history.pop();
    SyncSpriteRigSession();
    notify();
    return true;
}

/** Resets an actor's sprite rig overrides back to stock defaults. */
export function ResetActorRig(actorId = store.actorId)
{
    if (!store.overrides[actorId])
    {
        return false;
    }
    history.push(cloneJson(store.overrides));
    delete store.overrides[actorId];
    store.frameIndex = 0;
    SyncSpriteRigSession();
    notify();
    return true;
}

/** Returns the full serialized spriteRigOverrides.json object reflecting live edits. */
export function CurrentSpriteRigTable()
{
    return SerializeSpriteRigTable(store.overrides);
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

/** Saves `content/source/spriteRigOverrides.json` via PUT /__content/file. */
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
            enemyId: store.actorId,
            customActive: true,
        }
        : {
            classId: store.actorId,
            customActive: true,
        };
    UpdateSandboxScenario(patch);
    ShowGame();
    const pushed = PushSpriteRigLive();
    StartPlayFight();
    return pushed;
}
