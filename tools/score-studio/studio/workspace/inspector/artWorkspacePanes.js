// Native dockable / floating Score Studio panes for the Card Art Studio (`ART:canvas`,
// `ART:layers`, `ART:controls`, `ART:assets`), synced via shared session state so users
// can drag tabs anywhere, split panes, tear them out into floating windows, or save layouts.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { StudioText } from '../../../studioText.js';
import { SelectedCardDef } from '../../cardEdit.js';
import { CardArtGroups, CardComponentRows } from '../../cardComponentRows.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { state as studioState } from '../../studioState.js';
import { El } from '../kit/el.js';
import { FloatPane } from '../panels/panelsActions.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { OpenPaneAtHome } from '../panels/panelsOpenPane.js';
import { BuildVisualAssetPicker } from './artAssetPicker.js';
import { CreateArtCanvas } from './artCanvas.js';
import {
    BindModalLayerReorder,
    BuildLayerItem,
} from './artModalLayers.js';
import {
    BuildAppearanceSection,
    BuildTintSection,
    BuildTransformsSection,
} from './artModalPanels.js';
import { UploadArtFile } from './artSourceBar.js';
import { ToastWithUndo } from './inspectorUi.js';
import { StudioEdits } from './studioEdits.js';
import { ArtRows } from './studioViewModel.js';

const { studioSections } = inspector;
const { art } = studioSections;
const { modal: artModal } = art;
const {
    canvas: cfg,
    classes,
    defaults,
    limits,
    textKeys: Keys,
} = artStudio;
const PANES = cfg.workspacePanes;
const ALL_PANE_IDS = [PANES.canvas, PANES.layers, PANES.controls, PANES.assets];
const ALL_CATEGORY = artStudio.assetCategories[cfg.zero];

const session = {
    cardId: null,
    selectedLayerId: null,
    selectedIds: [],
    soloLayerId: null,
    splitScale: false,
    artVersion: cfg.zero,
    collapsedParents: new Set(),
    picker: {
        category: ALL_CATEGORY,
        query: '',
        limit: artStudio.pickerPageSize,
    },
};

const mountedPanes = new Map();
let activeCanvasRef = null;
let installed = false;
let liveControlsEditing = false;

function currentCard()
{
    return SelectedCardDef()
        || (session.cardId
            ? studioState.cards.find((entry) => entry.id === session.cardId)
            : null)
        || studioState.cards[cfg.zero]
        || null;
}

/** Returns art layers + card components/sub-components for the given card definition. */
export function AllArtAndComponentRows(def)
{
    if (!def)
    {
        return [];
    }
    return [...ArtRows(def), ...CardComponentRows(def)];
}

/** Extracts the componentId from a prefixed component layerId, or null for an art layer. */
export function ComponentIdOf(layerId)
{
    return layerId?.startsWith(cfg.componentIdPrefix)
        ? layerId.slice(cfg.componentIdPrefix.length)
        : null;
}

/** Returns the group containing layerId on card def, if any. */
export function GroupContaining(def, layerId)
{
    return CardArtGroups(def).find((group) => group.members?.includes(layerId)) || null;
}

/** Applies an art or component transform patch (coalesced when live:true). */
export function ApplyRowTransform(cardId, layerId, patch, options)
{
    const compId = ComponentIdOf(layerId);
    if (compId)
    {
        StudioEdits.componentTransform(cardId, compId, patch, options);
        return;
    }
    StudioEdits.artTransform(cardId, layerId, patch, options);
}

/** Commits a live art or component transform burst. */
export function CommitRowTransform(layerId)
{
    if (ComponentIdOf(layerId))
    {
        StudioEdits.componentCommitTransform();
        return;
    }
    StudioEdits.artCommitTransform();
}

/** Applies a custom art path/URL (or catalog asset) to an art layer or image component. */
export function ApplyCustomOrCatalogSource(cardId, row, assetId, label, thumbUrl = null)
{
    if (row.isComponent)
    {
        const resolved = assetId ? (thumbUrl || assetId) : null;
        StudioEdits.componentSource(cardId, row.componentId, resolved);
    }
    else
    {
        StudioEdits.artAsset(cardId, row.layerId, assetId);
    }
    ToastWithUndo(StudioText(Keys.pickerApplied, {
        layer: row.label,
        asset: label || StudioText(Keys.useDefault),
    }));
}

function clampOffset(value)
{
    return Math.max(limits.offset.min, Math.min(limits.offset.max, Math.round(value)));
}

