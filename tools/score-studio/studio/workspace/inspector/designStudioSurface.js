// Unified Design Studio surface: combines per-card Art Layers & Card Components,
// Global Overlay Rules (cards & items with searchable dropdowns), and Global Card Icons
// into one direct-manipulation workspace view (center-well pane X:design or expanded modal).
import artStudio from '../config/artStudio.json' with { type: 'json' };
import effectComponents from '../../../../../src/content/cardEffectComponents.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import viewTable from '../../cardIconsView.json' with { type: 'json' };
import { GalleryKind, SelectionOptions } from '../../../workingContext.js';
import { StudioText } from '../../../studioText.js';
import { CardComponentRows } from '../../cardComponentRows.js';
import { GalleryView, SelectStudioCard, SelectStudioItem } from '../../cardGallery.js';
import { RenderCardWithLayers } from '../../cardFace.js';
import { ArtLayersChanged, EditedCards, RedoLast, UndoLast } from '../../history.js';
import { SaveStudioFiles } from '../../menuBuilder.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { state as studioState } from '../../studioState.js';
import {
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { CloseMenu, OpenMenuAnchor, ShowMenu } from '../kit/menu.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { RevealPane } from '../hosted/revealPane.js';
import { BuildVisualAssetPicker } from './artAssetPicker.js';
import { CreateArtCanvas } from './artCanvas.js';
import { CloseArtColorPopover } from './artColorPicker.js';
import { BindModalLayerReorder, BuildLayerItem, BuildLayerStrip } from './artModalLayers.js';
import { BuildAppearanceSection, BuildTintSection, BuildTransformsSection } from './artModalPanels.js';
import { ClipboardImageFile, UploadArtFile } from './artSourceBar.js';
import {
    AlignArtSelection,
    AllArtAndComponentRows,
    ApplyCustomOrCatalogSource,
    ApplyRowTransform,
    CommitRowTransform,
    ComponentIdOf,
    DockArtStudioToWorkspace,
    GroupContaining,
    TearOffArtStudioPane,
} from './artWorkspacePanes.js';
import {
    BuildIconRailPanel,
    IconRailSubTabs,
    SharedIconRailController,
} from './designIconRailPanel.js';
import {
    AddOverlayRule,
    ApplyOverlayCanvasTransform,
    CommitOverlayRuleEdit,
    DuplicateOverlayRule,
    MoveOverlayRule,
    PatchOverlayRule,
    RemoveOverlayRule,
    SaveDirtyOverlayRules,
} from './designOverlayActions.js';
import {
    AreOverlaysDirty,
    DesignTargets,
    OverlayIndexOf,
    OverlayLayerId,
    OverlayRulePresetsFor,
    OverlayRuleRows,
} from './designOverlayModel.js';
import { BuildInlineAssetBar, BuildOverlayRulePanel } from './designOverlayPanel.js';
import {
    BuildIconRailTreeItem,
    BuildOverlayRuleItem,
    BuildSectionHeader,
} from './designTreeRows.js';
import {
    InspectedCard,
    InspectedItem,
    InspectedKind,
    OnInspectorChange,
} from './inspectorState.js';
import { ToastWithUndo } from './inspectorUi.js';
import { StudioEdits } from './studioEdits.js';
import { ArtRows } from './studioViewModel.js';

const { studioSections } = inspector;
const { art } = studioSections;
const { modal: artModal } = art;
const {
    canvas: canvasCfg,
    classes: artClasses,
    defaults: artDefaults,
    glyphs: artGlyphs,
    splitter: splitterCfg,
    tabs,
    textKeys: ArtKeys,
    units,
} = artStudio;
const {
    classes,
    defaults,
    domains,
    glyphs,
    modes,
    paneId: DESIGN_PANE_ID,
    prefixes,
    punctuation,
    scopes,
    tabs: EXTRA_TABS,
    textKeys: Keys,
} = designCfg;

const session = {
    target: DesignTargets.cards,
    selectedLayerId: null,
    selectedIds: [],
    soloLayerId: null,
    activeTab: tabs.controls,
    showAllOverlays: false,
    showSampleCards: false,
    iconSubTab: IconRailSubTabs.icons,
    focusedIconId: null,
    iconQuery: '',
    splitScale: false,
    artVersion: canvasCfg.zero,
    collapsedParents: new Set(),
    lastEditDomain: domains.studio,
    picker: {
        query: '',
        category: artStudio.assetCategories[canvasCfg.zero],
        limit: artStudio.pickerPageSize,
    },
};

let activePaneMount = null;

function joinClasses(...parts)
{
    return parts.filter(Boolean).join(punctuation.space);
}

function makeButton(className, label, title = '')
{
    const btn = El(DomTag.Button, className, label);
    btn.type = InputType.button;
    if (title)
    {
        btn.title = title;
    }
    return btn;
}

function activeCard(explicitCardId = null)
{
    if (explicitCardId)
    {
        return studioState.cards.find((entry) => entry.id === explicitCardId)
            || InspectedCard()
            || studioState.cards[defaults.zero]
            || null;
    }
    return InspectedCard() || studioState.cards[defaults.zero] || null;
}

function activeItem()
{
    return InspectedItem() || studioState.items?.[defaults.zero] || null;
}

function isIconRailSelected(layerId)
{
    return layerId === prefixes.iconRail;
}

function dirtySummary(iconCtrl)
{
    const parts = [];
    if (EditedCards().length > defaults.zero)
    {
        parts.push(StudioText(Keys.dirtyCardArt));
    }
    if (ArtLayersChanged() || AreOverlaysDirty().any)
    {
        parts.push(StudioText(Keys.dirtyOverlays));
    }
    if (iconCtrl.IsDirty())
    {
        parts.push(StudioText(Keys.dirtyIcons));
    }
    return parts;
}

function stepEntity(delta, isItems, currentEntity)
{
    const list = isItems
        ? (studioState.items || [])
        : (studioState.cards || []);
    if (!list.length)
    {
        return;
    }
    const keyOf = (entry) => (isItems ? entry.key : entry.id);
    const currentKey = currentEntity ? keyOf(currentEntity) : null;
    const index = list.findIndex((entry) => keyOf(entry) === currentKey);
    const nextIdx = index < defaults.zero
        ? defaults.zero
        : (index + delta + list.length) % list.length;
    const next = list[nextIdx];
    if (isItems)
    {
        SelectStudioItem(next.key, SelectionOptions.Reveal);
    }
    else
    {
        SelectStudioCard(next.id, SelectionOptions.Reveal);
    }
}

function openEntityPicker(anchor, isItems, currentEntity)
{
    const list = isItems
        ? (studioState.items || [])
        : (studioState.cards || []);
    const choices = list.map((entry) => ({
        value: isItems ? entry.key : entry.id,
        label: entry.name || entry.id,
        hint: isItems ? (entry.kind || '') : (entry.type || ''),
    }));
    const currentVal = currentEntity
        ? (isItems ? currentEntity.key : currentEntity.id)
        : '';
    ValuePicker(
        anchor,
        choices,
        currentVal,
        (picked) =>
        {
            if (isItems)
            {
                SelectStudioItem(picked, SelectionOptions.Reveal);
            }
            else
            {
                SelectStudioCard(picked, SelectionOptions.Reveal);
            }
        },
        {
            searchable: true,
            placeholder: isItems
                ? StudioText(Keys.pickItemSearch)
                : StudioText(Keys.pickCardSearch),
        },
    );
}

function buildSampleCardsStrip(activeCardId)
{
    const strip = El(DomTag.Div, classes.sampleStrip);
    const wanted = viewTable.previewCardIds
        .map((id) => studioState.cards.find((card) => card.id === id))
        .filter(Boolean);
    const spares = studioState.cards.filter((card) => !viewTable.previewCardIds.includes(card.id));
    const cards = [...wanted, ...spares].slice(defaults.zero, defaults.samplePreviewCount);
    for (const card of cards)
    {
        const slot = El(DomTag.Div, classes.sampleCard);
        slot.classList.toggle(classes.sampleCardActive, card.id === activeCardId);
        RenderCardWithLayers(card, slot);
        slot.addEventListener(DomEvent.Click, () =>
        {
            SelectStudioCard(card.id, SelectionOptions.Reveal);
        });
        strip.append(slot);
    }
    return strip;
}

/**
 * Mounts the unified Design Studio inside any host container (center-well pane X:design or modal).
 * Returns { destroy, refresh, focusSelection }.
 */
export function MountDesignStudio(host, options = {})
{
    const isModal = options.mode === modes.modal;
    const iconCtrl = SharedIconRailController();
    iconCtrl.EnsureLoaded();

    if (options.initialTarget)
    {
        session.target = options.initialTarget;
    }
    else if (!isModal)
    {
        session.target = InspectedKind() === GalleryKind.Items
            ? DesignTargets.items
            : DesignTargets.cards;
    }
    if (options.initialLayerId)
    {
        session.selectedLayerId = options.initialLayerId;
        session.selectedIds = [options.initialLayerId];
    }
    else if (options.initialFocus === domains.icons)
    {
        session.target = DesignTargets.cards;
        session.selectedLayerId = prefixes.iconRail;
        session.selectedIds = [prefixes.iconRail];
        session.iconSubTab = IconRailSubTabs.icons;
    }

    const shell = El(
        DomTag.Div,
        isModal
            ? classes.shell
            : joinClasses(classes.shell, classes.embedded),
    );

    const header = El(DomTag.Div, joinClasses(artModal.headerClass, classes.header));
    const headerLeft = El(DomTag.Div, classes.entityNav);
    const targetSwitch = El(DomTag.Div, classes.targetSwitch);
    const cardsTargetBtn = makeButton(classes.targetBtn, StudioText(Keys.cardsTarget));
    const itemsTargetBtn = makeButton(classes.targetBtn, StudioText(Keys.itemsTarget));
    targetSwitch.append(cardsTargetBtn, itemsTargetBtn);

    const prevBtn = makeButton(inspector.classes.toolButton, glyphs.prev, StudioText(Keys.prevTip));
    const entityBtn = makeButton(classes.entityPicker, '', StudioText(Keys.pickEntityTip));
    const nextBtn = makeButton(inspector.classes.toolButton, glyphs.next, StudioText(Keys.nextTip));
    headerLeft.append(targetSwitch, prevBtn, entityBtn, nextBtn);

    const headActions = El(DomTag.Div, artClasses.headerActions);
    const undoBtn = makeButton(
        inspector.classes.toolButton,
        [artGlyphs.undo, StudioText(ArtKeys.undo)].join(units.space),
        StudioText(ArtKeys.undoTip),
    );
    const redoBtn = makeButton(
        inspector.classes.toolButton,
        [artGlyphs.redo, StudioText(ArtKeys.redo)].join(units.space),
        StudioText(ArtKeys.redoTip),
    );
    const copyStyleBtn = makeButton(
        inspector.classes.toolButton,
        StudioText(ArtKeys.copyStyle),
        StudioText(ArtKeys.copyStyleTip),
    );
    const pasteStyleBtn = makeButton(
        inspector.classes.toolButton,
        StudioText(ArtKeys.pasteStyle),
        StudioText(ArtKeys.pasteStyleTip),
    );
    const saveBtn = makeButton(
        classes.saveBtn,
        [glyphs.save, StudioText(Keys.saveDesign)].join(punctuation.space),
        StudioText(Keys.saveDesignTip),
    );
    const dockPanesBtn = makeButton(
        inspector.classes.toolButton,
        [artGlyphs.undock, StudioText(ArtKeys.undockBtn)].join(units.space),
        StudioText(ArtKeys.undockTip),
    );
    headActions.append(undoBtn, redoBtn, copyStyleBtn, pasteStyleBtn, saveBtn, dockPanesBtn);

    let expandBtn = null;
    let dockToTabBtn = null;
    let maxBtn = null;
    let closeBtn = null;
    if (isModal)
    {
        dockToTabBtn = makeButton(
            inspector.classes.toolButton,
            StudioText(Keys.dockToTab),
            StudioText(Keys.dockToTabTip),
        );
        maxBtn = makeButton(
            inspector.classes.toolButton,
            artGlyphs.maximize,
            StudioText(ArtKeys.maximizeTip),
        );
        closeBtn = makeButton(inspector.classes.toolButton, kit.toast.closeGlyph);
        headActions.append(dockToTabBtn, maxBtn, closeBtn);
    }
    else
    {
        expandBtn = makeButton(
            inspector.classes.toolButton,
            [glyphs.expand, StudioText(Keys.expandModal)].join(punctuation.space),
            StudioText(Keys.expandModalTip),
        );
        headActions.append(expandBtn);
    }
    header.append(headerLeft, headActions);

    const body = El(DomTag.Div, artModal.bodyClass);
    const previewCol = El(DomTag.Div, artModal.previewColClass);
    const sampleStripHost = El(DomTag.Div, '');
    const previewActions = El(DomTag.Div, artModal.previewActionsClass);
    const sampleToggleBtn = makeButton(
        inspector.classes.toolButton,
        StudioText(Keys.iconRailSampleToggle),
        StudioText(Keys.iconRailSampleTip),
    );
    const resetLayerBtn = makeButton(inspector.classes.toolButton, StudioText(ArtKeys.resetLayer));
    const resetAllBtn = makeButton(inspector.classes.toolButton, StudioText(ArtKeys.resetAll));
    previewActions.append(sampleToggleBtn, resetLayerBtn, resetAllBtn);

    const layersCol = El(DomTag.Div, artModal.layersColClass);
    const layersList = El(DomTag.Div, artModal.layersListClass);
    layersCol.append(layersList);

    const editorCol = El(DomTag.Div, artModal.editorColClass);

    let compact = false;
    let narrow = false;
    let destroyed = false;
    let wasConnected = false;
    let liveEditorUpdate = false;
    let syncActiveTransform = null;
    let syncActiveOverlay = null;
    let explicitCardId = isModal ? (options.initialCardId || null) : null;

    function isItemsMode()
    {
        return session.target === DesignTargets.items;
    }

    function currentEntity()
    {
        return isItemsMode()
            ? activeItem()
            : activeCard(explicitCardId);
    }

    function allRowsForEntity(entity, isItems)
    {
        const overlayRows = OverlayRuleRows(entity, isItems);
        if (isItems || !entity)
        {
            return overlayRows;
        }
        return [
            ...ArtRows(entity),
            ...CardComponentRows(entity),
            ...overlayRows,
        ];
    }

    function applyRowTransform(layerId, patch, opts)
    {
        const overlayIdx = OverlayIndexOf(layerId);
        if (overlayIdx !== null)
        {
            session.lastEditDomain = domains.studio;
            ApplyOverlayCanvasTransform(overlayIdx, patch, isItemsMode(), opts);
            return;
        }
        const card = activeCard(explicitCardId);
        if (!card)
        {
            return;
        }
        session.lastEditDomain = domains.studio;
        const ids = session.selectedIds.length > canvasCfg.stepPositive
            && session.selectedIds.includes(layerId)
            ? session.selectedIds
            : [layerId];
        if (ids.length === canvasCfg.stepPositive)
        {
            ApplyRowTransform(card.id, layerId, patch, opts);
            return;
        }
        const rows = AllArtAndComponentRows(card);
        const primary = rows.find((entry) => entry.layerId === layerId);
        const dx = patch.x !== undefined && primary ? patch.x - (primary.transform.x ?? artDefaults.x) : canvasCfg.zero;
        const dy = patch.y !== undefined && primary ? patch.y - (primary.transform.y ?? artDefaults.y) : canvasCfg.zero;
        const compPatches = [];
        for (const id of ids)
        {
            const row = rows.find((entry) => entry.layerId === id);
            if (!row || row.isLocked)
            {
                continue;
            }
            const nextPatch = id === layerId
                ? patch
                : {
                    ...patch,
                    ...(patch.x !== undefined ? { x: (row.transform.x ?? artDefaults.x) + dx } : {}),
                    ...(patch.y !== undefined ? { y: (row.transform.y ?? artDefaults.y) + dy } : {}),
                };
            const compId = ComponentIdOf(id);
            if (compId)
            {
                compPatches.push({ componentId: compId, patch: nextPatch });
            }
            else
            {
                StudioEdits.artTransform(card.id, id, nextPatch, opts);
            }
        }
        if (compPatches.length)
        {
            StudioEdits.componentBatchTransform(card.id, compPatches, opts);
        }
    }

    function commitRowTransform(layerId)
    {
        const overlayIdx = OverlayIndexOf(layerId);
        if (overlayIdx !== null)
        {
            CommitOverlayRuleEdit(isItemsMode());
            return;
        }
        CommitRowTransform(layerId);
    }

    async function applyUploadedImage(file, offset = null)
    {
        const card = activeCard(explicitCardId);
        if (!card || isItemsMode())
        {
            return;
        }
        try
        {
            const saved = await UploadArtFile(file);
            if (!saved)
            {
                return;
            }
            const rows = allRowsForEntity(card, false);
            const active = rows.find((entry) => entry.layerId === session.selectedLayerId);
            const overlayIdx = OverlayIndexOf(session.selectedLayerId);
            if (overlayIdx !== null)
            {
                PatchOverlayRule(overlayIdx, { assetId: saved }, false);
                refreshAll();
                return;
            }
            if (!offset && active && (!active.isComponent || active.supportsArt))
            {
                ApplyCustomOrCatalogSource(card.id, active, saved, saved);
                refreshAll();
                return;
            }
            const created = StudioEdits.artAddLayer(card.id, saved, offset);
            if (created)
            {
                session.selectedLayerId = created;
                session.selectedIds = [created];
                ToastWithUndo(StudioText(ArtKeys.layerAdded));
                refreshAll();
            }
        }
        catch (error)
        {
            ToastWithUndo(StudioText(ArtKeys.artSourceUploadFailed, {
                reason: error?.message || StudioText(ArtKeys.none),
            }));
        }
    }

    const canvas = CreateArtCanvas({
        onSelectLayer: (layerId, opts) => selectLayer(layerId, opts),
        onReloadArt: () =>
        {
            session.artVersion = Date.now();
            refreshAll();
        },
        onClickIconRail: (iconId) =>
        {
            session.selectedLayerId = prefixes.iconRail;
            session.selectedIds = [prefixes.iconRail];
            session.activeTab = EXTRA_TABS.icons;
            session.iconSubTab = IconRailSubTabs.icons;
            session.focusedIconId = iconId || null;
            session.iconQuery = '';
            refreshAll();
        },
        onClickFrameComponent: (component) =>
        {
            ToastWithUndo(StudioText(ArtKeys.frameComponentNotice, { component }));
        },
        onLiveTransform: (layerId, patch) =>
        {
            applyRowTransform(layerId, patch, { live: true });
            const rows = refreshCanvasAndTree();
            const active = rows.find((entry) => entry.layerId === session.selectedLayerId);
            if (active?.isOverlay)
            {
                syncActiveOverlay?.(active.rule);
            }
            else if (active)
            {
                syncActiveTransform?.(active.transform);
            }
        },
        onCommitTransform: () =>
        {
            commitRowTransform(session.selectedLayerId);
            refreshAll();
        },
        onDropAsset: (assetId, offset) =>
        {
            const card = activeCard(explicitCardId);
            if (!card || isItemsMode())
            {
                return;
            }
            const created = StudioEdits.artAddLayer(card.id, assetId, offset);
            if (created)
            {
                session.selectedLayerId = created;
                session.selectedIds = [created];
                ToastWithUndo(StudioText(ArtKeys.layerAdded));
                refreshAll();
            }
        },
        onDropFile: (file, offset) => applyUploadedImage(file, offset),
        renderItemPreview: (item, container) =>
        {
            GalleryView[GalleryKind.Items]?.renderPreview?.(item, container);
        },
    });

    const splitter = El(DomTag.Div, artClasses.splitter);
    splitter.title = StudioText(ArtKeys.resizeTip);
    splitter.addEventListener(DomEvent.PointerDown, (event) =>
    {
        event.preventDefault();
        splitter.classList.add(artClasses.splitterDragging);
        const bodyBox = body.getBoundingClientRect();
        const maxPx = Math.round(bodyBox.width * splitterCfg.maxPreviewRatio);

        function onMove(moveEvent)
        {
            const width = Math.max(
                splitterCfg.minPreviewPx,
                Math.min(maxPx, Math.round(moveEvent.clientX - bodyBox.left)),
            );
            body.style.setProperty(splitterCfg.widthVar, Pixels(width));
            canvas.fit();
        }

        function onUp()
        {
            splitter.classList.remove(artClasses.splitterDragging);
            window.removeEventListener(DomEvent.PointerMove, onMove);
            window.removeEventListener(DomEvent.PointerUp, onUp);
        }

        window.addEventListener(DomEvent.PointerMove, onMove);
        window.addEventListener(DomEvent.PointerUp, onUp);
    });

    previewCol.append(canvas.node, sampleStripHost, previewActions);
    body.append(previewCol, splitter, layersCol, editorCol);
    shell.append(header, body);
    host.replaceChildren(shell);

    BindModalLayerReorder(layersList, (topFirstIds) =>
    {
        const card = activeCard(explicitCardId);
        if (card && !isItemsMode())
        {
            StudioEdits.artOrder(card.id, topFirstIds);
            refreshAll();
        }
    });

    function selectLayer(layerId, { shiftKey = false } = {})
    {
        if (isIconRailSelected(layerId))
        {
            session.selectedLayerId = prefixes.iconRail;
            session.selectedIds = [prefixes.iconRail];
            session.activeTab = EXTRA_TABS.icons;
            refreshAll();
            return;
        }
        const isItems = isItemsMode();
        const entity = currentEntity();
        const overlayIdx = OverlayIndexOf(layerId);
        if (overlayIdx !== null)
        {
            session.selectedLayerId = layerId;
            session.selectedIds = [layerId];
            session.activeTab = EXTRA_TABS.overlays;
            refreshAll();
            return;
        }
        if (isItems || !entity)
        {
            return;
        }
        const rows = AllArtAndComponentRows(entity);
        const pickedRow = rows.find((entry) => entry.layerId === layerId);
        const isComp = Boolean(ComponentIdOf(layerId));
        if (shiftKey)
        {
            const set = new Set(session.selectedIds.filter((id) => OverlayIndexOf(id) === null && !isIconRailSelected(id)));
            if (session.selectedLayerId && OverlayIndexOf(session.selectedLayerId) === null && !isIconRailSelected(session.selectedLayerId))
            {
                set.add(session.selectedLayerId);
            }
            if (set.has(layerId))
            {
                set.delete(layerId);
            }
            else
            {
                set.add(layerId);
            }
            session.selectedIds = [...set];
            session.selectedLayerId = layerId;
            refreshAll();
            return;
        }
        const group = GroupContaining(entity, layerId);
        const nextIds = group ? [...group.members] : [layerId];
        session.selectedLayerId = layerId;
        session.selectedIds = nextIds;
        session.splitScale = false;
        if (session.activeTab === EXTRA_TABS.icons || session.activeTab === EXTRA_TABS.overlays)
        {
            session.activeTab = tabs.controls;
        }
        if (isComp && !pickedRow?.supportsArt && session.activeTab === tabs.assets)
        {
            session.activeTab = tabs.controls;
        }
        refreshAll();
    }

    function syncHeaderChrome(entity, isItems)
    {
        cardsTargetBtn.classList.toggle(classes.targetActive, !isItems);
        itemsTargetBtn.classList.toggle(classes.targetActive, isItems);
        entityBtn.replaceChildren(
            El(
                DomTag.Span,
                classes.inlineAssetLabel,
                entity
                    ? (entity.name || entity.id)
                    : StudioText(ArtKeys.none),
            ),
            El(DomTag.Span, inspector.classes.caret, glyphs.dropdown),
        );
        const canUndo = studioState.undoStack.length > defaults.zero || iconCtrl.CanUndo();
        const canRedo = studioState.redoStack.length > defaults.zero || iconCtrl.CanRedo();
        undoBtn.disabled = !canUndo;
        redoBtn.disabled = !canRedo;
        copyStyleBtn.hidden = isItems;
        pasteStyleBtn.hidden = isItems;
        pasteStyleBtn.disabled = !StudioEdits.artHasCopiedStyle();

        const dirtyParts = dirtySummary(iconCtrl);
        saveBtn.classList.toggle(classes.saveDirty, dirtyParts.length > defaults.zero);
        const saveBase = [glyphs.save, StudioText(Keys.saveDesign)].join(punctuation.space);
        saveBtn.textContent = dirtyParts.length
            ? `${saveBase}${punctuation.openParen}${dirtyParts.join(punctuation.midDot)}${punctuation.closeParen}`
            : saveBase;

        const iconSelected = isIconRailSelected(session.selectedLayerId);
        sampleToggleBtn.hidden = isItems;
        sampleToggleBtn.classList.toggle(artClasses.chipActive, session.showSampleCards);
        const overlaySelected = OverlayIndexOf(session.selectedLayerId) !== null;
        resetLayerBtn.hidden = isItems || iconSelected || overlaySelected;
        resetAllBtn.hidden = isItems || iconSelected || overlaySelected;
    }

    function buildOverlaySectionNodes(entity, isItems, overlayRows)
    {
        const matchingRows = overlayRows.filter((row) => row.matchesActive);
        const shownRows = session.showAllOverlays ? overlayRows : matchingRows;

        const filterBtn = makeButton(
            inspector.classes.toolButton,
            session.showAllOverlays
                ? StudioText(Keys.filterAll, { count: overlayRows.length })
                : StudioText(Keys.filterMatching, { count: matchingRows.length }),
        );
        filterBtn.classList.toggle(artClasses.chipActive, session.showAllOverlays);
        filterBtn.addEventListener(DomEvent.Click, () =>
        {
            session.showAllOverlays = !session.showAllOverlays;
            refreshAll();
        });

        const addRuleBtn = makeButton(
            inspector.classes.toolButton,
            [glyphs.add, StudioText(Keys.addOverlay)].join(punctuation.space),
            StudioText(Keys.addOverlayTip),
        );
        addRuleBtn.addEventListener(DomEvent.Click, (event) =>
        {
            event.stopPropagation();
            const presets = OverlayRulePresetsFor(entity, isItems);
            ShowMenu(
                addRuleBtn,
                presets.map((preset) => ({
                    icon: glyphs.overlay,
                    label: preset.label,
                    run: () =>
                    {
                        const { index, rule } = AddOverlayRule(isItems, preset.patch);
                        session.selectedLayerId = OverlayLayerId(index);
                        session.selectedIds = [session.selectedLayerId];
                        session.activeTab = tabs.controls;
                        if (!preset.patch.matchKind && !session.showAllOverlays)
                        {
                            session.showAllOverlays = true;
                        }
                        ToastWithUndo(StudioText(Keys.overlayAdded, { name: rule.name }));
                        refreshAll();
                    },
                })),
            );
        });

        const nodes = [
            BuildSectionHeader(StudioText(Keys.sectionOverlays), scopes.global, [filterBtn, addRuleBtn]),
        ];
        if (!shownRows.length)
        {
            const msg = overlayRows.length
                ? StudioText(Keys.noMatchingOverlays)
                : StudioText(Keys.noOverlays);
            nodes.push(El(DomTag.Div, inspector.classes.muted, msg));
            return nodes;
        }
        const actions = {
            totalCount: overlayRows.length,
            select: (layerId) => selectLayer(layerId),
            toggleEnabled: (row) =>
            {
                PatchOverlayRule(row.overlayIndex, { enabled: !row.value }, isItems);
                refreshAll();
            },
            move: (row, step) =>
            {
                const nextIdx = MoveOverlayRule(row.overlayIndex, step, isItems);
                if (nextIdx !== null)
                {
                    session.selectedLayerId = OverlayLayerId(nextIdx);
                    session.selectedIds = [session.selectedLayerId];
                    refreshAll();
                }
            },
            duplicate: (row) =>
            {
                const dup = DuplicateOverlayRule(row.overlayIndex, isItems);
                if (dup)
                {
                    session.selectedLayerId = OverlayLayerId(dup.index);
                    session.selectedIds = [session.selectedLayerId];
                    ToastWithUndo(StudioText(Keys.overlayDuplicated, { name: dup.rule.name }));
                    refreshAll();
                }
            },
            remove: (row) =>
            {
                const removed = RemoveOverlayRule(row.overlayIndex, isItems);
                if (removed)
                {
                    if (session.selectedLayerId === row.layerId)
                    {
                        session.selectedLayerId = null;
                        session.selectedIds = [];
                    }
                    ToastWithUndo(StudioText(Keys.overlayRemoved, { name: removed.name || removed.id }));
                    refreshAll();
                }
            },
            replaceAsset: (row, assetId) =>
            {
                PatchOverlayRule(row.overlayIndex, { assetId }, isItems);
                refreshAll();
            },
        };
        for (const row of shownRows)
        {
            nodes.push(BuildOverlayRuleItem(row, row.layerId === session.selectedLayerId, actions));
        }
        return nodes;
    }

    function refreshCanvasAndTree()
    {
        const isItems = isItemsMode();
        const entity = currentEntity();
        const artRows = !isItems && entity ? ArtRows(entity) : [];
        const compRows = !isItems && entity ? CardComponentRows(entity) : [];
        const overlayRows = OverlayRuleRows(entity, isItems);
        const rows = [...artRows, ...compRows, ...overlayRows];

        const validSelection = isIconRailSelected(session.selectedLayerId) && !isItems
            || rows.some((row) => row.layerId === session.selectedLayerId);
        if (!validSelection)
        {
            session.selectedLayerId = rows[defaults.zero]?.layerId ?? (isItems ? null : prefixes.iconRail);
            session.selectedIds = session.selectedLayerId ? [session.selectedLayerId] : [];
        }

        if (isItems)
        {
            canvas.updateItem(entity, overlayRows, session.selectedLayerId, session.artVersion);
        }
        else if (entity)
        {
            canvas.update(entity, rows, session.selectedLayerId, session.artVersion, session.selectedIds);
        }

        sampleStripHost.replaceChildren();
        if (!isItems && session.showSampleCards)
        {
            sampleStripHost.append(buildSampleCardsStrip(entity?.id));
        }

        syncHeaderChrome(entity, isItems);

        const nodes = [];
        if (!isItems && entity)
        {
            const addArtBtn = makeButton(
                inspector.classes.toolButton,
                [artGlyphs.add, StudioText(ArtKeys.addLayer)].join(punctuation.space),
                StudioText(ArtKeys.addLayerTip),
            );
            addArtBtn.addEventListener(DomEvent.Click, () =>
            {
                const created = StudioEdits.artAddLayer(entity.id, null);
                if (created)
                {
                    session.selectedLayerId = created;
                    session.selectedIds = [created];
                    session.activeTab = tabs.assets;
                    ToastWithUndo(StudioText(ArtKeys.layerAdded));
                    refreshAll();
                }
            });
            const pasteArtBtn = makeButton(
                inspector.classes.toolButton,
                StudioText(ArtKeys.pasteLayer),
                StudioText(ArtKeys.pasteLayerTip),
            );
            const presetPicker = El(DomTag.Select, inspector.classes.toolButton);
            presetPicker.ariaLabel = effectComponents.pickerLabel;
            const placeholder = El(DomTag.Option, '', effectComponents.pickerPlaceholder);
            placeholder.value = '';
            presetPicker.append(placeholder);
            for (const preset of effectComponents.presets)
            {
                const option = El(DomTag.Option, '', preset.label);
                option.value = preset.id;
                presetPicker.append(option);
            }
            presetPicker.addEventListener(DomEvent.Change, () =>
            {
                const preset = effectComponents.presets.find((entry) =>
                    entry.id === presetPicker.value);
                if (!preset)
                {
                    return;
                }
                for (const layer of preset.layers)
                {
                    session.selectedLayerId = StudioEdits.artAddLayer(
                        entity.id,
                        layer.assetId,
                        layer.transform,
                    );
                }
                session.selectedIds = [session.selectedLayerId];
                refreshAll();
            });
            pasteArtBtn.disabled = !StudioEdits.artHasCopiedLayer();
            pasteArtBtn.addEventListener(DomEvent.Click, () =>
            {
                const created = StudioEdits.artPasteLayer(entity.id);
                if (created)
                {
                    session.selectedLayerId = created;
                    session.selectedIds = [created];
                    ToastWithUndo(StudioText(ArtKeys.layerPasted));
                    refreshAll();
                }
            });

            const rowActions = {
                select: selectLayer,
                hover: (layerId) => canvas.setHoveredLayer(layerId),
                groupOf: (layerId) => GroupContaining(entity, layerId),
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
                    refreshCanvasAndTree();
                },
                toggleSolo: (layerId) =>
                {
                    session.soloLayerId = session.soloLayerId === layerId ? null : layerId;
                    canvas.setSoloLayer(session.soloLayerId);
                    refreshCanvasAndTree();
                },
                toggleLock: (rowItem) =>
                {
                    if (rowItem.isComponent)
                    {
                        StudioEdits.componentSetLocked(entity.id, rowItem.componentId, !rowItem.isLocked);
                    }
                    else
                    {
                        StudioEdits.artSetLocked(entity.id, rowItem.layerId, !rowItem.isLocked);
                    }
                    refreshAll();
                },
                step: (rowItem, step) =>
                {
                    if (StudioEdits.artStep(entity.id, rowItem.layerId, step))
                    {
                        refreshAll();
                    }
                },
                toggleShown: (rowItem) =>
                {
                    if (rowItem.isComponent)
                    {
                        StudioEdits.componentShown(entity.id, rowItem.componentId, !rowItem.value);
                    }
                    else
                    {
                        StudioEdits.artShown(entity.id, rowItem.layerId, !rowItem.value);
                    }
                    refreshAll();
                },
                duplicate: (rowItem) =>
                {
                    const created = StudioEdits.artDuplicateLayer(entity.id, rowItem.layerId);
                    if (created)
                    {
                        session.selectedLayerId = created;
                        session.selectedIds = [created];
                        ToastWithUndo(StudioText(ArtKeys.layerDuplicated, { name: rowItem.label }));
                        refreshAll();
                    }
                },
                copy: (rowItem) =>
                {
                    if (StudioEdits.artCopyLayer(entity, rowItem.layerId))
                    {
                        ToastWithUndo(StudioText(ArtKeys.layerCopied, { name: rowItem.label }));
                        refreshCanvasAndTree();
                    }
                },
                rename: (rowItem, nextName) =>
                {
                    if (StudioEdits.artRenameLayer(entity.id, rowItem.layerId, nextName))
                    {
                        ToastWithUndo(StudioText(ArtKeys.layerRenamed, { name: nextName }));
                        refreshAll();
                    }
                },
                remove: (rowItem) =>
                {
                    StudioEdits.artRemoveLayer(entity.id, rowItem.layerId);
                    ToastWithUndo(StudioText(ArtKeys.layerDeleted, { name: rowItem.label }));
                    refreshAll();
                },
                replaceAsset: (layerId, assetId) =>
                {
                    StudioEdits.artAsset(entity.id, layerId, assetId);
                    refreshAll();
                },
            };

            nodes.push(
                BuildSectionHeader(StudioText(Keys.sectionCardArt), scopes.card, [addArtBtn, pasteArtBtn]),
                presetPicker,
                ...artRows.map((row) => BuildLayerItem(row, session, rowActions)),
            );

            const visibleComps = compRows.filter((row) =>
                !row.parentId || !session.collapsedParents.has(row.parentId));
            if (visibleComps.length)
            {
                nodes.push(
                    BuildSectionHeader(StudioText(Keys.sectionComponents), scopes.card),
                    ...visibleComps.map((row) => BuildLayerItem(row, session, rowActions)),
                );
            }
        }

        nodes.push(...buildOverlaySectionNodes(entity, isItems, overlayRows));

        if (!isItems)
        {
            nodes.push(
                BuildSectionHeader(StudioText(Keys.sectionIconRail), scopes.global),
                BuildIconRailTreeItem(
                    iconCtrl,
                    isIconRailSelected(session.selectedLayerId),
                    () => selectLayer(prefixes.iconRail),
                ),
            );
        }

        layersList.replaceChildren(...nodes);
        return rows;
    }

    function buildEditorTabs(rows, isItems, showAssetsTab)
    {
        const bar = El(DomTag.Div, artClasses.tabBar);
        const overlayRows = rows.filter((row) => row.isOverlay);
        const matchingCount = overlayRows.filter((row) => row.matchesActive).length;
        const tabSpecs = [];
        if (compact)
        {
            tabSpecs.push({
                id: tabs.layers,
                cls: artClasses.layersTabBtn,
                label: StudioText(ArtKeys.tabLayers),
                paneId: canvasCfg.workspacePanes.layers,
            });
        }
        if (!isItems)
        {
            tabSpecs.push({
                id: tabs.controls,
                cls: artClasses.tabBtn,
                label: StudioText(ArtKeys.tabControls),
                paneId: canvasCfg.workspacePanes.controls,
            });
        }
        tabSpecs.push({
            id: EXTRA_TABS.overlays,
            cls: artClasses.tabBtn,
            label: [
                StudioText(Keys.sectionOverlays),
                punctuation.openParen,
                matchingCount,
                punctuation.slash,
                overlayRows.length,
                punctuation.closeParen,
            ].join(''),
            dataTab: EXTRA_TABS.overlays,
        });
        if (!isItems)
        {
            tabSpecs.push({
                id: EXTRA_TABS.icons,
                cls: artClasses.tabBtn,
                label: [glyphs.iconRail, StudioText(Keys.sectionIconRail)].join(punctuation.space),
                dataTab: EXTRA_TABS.icons,
            });
        }
        if (showAssetsTab)
        {
            tabSpecs.push({
                id: tabs.assets,
                cls: artClasses.tabBtn,
                label: StudioText(ArtKeys.tabAssets),
                paneId: canvasCfg.workspacePanes.assets,
            });
        }
        for (const spec of tabSpecs)
        {
            const tabBtn = makeButton(spec.cls, spec.label);
            if (spec.dataTab)
            {
                tabBtn.dataset.designTab = spec.dataTab;
            }
            tabBtn.classList.toggle(artClasses.tabActive, session.activeTab === spec.id);
            tabBtn.addEventListener(DomEvent.Click, () =>
            {
                session.activeTab = spec.id;
                if (spec.id === EXTRA_TABS.icons)
                {
                    session.selectedLayerId = prefixes.iconRail;
                    session.selectedIds = [prefixes.iconRail];
                }
                else if (spec.id === EXTRA_TABS.overlays)
                {
                    if (OverlayIndexOf(session.selectedLayerId) === null && overlayRows.length)
                    {
                        const first = overlayRows.find((row) => row.matchesActive) || overlayRows[defaults.zero];
                        session.selectedLayerId = first.layerId;
                        session.selectedIds = [first.layerId];
                        if (!first.matchesActive)
                        {
                            session.showAllOverlays = true;
                        }
                    }
                }
                else if (spec.id === tabs.controls && (isIconRailSelected(session.selectedLayerId) || OverlayIndexOf(session.selectedLayerId) !== null))
                {
                    const firstArt = rows.find((row) => !row.isOverlay);
                    if (firstArt)
                    {
                        session.selectedLayerId = firstArt.layerId;
                        session.selectedIds = [firstArt.layerId];
                    }
                }
                refreshAll();
            });
            if (spec.paneId)
            {
                const tearBtn = El(DomTag.Span, artClasses.tabUndockBtn, artGlyphs.undock);
                tearBtn.title = StudioText(ArtKeys.undockTip);
                tearBtn.addEventListener(DomEvent.Click, (event) =>
                {
                    event.stopPropagation();
                    TearOffArtStudioPane(spec.paneId, session, activeCard(explicitCardId)?.id);
                    ToastWithUndo(StudioText(ArtKeys.undockedToast, { pane: spec.label }));
                    if (isModal)
                    {
                        options.onClose?.();
                    }
                });
                tabBtn.append(tearBtn);
            }
            bar.append(tabBtn);
        }
        return bar;
    }

    function runLiveEditorAction(action)
    {
        liveEditorUpdate = true;
        try
        {
            action();
        }
        finally
        {
            liveEditorUpdate = false;
        }
    }

    function refreshEditor(rows)
    {
        syncActiveTransform = null;
        syncActiveOverlay = null;
        const isItems = isItemsMode();
        const entity = currentEntity();
        const overlayRows = rows.filter((row) => row.isOverlay);
        if (!compact && session.activeTab === tabs.layers)
        {
            session.activeTab = isItems ? EXTRA_TABS.overlays : tabs.controls;
        }
        if (isItems && session.activeTab !== EXTRA_TABS.overlays && session.activeTab !== tabs.assets && session.activeTab !== tabs.layers)
        {
            session.activeTab = EXTRA_TABS.overlays;
        }
        if (!compact && layersCol.parentElement !== body)
        {
            splitter.after(layersCol);
        }

        const iconSelected = !isItems && (session.activeTab === EXTRA_TABS.icons || isIconRailSelected(session.selectedLayerId));
        const overlayTabActive = session.activeTab === EXTRA_TABS.overlays;
        let selected = rows.find((row) => row.layerId === session.selectedLayerId);
        if (overlayTabActive && (!selected || !selected.isOverlay) && overlayRows.length)
        {
            selected = overlayRows.find((row) => row.matchesActive) || overlayRows[defaults.zero];
            session.selectedLayerId = selected.layerId;
            session.selectedIds = [selected.layerId];
        }
        const showAssetsTab = !iconSelected && Boolean(selected) && (!selected.isComponent || selected.supportsArt);
        if (!showAssetsTab && session.activeTab === tabs.assets)
        {
            session.activeTab = overlayTabActive ? EXTRA_TABS.overlays : tabs.controls;
        }

        const headerParts = [buildEditorTabs(rows, isItems, showAssetsTab)];
        if (compact && session.activeTab === tabs.controls)
        {
            const artAndCompRows = rows.filter((row) => !row.isOverlay);
            headerParts.push(BuildLayerStrip(artAndCompRows, session, selectLayer, null));
        }
        editorCol.replaceChildren(...headerParts);

        if (compact && session.activeTab === tabs.layers)
        {
            editorCol.append(layersCol);
            return;
        }

        if (iconSelected)
        {
            editorCol.append(BuildIconRailPanel(iconCtrl, session, () =>
            {
                session.lastEditDomain = domains.icons;
                refreshAll();
            }));
            return;
        }

        if (overlayTabActive)
        {
            if (compact)
            {
                const inlineOverlayList = El(DomTag.Div, classes.inlineOverlayList);
                inlineOverlayList.append(...buildOverlaySectionNodes(entity, isItems, overlayRows));
                editorCol.append(inlineOverlayList);
            }
            if (selected?.isOverlay)
            {
                const overlayPanel = BuildOverlayRulePanel(selected, {
                    live: (patch) => runLiveEditorAction(() =>
                    {
                        session.lastEditDomain = domains.studio;
                        PatchOverlayRule(selected.overlayIndex, patch, isItems, { live: true });
                        refreshCanvasAndTree();
                    }),
                    commit: () => runLiveEditorAction(() =>
                    {
                        CommitOverlayRuleEdit(isItems);
                        refreshCanvasAndTree();
                    }),
                    instant: (patch) =>
                    {
                        session.lastEditDomain = domains.studio;
                        PatchOverlayRule(selected.overlayIndex, patch, isItems);
                        refreshAll();
                    },
                    hoverPreview: (preview) => canvas.setTempPreview(preview),
                });
                syncActiveOverlay = overlayPanel.syncOverlayRule;
                editorCol.append(overlayPanel.node);
            }
            return;
        }

        if (!selected)
        {
            return;
        }

        if (session.activeTab === tabs.assets)
        {
            editorCol.append(BuildVisualAssetPicker({
                row: selected,
                state: session.picker,
                artVersion: session.artVersion,
                onHoverPreview: (preview) => canvas.setTempPreview(preview),
                onPickAsset: (assetId, assetLabel, thumbUrl) =>
                {
                    if (selected.isOverlay)
                    {
                        PatchOverlayRule(selected.overlayIndex, { assetId: assetId || '' }, isItems);
                    }
                    else if (entity)
                    {
                        ApplyCustomOrCatalogSource(entity.id, selected, assetId, assetLabel, thumbUrl);
                    }
                    refreshAll();
                },
                onApplyCustomSource: (source) =>
                {
                    if (selected.isOverlay)
                    {
                        PatchOverlayRule(selected.overlayIndex, { assetId: source || '' }, isItems);
                    }
                    else if (entity)
                    {
                        ApplyCustomOrCatalogSource(entity.id, selected, source, source);
                    }
                    refreshAll();
                },
                onUploadError: (error) =>
                {
                    ToastWithUndo(StudioText(ArtKeys.artSourceUploadFailed, {
                        reason: error?.message || StudioText(ArtKeys.none),
                    }));
                },
                onReloadArt: () =>
                {
                    session.artVersion = Date.now();
                    refreshAll();
                },
                onSwitchToControls: () =>
                {
                    session.activeTab = selected.isOverlay ? EXTRA_TABS.overlays : tabs.controls;
                    refreshAll();
                },
            }));
            return;
        }

        if (selected.isOverlay)
        {
            const overlayPanel = BuildOverlayRulePanel(selected, {
                live: (patch) => runLiveEditorAction(() =>
                {
                    session.lastEditDomain = domains.studio;
                    PatchOverlayRule(selected.overlayIndex, patch, isItems, { live: true });
                    refreshCanvasAndTree();
                }),
                commit: () => runLiveEditorAction(() =>
                {
                    CommitOverlayRuleEdit(isItems);
                    refreshCanvasAndTree();
                }),
                instant: (patch) =>
                {
                    session.lastEditDomain = domains.studio;
                    PatchOverlayRule(selected.overlayIndex, patch, isItems);
                    refreshAll();
                },
                hoverPreview: (preview) => canvas.setTempPreview(preview),
            });
            syncActiveOverlay = overlayPanel.syncOverlayRule;
            editorCol.append(overlayPanel.node);
            return;
        }

        // Card art layer or card component: inline Asset Quick-Bar right above Transform & Style!
        const inlineAssetBar = BuildInlineAssetBar({
            row: selected,
            onHoverPreview: (preview) => canvas.setTempPreview(preview),
            onPickAsset: (assetId, assetLabel, thumbUrl) =>
            {
                if (entity)
                {
                    ApplyCustomOrCatalogSource(entity.id, selected, assetId, assetLabel, thumbUrl);
                    refreshAll();
                }
            },
            onOpenAssetTab: () =>
            {
                session.activeTab = tabs.assets;
                refreshAll();
            },
        });
        if (inlineAssetBar)
        {
            editorCol.append(inlineAssetBar);
        }

        const activeGroup = entity ? GroupContaining(entity, selected.layerId) : null;
        const transformHandlers = {
            live: (patch) => runLiveEditorAction(() =>
            {
                applyRowTransform(selected.layerId, patch, { live: true });
                refreshCanvasAndTree();
            }),
            commit: () => runLiveEditorAction(() =>
            {
                commitRowTransform(selected.layerId);
                refreshCanvasAndTree();
            }),
            instant: (patch) =>
            {
                applyRowTransform(selected.layerId, patch);
                refreshAll();
            },
            hoverPreview: (preview) => canvas.setTempPreview(preview),
            redrawEditor: () => refreshAll(),
            align: (modeId) =>
            {
                if (!entity)
                {
                    return;
                }
                const ids = session.selectedIds.length > canvasCfg.stepPositive
                    ? session.selectedIds
                    : [selected.layerId];
                AlignArtSelection(entity.id, rows, ids, modeId, (r) => canvas.measureBox(r));
                refreshAll();
            },
            canGroup: session.selectedIds.length >= canvasCfg.halfDivisor,
            activeGroup,
            group: () =>
            {
                const created = entity && StudioEdits.artGroup(entity.id, session.selectedIds);
                if (created)
                {
                    ToastWithUndo(StudioText(ArtKeys.groupCreated, { count: session.selectedIds.length }));
                    refreshAll();
                }
            },
            ungroup: (groupId) =>
            {
                if (entity)
                {
                    StudioEdits.artUngroup(entity.id, groupId);
                    ToastWithUndo(StudioText(ArtKeys.groupRemoved));
                    refreshAll();
                }
            },
        };
        const transformPanel = BuildTransformsSection(selected, session, transformHandlers);
        syncActiveTransform = transformPanel.syncTransform;
        editorCol.append(transformPanel.node);
        if (selected.backgroundTint && entity)
        {
            editorCol.append(BuildTintSection(
                selected.backgroundTint,
                (value) => runLiveEditorAction(() =>
                {
                    StudioEdits.artBackgroundColor(entity.id, value, { live: true });
                    StudioEdits.artCommitTransform();
                    refreshCanvasAndTree();
                }),
                (value) => runLiveEditorAction(() =>
                {
                    StudioEdits.artBackgroundColor(entity.id, value, { live: true });
                    refreshCanvasAndTree();
                }),
            ));
        }
        editorCol.append(BuildAppearanceSection(selected, transformHandlers));
    }

    function refreshAll()
    {
        if (destroyed)
        {
            return;
        }
        if (shell.isConnected)
        {
            wasConnected = true;
        }
        else if (wasConnected)
        {
            return;
        }
        const rows = refreshCanvasAndTree();
        refreshEditor(rows);
    }

    function runUndo()
    {
        const preferIcons = (isIconRailSelected(session.selectedLayerId) || session.lastEditDomain === domains.icons)
            && iconCtrl.CanUndo();
        if (preferIcons && iconCtrl.Undo())
        {
            ToastWithUndo(StudioText(Keys.iconRailUndoDone));
            refreshAll();
            return;
        }
        if (studioState.undoStack.length)
        {
            UndoLast();
            return;
        }
        if (iconCtrl.CanUndo() && iconCtrl.Undo())
        {
            ToastWithUndo(StudioText(Keys.iconRailUndoDone));
            refreshAll();
        }
    }

    function runRedo()
    {
        const preferIcons = (isIconRailSelected(session.selectedLayerId) || session.lastEditDomain === domains.icons)
            && iconCtrl.CanRedo();
        if (preferIcons && iconCtrl.Redo())
        {
            ToastWithUndo(StudioText(Keys.iconRailRedoDone));
            refreshAll();
            return;
        }
        if (studioState.redoStack.length)
        {
            RedoLast();
            return;
        }
        if (iconCtrl.CanRedo() && iconCtrl.Redo())
        {
            ToastWithUndo(StudioText(Keys.iconRailRedoDone));
            refreshAll();
        }
    }

    async function runUnifiedSave()
    {
        saveBtn.disabled = true;
        try
        {
            await SaveDirtyOverlayRules();
            await iconCtrl.SaveIfDirty();
            if (EditedCards().length > defaults.zero)
            {
                await SaveStudioFiles();
            }
            ToastWithUndo(StudioText(Keys.savedAll));
        }
        catch (error)
        {
            ToastWithUndo(error?.message || String(error));
        }
        finally
        {
            saveBtn.disabled = false;
            refreshAll();
        }
    }

    cardsTargetBtn.addEventListener(DomEvent.Click, () =>
    {
        session.target = DesignTargets.cards;
        session.selectedLayerId = null;
        refreshAll();
    });
    itemsTargetBtn.addEventListener(DomEvent.Click, () =>
    {
        session.target = DesignTargets.items;
        session.selectedLayerId = null;
        refreshAll();
    });
    prevBtn.addEventListener(DomEvent.Click, () =>
    {
        explicitCardId = null;
        stepEntity(-1, isItemsMode(), currentEntity());
    });
    nextBtn.addEventListener(DomEvent.Click, () =>
    {
        explicitCardId = null;
        stepEntity(1, isItemsMode(), currentEntity());
    });
    entityBtn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        explicitCardId = null;
        openEntityPicker(entityBtn, isItemsMode(), currentEntity());
    });
    undoBtn.addEventListener(DomEvent.Click, runUndo);
    redoBtn.addEventListener(DomEvent.Click, runRedo);
    saveBtn.addEventListener(DomEvent.Click, runUnifiedSave);
    sampleToggleBtn.addEventListener(DomEvent.Click, () =>
    {
        session.showSampleCards = !session.showSampleCards;
        refreshAll();
    });
    copyStyleBtn.addEventListener(DomEvent.Click, () =>
    {
        const card = activeCard(explicitCardId);
        if (card && StudioEdits.artCopyStyle(card))
        {
            ToastWithUndo(StudioText(ArtKeys.styleCopied));
            refreshCanvasAndTree();
        }
    });
    pasteStyleBtn.addEventListener(DomEvent.Click, () =>
    {
        const card = activeCard(explicitCardId);
        if (card && StudioEdits.artPasteStyle(card.id))
        {
            ToastWithUndo(StudioText(ArtKeys.stylePasted));
            refreshAll();
        }
    });
    dockPanesBtn.addEventListener(DomEvent.Click, () =>
    {
        DockArtStudioToWorkspace(session, activeCard(explicitCardId)?.id);
        if (isModal)
        {
            options.onClose?.();
        }
    });
    expandBtn?.addEventListener(DomEvent.Click, () => options.onExpandModal?.(activeCard(explicitCardId), session.selectedLayerId));
    dockToTabBtn?.addEventListener(DomEvent.Click, () => options.onDockToTab?.());
    maxBtn?.addEventListener(DomEvent.Click, () =>
    {
        options.onToggleMaximize?.(maxBtn);
        requestAnimationFrame(() => canvas.fit());
    });
    closeBtn?.addEventListener(DomEvent.Click, () => options.onClose?.());

    resetLayerBtn.addEventListener(DomEvent.Click, () =>
    {
        const card = activeCard(explicitCardId);
        if (!card || !session.selectedLayerId)
        {
            return;
        }
        const compId = ComponentIdOf(session.selectedLayerId);
        if (compId)
        {
            StudioEdits.componentReset(card.id, compId);
        }
        else
        {
            StudioEdits.artLayerReset(card.id, session.selectedLayerId);
        }
        ToastWithUndo(StudioText(ArtKeys.resetLayerDone, { name: session.selectedLayerId }));
        refreshAll();
    });

    let resetArmedTimer = canvasCfg.zero;
    function disarmResetAll()
    {
        if (resetArmedTimer)
        {
            clearTimeout(resetArmedTimer);
            resetArmedTimer = canvasCfg.zero;
        }
        resetAllBtn.textContent = StudioText(ArtKeys.resetAll);
        resetAllBtn.classList.remove(artClasses.dangerArmed);
    }
    resetAllBtn.addEventListener(DomEvent.Click, () =>
    {
        const card = activeCard(explicitCardId);
        if (!card)
        {
            return;
        }
        if (!resetArmedTimer)
        {
            resetAllBtn.textContent = StudioText(ArtKeys.confirmResetAll);
            resetAllBtn.classList.add(artClasses.dangerArmed);
            resetArmedTimer = setTimeout(disarmResetAll, canvasCfg.confirmResetMs);
            return;
        }
        disarmResetAll();
        StudioEdits.artReset(card.id);
        ToastWithUndo(StudioText(ArtKeys.resetDone));
        refreshAll();
    });

    function syncCompactMode()
    {
        const width = shell.clientWidth;
        if (!width)
        {
            return;
        }
        const nextCompact = width <= splitterCfg.compactBreakpointPx;
        const nextNarrow = width <= defaults.narrowBreakpointPx;
        if (nextCompact === compact && nextNarrow === narrow)
        {
            return;
        }
        compact = nextCompact;
        narrow = nextNarrow;
        shell.classList.toggle(artClasses.modalCompact, compact);
        shell.classList.toggle(classes.narrowPane, narrow);
        refreshAll();
        requestAnimationFrame(() => canvas.fit());
    }

    let compactFrame = canvasCfg.zero;
    const shellObserver = globalThis.ResizeObserver
        ? new globalThis.ResizeObserver(() =>
        {
            if (compactFrame)
            {
                cancelAnimationFrame(compactFrame);
            }
            compactFrame = requestAnimationFrame(() =>
            {
                compactFrame = canvasCfg.zero;
                syncCompactMode();
            });
        })
        : null;
    shellObserver?.observe(shell);

    function onKey(event)
    {
        if (!shell.isConnected)
        {
            return;
        }
        const tag = event.target?.tagName;
        if (canvasCfg.editableTags.includes(tag))
        {
            return;
        }
        if (isModal && event.key === KeyName.Escape)
        {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (OpenMenuAnchor())
            {
                canvas.setTempPreview(null);
                CloseMenu();
                return;
            }
            options.onClose?.();
            return;
        }
        if (!isModal && !shell.contains(document.activeElement) && document.activeElement !== document.body)
        {
            return;
        }
        if (event.ctrlKey || event.metaKey)
        {
            const key = event.key.toLowerCase();
            if (key === canvasCfg.undoKey)
            {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (event.shiftKey)
                {
                    runRedo();
                }
                else
                {
                    runUndo();
                }
                return;
            }
            if (key === canvasCfg.redoKey)
            {
                event.preventDefault();
                event.stopImmediatePropagation();
                runRedo();
                return;
            }
        }
        const direction = canvasCfg.nudgeKeyDirections[event.key];
        if (!direction || !session.selectedLayerId || isIconRailSelected(session.selectedLayerId))
        {
            return;
        }
        const rows = allRowsForEntity(currentEntity(), isItemsMode());
        const row = rows.find((entry) => entry.layerId === session.selectedLayerId);
        if (!row || row.isLocked)
        {
            return;
        }
        const step = event.shiftKey ? canvasCfg.nudgeShiftPct : canvasCfg.nudgeStepPct;
        event.preventDefault();
        applyRowTransform(row.layerId, {
            x: (row.transform.x ?? artDefaults.x) + direction.x * step,
            y: (row.transform.y ?? artDefaults.y) + direction.y * step,
        });
        refreshAll();
    }

    function onPaste(event)
    {
        if (!shell.isConnected)
        {
            return;
        }
        const imgFile = ClipboardImageFile(event.clipboardData);
        if (!imgFile)
        {
            return;
        }
        event.preventDefault();
        applyUploadedImage(imgFile, null);
    }

    const stopEvents = [
        OnStudioEvent(StudioEventNames.historyStep, () => refreshAll()),
        OnStudioEvent(StudioEventNames.content, () =>
        {
            if (!liveEditorUpdate)
            {
                refreshAll();
            }
        }),
        iconCtrl.Subscribe(() => refreshAll()),
        OnInspectorChange(() =>
        {
            if (!isModal)
            {
                const kind = InspectedKind();
                if (kind === GalleryKind.Items)
                {
                    session.target = DesignTargets.items;
                }
                else if (kind === GalleryKind.Cards)
                {
                    session.target = DesignTargets.cards;
                }
                refreshAll();
            }
        }),
    ];
    document.addEventListener(DomEvent.KeyDown, onKey, true);
    document.addEventListener(DomEvent.Paste, onPaste);

    compact = shell.clientWidth > defaults.zero && shell.clientWidth <= splitterCfg.compactBreakpointPx;
    narrow = shell.clientWidth > defaults.zero && shell.clientWidth <= defaults.narrowBreakpointPx;
    shell.classList.toggle(artClasses.modalCompact, compact);
    shell.classList.toggle(classes.narrowPane, narrow);
    refreshAll();
    requestAnimationFrame(() =>
    {
        if (destroyed)
        {
            return;
        }
        if (shell.isConnected)
        {
            wasConnected = true;
        }
        syncCompactMode();
        canvas.fit();
    });

    return {
        refresh: refreshAll,
        focusSelection: ({ focus = null, layerId = null, target = null } = {}) =>
        {
            if (target)
            {
                session.target = target;
            }
            if (focus === domains.icons)
            {
                session.target = DesignTargets.cards;
                session.selectedLayerId = prefixes.iconRail;
                session.selectedIds = [prefixes.iconRail];
                session.activeTab = EXTRA_TABS.icons;
            }
            else if (layerId)
            {
                session.selectedLayerId = layerId;
                session.selectedIds = [layerId];
                if (session.activeTab === EXTRA_TABS.icons || session.activeTab === EXTRA_TABS.overlays)
                {
                    session.activeTab = tabs.controls;
                }
            }
            refreshAll();
        },
        destroy: () =>
        {
            destroyed = true;
            CloseArtColorPopover();
            disarmResetAll();
            stopEvents.forEach((stop) => stop?.());
            if (compactFrame)
            {
                cancelAnimationFrame(compactFrame);
            }
            shellObserver?.disconnect();
            canvas.destroy();
            document.removeEventListener(DomEvent.KeyDown, onKey, true);
            document.removeEventListener(DomEvent.Paste, onPaste);
        },
    };
}

