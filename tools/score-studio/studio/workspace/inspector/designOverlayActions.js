// Undoable CRUD, live transform, and repo-save actions for Global Overlay Rules
// (cards & items) shared by the unified Design Studio and legacy Art tab.
import layerTable from '../../artLayerEdits.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import { GalleryKind } from '../../../workingContext.js';
import { state } from '../../studioState.js';
import { Clone } from '../../studioCore.js';
import { PushHistory, RefreshDirtyStatus } from '../../history.js';
import { SaveDraft, WriteDraftNow } from '../../draft.js';
import { RenderCardsGrid } from '../../cardGallery.js';
import { RefreshGalleryArtSoon } from '../../galleryView.js';
import { RenderInspector } from '../../inspector.js';
import { RenderItemsGrid } from '../../itemsGallery.js';
import { RenderItemInspector } from '../../itemInspector.js';
import { Notify } from '../../kit/text.js';
import {
    AreOverlaysDirty,
    BuildNewOverlayRule,
} from './designOverlayModel.js';

const { defaults } = designCfg;
const LIVE_STATE = { pushed: false };

function layersArray(isItems)
{
    const container = isItems ? state.itemArtLayers : state.artLayers;
    container.layers ||= [];
    return container.layers;
}

function refreshSurfaces(isItems, immediateGrid = false)
{
    SaveDraft();
    RefreshDirtyStatus();
    if (immediateGrid)
    {
        if (isItems)
        {
            RenderItemsGrid();
            RenderItemInspector();
        }
        else
        {
            RenderCardsGrid();
            RenderInspector();
        }
        return;
    }
    RefreshGalleryArtSoon();
    if (isItems)
    {
        RenderItemInspector();
    }
    else
    {
        RenderInspector();
    }
}

/** Patches one global overlay rule; supports coalesced live drags via options.live. */
export function PatchOverlayRule(index, patch, isItems, { live = false } = {})
{
    const list = layersArray(isItems);
    const rule = list[index];
    if (!rule)
    {
        return false;
    }
    if (live)
    {
        if (!LIVE_STATE.pushed)
        {
            PushHistory();
            LIVE_STATE.pushed = true;
        }
    }
    else
    {
        LIVE_STATE.pushed = false;
        PushHistory();
    }
    Object.assign(rule, patch);
    refreshSurfaces(isItems, !live);
    return true;
}

/** Finishes a live overlay drag or slider burst and refreshes the gallery grid. */
export function CommitOverlayRuleEdit(isItems)
{
    LIVE_STATE.pushed = false;
    refreshSurfaces(isItems, true);
}

/** Converts a canvas transform patch ({ x, y, scale }) into overlay rule % coordinates. */
export function ApplyOverlayCanvasTransform(index, patch, isItems, { live = false } = {})
{
    const nextPatch = {};
    if (patch.x !== undefined)
    {
        nextPatch.x = Math.max(
            defaults.minX,
            Math.min(defaults.maxX, Math.round(defaults.overlayX + patch.x)),
        );
    }
    if (patch.y !== undefined)
    {
        nextPatch.y = Math.max(
            defaults.minY,
            Math.min(defaults.maxY, Math.round(defaults.overlayY + patch.y)),
        );
    }
    if (patch.scale !== undefined)
    {
        nextPatch.scale = Math.max(
            defaults.minScale,
            Math.min(defaults.maxScale, Math.round(patch.scale * defaults.maxOpacity)),
        );
    }
    if (patch.opacity !== undefined)
    {
        nextPatch.opacity = Math.max(
            defaults.minOpacity,
            Math.min(defaults.maxOpacity, Math.round(patch.opacity * defaults.maxOpacity)),
        );
    }
    return PatchOverlayRule(index, nextPatch, isItems, { live });
}

/** Appends a new global overlay rule with optional preset fields; returns its new index. */
export function AddOverlayRule(isItems, presetPatch = {})
{
    PushHistory();
    const list = layersArray(isItems);
    const created = BuildNewOverlayRule(list.length, isItems, presetPatch);
    list.push(created);
    refreshSurfaces(isItems, true);
    return {
        index: list.length - defaults.one,
        rule: created,
    };
}

/** Duplicates an existing global overlay rule right after itself; returns its new index. */
export function DuplicateOverlayRule(index, isItems)
{
    const list = layersArray(isItems);
    const source = list[index];
    if (!source)
    {
        return null;
    }
    PushHistory();
    const copy = {
        ...Clone(source),
        id: [
            source.id || defaults.cardIdPrefix,
            Date.now().toString(defaults.idRadix),
        ].join(designCfg.punctuation.dash),
        name: `${source.name || source.id}${designCfg.punctuation.copySuffix}`,
    };
    list.splice(index + defaults.one, defaults.zero, copy);
    refreshSurfaces(isItems, true);
    return {
        index: index + defaults.one,
        rule: copy,
    };
}

/** Moves an overlay rule up (-1) or down (+1) in the list; returns its new index or null. */
export function MoveOverlayRule(index, step, isItems)
{
    const list = layersArray(isItems);
    const target = index + step;
    if (target < defaults.zero || target >= list.length)
    {
        return null;
    }
    PushHistory();
    [list[target], list[index]] = [list[index], list[target]];
    refreshSurfaces(isItems, true);
    return target;
}

/** Removes a global overlay rule by index; returns the removed rule. */
export function RemoveOverlayRule(index, isItems)
{
    const list = layersArray(isItems);
    if (index < defaults.zero || index >= list.length)
    {
        return null;
    }
    PushHistory();
    const [removed] = list.splice(index, defaults.one);
    refreshSurfaces(isItems, true);
    return removed;
}

async function saveOneOverlayTarget(kind)
{
    const target = layerTable.targets[kind];
    const fields = layerTable.stateFields[kind];
    const response = await fetch(target.saveEndpoint, {
        method: layerTable.postMethod,
        headers: {
            [layerTable.contentTypeHeader]: layerTable.jsonType,
        },
        body: JSON.stringify({ [target.bodyField]: state[fields.layers] }),
    });
    const data = await response.json();
    if (!data.ok)
    {
        throw new Error(data.error);
    }
    state[fields.repo] = Clone(state[fields.layers]);
    Notify(target.savedToastKey, {
        count: data.layerCount,
        path: data.path,
    });
    return true;
}

/** Saves any dirty card or item global overlay layers to the repo. */
export async function SaveDirtyOverlayRules()
{
    const dirty = AreOverlaysDirty();
    let savedAny = false;
    if (dirty.cards)
    {
        await saveOneOverlayTarget(GalleryKind.Cards);
        savedAny = true;
    }
    if (dirty.items)
    {
        await saveOneOverlayTarget(GalleryKind.Items);
        savedAny = true;
    }
    if (savedAny)
    {
        WriteDraftNow();
        RefreshDirtyStatus();
    }
    return savedAny;
}