/** Aligns a single layer, Type & tags band/sub-components, or a multi-selection / group. */
export function AlignArtSelection(cardId, rows, targetIds, modeId, measureBox)
{
    const spec = cfg.alignModes[modeId];
    if (!spec || !targetIds.length)
    {
        return;
    }
    const targetRows = targetIds
        .map((id) => rows.find((entry) => entry.layerId === id))
        .filter((row) => row && !row.isLocked);
    if (!targetRows.length)
    {
        return;
    }
    if (targetRows.length === cfg.stepPositive)
    {
        const row = targetRows[cfg.zero];
        if (row.componentId === cfg.tagsComponentId)
        {
            const bandPatch = spec.axis === cfg.alignModes.left.axis
                ? { justifyContent: spec.flex }
                : { alignItems: spec.flex };
            const subPatches = rows
                .filter((entry) => entry.parentId === row.layerId)
                .map((child) => ({
                    componentId: child.componentId,
                    patch: spec.axis === cfg.alignModes.left.axis
                        ? { x: defaults.x }
                        : { y: defaults.y },
                }));
            StudioEdits.componentBatchTransform(cardId, [
                { componentId: row.componentId, patch: bandPatch },
                ...subPatches,
            ]);
            return;
        }
        if (row.isSubComponent)
        {
            const parentComp = ComponentIdOf(row.parentId);
            const patches = [
                {
                    componentId: row.componentId,
                    patch: spec.axis === cfg.alignModes.left.axis
                        ? { x: defaults.x }
                        : { y: defaults.y },
                },
            ];
            if (parentComp === cfg.tagsComponentId)
            {
                patches.push({
                    componentId: parentComp,
                    patch: spec.axis === cfg.alignModes.left.axis
                        ? { justifyContent: spec.flex }
                        : { alignItems: spec.flex },
                });
            }
            StudioEdits.componentBatchTransform(cardId, patches);
            return;
        }
        const box = measureBox?.(row) || row.box;
        if (!box)
        {
            return;
        }
        const halfW = (box.widthPct * Math.abs(row.transform.scaleX ?? row.transform.scale))
            / cfg.halfDivisor;
        const halfH = (box.heightPct * Math.abs(row.transform.scaleY ?? row.transform.scale))
            / cfg.halfDivisor;
        if (spec.axis === cfg.alignModes.left.axis)
        {
            const baseLeft = box.baseLeftPct ?? cfg.centerPct;
            const desiredCenter = spec.edge === cfg.alignModes.left.edge
                ? halfW
                : spec.edge === cfg.alignModes.right.edge
                    ? defaults.percentScale - halfW
                    : cfg.centerPct;
            ApplyRowTransform(cardId, row.layerId, { x: clampOffset(desiredCenter - baseLeft) });
            return;
        }
        const baseTop = box.baseTopPct ?? cfg.centerPct;
        const desiredCenter = spec.edge === cfg.alignModes.top.edge
            ? halfH
            : spec.edge === cfg.alignModes.bottom.edge
                ? defaults.percentScale - halfH
                : cfg.centerPct;
        ApplyRowTransform(cardId, row.layerId, { y: clampOffset(desiredCenter - baseTop) });
        return;
    }

    const measured = targetRows
        .map((row) => ({ row, box: measureBox?.(row) || row.box }))
        .filter((entry) => entry.box);
    if (measured.length < cfg.halfDivisor)
    {
        return;
    }
    const isX = spec.axis === cfg.alignModes.left.axis;
    const extents = measured.map(({ row, box }) =>
    {
        const half = isX
            ? (box.widthPct * Math.abs(row.transform.scaleX ?? row.transform.scale))
                / cfg.halfDivisor
            : (box.heightPct * Math.abs(row.transform.scaleY ?? row.transform.scale))
                / cfg.halfDivisor;
        const center = isX ? box.leftPct : box.topPct;
        return { row, box, center, min: center - half, max: center + half, half };
    });
    const anchorVal = spec.edge === cfg.alignModes.left.edge
        ? Math.min(...extents.map((item) => item.min))
        : spec.edge === cfg.alignModes.right.edge
            ? Math.max(...extents.map((item) => item.max))
            : extents.reduce((sum, item) => sum + item.center, cfg.zero) / extents.length;

    const compPatches = [];
    for (const item of extents)
    {
        const targetCenter = spec.edge === cfg.alignModes.left.edge
            ? anchorVal + item.half
            : spec.edge === cfg.alignModes.right.edge
                ? anchorVal - item.half
                : anchorVal;
        const delta = targetCenter - item.center;
        const currentVal = isX ? (item.row.transform.x ?? defaults.x) : (item.row.transform.y ?? defaults.y);
        const nextVal = clampOffset(currentVal + delta);
        const patch = isX ? { x: nextVal } : { y: nextVal };
        if (item.row.isComponent)
        {
            compPatches.push({ componentId: item.row.componentId, patch });
        }
        else
        {
            ApplyRowTransform(cardId, item.row.layerId, patch);
        }
    }
    if (compPatches.length)
    {
        StudioEdits.componentBatchTransform(cardId, compPatches);
    }
}