/** Draws the unified Design Studio directly into the X:design center-well pane body. */
export function DrawDesignStudioPane(body)
{
    if (activePaneMount && activePaneMount.body !== body)
    {
        activePaneMount.api.destroy();
        activePaneMount = null;
    }
    if (activePaneMount && activePaneMount.body === body && body.firstElementChild)
    {
        activePaneMount.api.refresh();
        return;
    }
    const api = MountDesignStudio(body, {
        mode: modes.pane,
        onExpandModal: (card, layerId) =>
        {
            import('./artCustomizeModal.js').then(({ OpenArtCustomizeModal }) =>
            {
                OpenArtCustomizeModal(card, layerId);
            });
        },
    });
    activePaneMount = { body, api };
}

/** Opens and reveals the unified Design Studio tab (X:design) beside Properties. */
export function OpenDesignStudio({ focus = null, layerId = null, target = null } = {})
{
    if (target)
    {
        session.target = target;
    }
    if (focus === domains.icons)
    {
        session.target = DesignTargets.cards;
        session.selectedLayerId = prefixes.iconRail;
        session.selectedIds = [prefixes.iconRail];
        session.activeTab = EXTRA_TABS.icons;
    }
    else if (layerId)
    {
        if (!target)
        {
            session.target = DesignTargets.cards;
        }
        session.selectedLayerId = layerId;
        session.selectedIds = [layerId];
        if (session.activeTab === EXTRA_TABS.icons || session.activeTab === EXTRA_TABS.overlays)
        {
            session.activeTab = tabs.controls;
        }
    }
    RevealPane(DESIGN_PANE_ID);
    if (activePaneMount?.body?.isConnected)
    {
        activePaneMount.api.focusSelection({ focus, layerId, target });
    }
}