function selectInSession(layerId, { shiftKey = false } = {})
{
    const card = currentCard();
    const group = card && GroupContaining(card, layerId);
    if (shiftKey)
    {
        const nextSet = new Set(session.selectedIds);
        if (session.selectedLayerId)
        {
            nextSet.add(session.selectedLayerId);
        }
        if (nextSet.has(layerId))
        {
            nextSet.delete(layerId);
        }
        else
        {
            nextSet.add(layerId);
        }
        session.selectedIds = [...nextSet];
        session.selectedLayerId = layerId;
    }
    else
    {
        session.selectedLayerId = layerId;
        session.selectedIds = group ? [...group.members] : [layerId];
    }
    session.splitScale = false;
    redrawAllMountedPanes();
}

function renderCanvasPane(body, card, rows)
{
    if (!body._artCanvas)
    {
        body.replaceChildren();
        body.classList.add(classes.paneHost);
        const canvas = CreateArtCanvas({
            onSelectLayer: (layerId, opts) => selectInSession(layerId, opts),
            onReloadArt: () =>
            {
                session.artVersion = Date.now();
                redrawAllMountedPanes();
            },
            onLiveTransform: (layerId, patch) =>
            {
                const liveCard = currentCard();
                if (!liveCard)
                {
                    return;
                }
                ApplyRowTransform(liveCard.id, layerId, patch, { live: true });
                redrawAllMountedPanes();
            },
            onCommitTransform: () =>
            {
                CommitRowTransform(session.selectedLayerId);
                redrawAllMountedPanes();
            },
            onDropAsset: (assetId, offset) =>
            {
                const liveCard = currentCard();
                if (!liveCard)
                {
                    return;
                }
                const created = StudioEdits.artAddLayer(liveCard.id, assetId, offset);
                if (created)
                {
                    session.selectedLayerId = created;
                    session.selectedIds = [created];
                    redrawAllMountedPanes();
                }
            },
            onDropFile: async (file, offset) =>
            {
                const liveCard = currentCard();
                if (!liveCard)
                {
                    return;
                }
                const saved = await UploadArtFile(file);
                if (saved)
                {
                    const created = StudioEdits.artAddLayer(liveCard.id, saved, offset);
                    if (created)
                    {
                        session.selectedLayerId = created;
                        session.selectedIds = [created];
                        redrawAllMountedPanes();
                    }
                }
            },
        });
        body._artCanvas = canvas;
        body.append(canvas.node);
        requestAnimationFrame(() => canvas.fit());
    }
    activeCanvasRef = body._artCanvas;
    body._artCanvas.update(
        card,
        rows,
        session.selectedLayerId,
        session.artVersion,
        session.selectedIds,
    );
}

function renderLayersPane(body, card, rows)
{
    body.classList.add(classes.paneHost);
    const list = El(DomTag.Div, artModal.layersListClass);
    const artRows = rows.filter((row) => !row.isComponent);
    const compRows = rows.filter((row) => row.isComponent);
    const visibleComps = compRows.filter((row) =>
        !row.parentId || !session.collapsedParents.has(row.parentId));
    const actions = {
        select: (layerId, opts) => selectInSession(layerId, opts),
        hover: (layerId) => activeCanvasRef?.setHoveredLayer(layerId),
        groupOf: (layerId) => GroupContaining(card, layerId),
        toggleParent: (parentId) =>
        {
            if (session.collapsedParents.has(parentId))
            {
                session.collapsedParents.delete(parentId);
            }
            else
            {
                session.collapsedParents.add(parentId);
            }
            redrawAllMountedPanes();
        },
        toggleSolo: (layerId) =>
        {
            session.soloLayerId = session.soloLayerId === layerId ? null : layerId;
            activeCanvasRef?.setSoloLayer(session.soloLayerId);
            redrawAllMountedPanes();
        },
        toggleLock: (rowItem) =>
        {
            if (rowItem.isComponent)
            {
                StudioEdits.componentSetLocked(card.id, rowItem.componentId, !rowItem.isLocked);
            }
            else
            {
                StudioEdits.artSetLocked(card.id, rowItem.layerId, !rowItem.isLocked);
            }
            redrawAllMountedPanes();
        },
        step: (rowItem, step) =>
        {
            if (StudioEdits.artStep(card.id, rowItem.layerId, step))
            {
                redrawAllMountedPanes();
            }
        },
        toggleShown: (rowItem) =>
        {
            if (rowItem.isComponent)
            {
                StudioEdits.componentShown(card.id, rowItem.componentId, !rowItem.value);
            }
            else
            {
                StudioEdits.artShown(card.id, rowItem.layerId, !rowItem.value);
            }
            redrawAllMountedPanes();
        },
        duplicate: (rowItem) =>
        {
            const created = StudioEdits.artDuplicateLayer(card.id, rowItem.layerId);
            if (created)
            {
                session.selectedLayerId = created;
                redrawAllMountedPanes();
            }
        },
        copy: (rowItem) => StudioEdits.artCopyLayer(card, rowItem.layerId),
        rename: (rowItem, next) =>
        {
            if (StudioEdits.artRenameLayer(card.id, rowItem.layerId, next))
            {
                redrawAllMountedPanes();
            }
        },
        remove: (rowItem) =>
        {
            StudioEdits.artRemoveLayer(card.id, rowItem.layerId);
            redrawAllMountedPanes();
        },
        replaceAsset: (layerId, assetId) =>
        {
            StudioEdits.artAsset(card.id, layerId, assetId);
            redrawAllMountedPanes();
        },
    };
    const nodes = artRows.map((row) => BuildLayerItem(row, session, actions));
    if (visibleComps.length)
    {
        nodes.push(
            El(DomTag.Div, classes.componentsHead, StudioText(Keys.componentsHead)),
            ...visibleComps.map((row) => BuildLayerItem(row, session, actions)),
        );
    }
    list.replaceChildren(...nodes);
    BindModalLayerReorder(list, (topFirstIds) =>
    {
        StudioEdits.artOrder(card.id, topFirstIds);
        redrawAllMountedPanes();
    });
    body.replaceChildren(list);
}

function renderControlsPane(body, card, rows, selected)
{
    body.classList.add(classes.paneHost);
    if (!selected)
    {
        body.replaceChildren();
        return;
    }
    const activeGroup = GroupContaining(card, selected.layerId);
    const handlers = {
        live: (patch) =>
        {
            liveControlsEditing = true;
            try
            {
                ApplyRowTransform(card.id, selected.layerId, patch, { live: true });
                redrawAllMountedPanes(null, { skipControls: true });
            }
            finally
            {
                liveControlsEditing = false;
            }
        },
        commit: () =>
        {
            liveControlsEditing = true;
            try
            {
                CommitRowTransform(selected.layerId);
                redrawAllMountedPanes(null, { skipControls: true });
            }
            finally
            {
                liveControlsEditing = false;
            }
        },
        instant: (patch) =>
        {
            ApplyRowTransform(card.id, selected.layerId, patch);
            redrawAllMountedPanes();
        },
        hoverPreview: (preview) => activeCanvasRef?.setTempPreview(preview),
        redrawEditor: () => redrawAllMountedPanes(),
        align: (modeId) =>
        {
            const ids = session.selectedIds.length > cfg.stepPositive
                ? session.selectedIds
                : [selected.layerId];
            AlignArtSelection(card.id, rows, ids, modeId, (r) => activeCanvasRef?.measureBox(r));
            redrawAllMountedPanes();
        },
        canGroup: session.selectedIds.length >= cfg.halfDivisor,
        activeGroup,
        group: () =>
        {
            const created = StudioEdits.artGroup(card.id, session.selectedIds);
            if (created)
            {
                ToastWithUndo(StudioText(Keys.groupCreated, { count: session.selectedIds.length }));
                redrawAllMountedPanes();
            }
        },
        ungroup: (groupId) =>
        {
            StudioEdits.artUngroup(card.id, groupId);
            ToastWithUndo(StudioText(Keys.groupRemoved));
            redrawAllMountedPanes();
        },
    };
    const panel = BuildTransformsSection(selected, session, handlers);
    const pieces = [panel.node];
    if (selected.backgroundTint)
    {
        pieces.push(BuildTintSection(
            selected.backgroundTint,
            (value) =>
            {
                liveControlsEditing = true;
                try
                {
                    StudioEdits.artBackgroundColor(card.id, value, { live: true });
                    StudioEdits.artCommitTransform();
                    redrawAllMountedPanes(null, { skipControls: true });
                }
                finally
                {
                    liveControlsEditing = false;
                }
            },
            (value) =>
            {
                liveControlsEditing = true;
                try
                {
                    StudioEdits.artBackgroundColor(card.id, value, { live: true });
                    redrawAllMountedPanes(null, { skipControls: true });
                }
                finally
                {
                    liveControlsEditing = false;
                }
            },
        ));
    }
    pieces.push(BuildAppearanceSection(selected, handlers));
    body.replaceChildren(...pieces);
}

function renderAssetsPane(body, card, selected)
{
    body.classList.add(classes.paneHost);
    if (!selected)
    {
        body.replaceChildren();
        return;
    }
    body.replaceChildren(BuildVisualAssetPicker({
        row: selected,
        state: session.picker,
        artVersion: session.artVersion,
        onHoverPreview: (preview) => activeCanvasRef?.setTempPreview(preview),
        onPickAsset: (assetId, assetLabel, thumbUrl) =>
        {
            ApplyCustomOrCatalogSource(card.id, selected, assetId, assetLabel, thumbUrl);
            redrawAllMountedPanes();
        },
        onApplyCustomSource: (source) =>
        {
            ApplyCustomOrCatalogSource(card.id, selected, source, source);
            redrawAllMountedPanes();
        },
        onSwitchToControls: () => OpenPaneAtHome(PANES.controls),
    }));
}

function redrawAllMountedPanes(justMountedId = null, { skipControls = false } = {})
{
    for (const [id, body] of [...mountedPanes.entries()])
    {
        if (id !== justMountedId && !body.isConnected)
        {
            body._artCanvas?.destroy?.();
            mountedPanes.delete(id);
        }
    }
    if (!mountedPanes.size)
    {
        return;
    }
    const card = currentCard();
    if (!card)
    {
        return;
    }
    const rows = AllArtAndComponentRows(card);
    if (!rows.some((row) => row.layerId === session.selectedLayerId))
    {
        session.selectedLayerId = rows[cfg.zero]?.layerId ?? null;
        session.selectedIds = session.selectedLayerId ? [session.selectedLayerId] : [];
    }
    const selected = rows.find((row) => row.layerId === session.selectedLayerId);
    const keepControls = skipControls || liveControlsEditing;
    for (const [id, body] of mountedPanes.entries())
    {
        if (id === PANES.canvas)
        {
            renderCanvasPane(body, card, rows);
        }
        else if (id === PANES.layers)
        {
            renderLayersPane(body, card, rows);
        }
        else if (id === PANES.controls && !keepControls)
        {
            renderControlsPane(body, card, rows, selected);
        }
        else if (id === PANES.assets)
        {
            renderAssetsPane(body, card, selected);
        }
    }
}

/** Syncs session selection from the modal before docking or tearing off into workspace panes. */
export function SyncArtSessionFromModal(modalState, cardId = null)
{
    if (cardId)
    {
        session.cardId = cardId;
    }
    session.selectedLayerId = modalState.selectedLayerId;
    session.selectedIds = [...(modalState.selectedIds || [])];
    session.soloLayerId = modalState.soloLayerId;
    session.artVersion = modalState.artVersion;
    session.collapsedParents = new Set(modalState.collapsedParents || []);
}

/** Opens all Art Studio panes in their docked workspace homes (movable & tear-off ready). */
export function DockArtStudioToWorkspace(modalState = null, cardId = null)
{
    if (modalState)
    {
        SyncArtSessionFromModal(modalState, cardId);
    }
    for (const paneId of ALL_PANE_IDS)
    {
        OpenPaneAtHome(paneId);
    }
    redrawAllMountedPanes();
}

/** Floats a single Art Studio tab out into a movable floating Studio pane. */
export function TearOffArtStudioPane(paneId, modalState = null, cardId = null)
{
    if (modalState)
    {
        SyncArtSessionFromModal(modalState, cardId);
    }
    OpenPaneAtHome(PANES.canvas);
    FloatPane(paneId);
    redrawAllMountedPanes();
}

/** Installs the workspace pane hook and live Studio event sync for the 4 Art Studio panes. */
export function InstallArtWorkspacePanes()
{
    if (installed)
    {
        return;
    }
    installed = true;
    OnPanelsHook(PanelsHooks.paneBodyDrawn, (body, id) =>
    {
        if (!ALL_PANE_IDS.includes(id))
        {
            return;
        }
        mountedPanes.set(id, body);
        redrawAllMountedPanes(id);
    });
    OnStudioEvent(StudioEventNames.content, () => redrawAllMountedPanes());
    OnStudioEvent(StudioEventNames.history, () => redrawAllMountedPanes());
    OnStudioEvent(StudioEventNames.historyStep, () => redrawAllMountedPanes());
}
