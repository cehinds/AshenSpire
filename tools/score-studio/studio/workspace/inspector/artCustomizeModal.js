// Expanded Card Art Studio modal: orchestrates the live manipulation canvas (artCanvas.js),
// reorderable monochrome-SVG layer stack (artModalLayers.js), Transform/Appearance/Tint panels
// (artModalPanels.js), cross-category Asset Picker (artAssetPicker.js), and in-modal Undo/Redo.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CardComponentRows } from '../../cardComponentRows.js';
import { RedoLast, UndoLast } from '../../history.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { state as studioState } from '../../studioState.js';
import { DomEvent, KeyName } from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { KitFrame } from '../kit/kitHost.js';
import { CloseMenu, OpenMenuAnchor } from '../kit/menu.js';
import { BuildVisualAssetPicker } from './artAssetPicker.js';
import { CreateArtCanvas } from './artCanvas.js';
import {
    BindModalLayerReorder,
    BuildLayerItem,
    BuildLayerStrip,
} from './artModalLayers.js';
import {
    BuildAppearanceSection,
    BuildTintSection,
    BuildTransformsSection,
} from './artModalPanels.js';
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
import { ToastWithUndo } from './inspectorUi.js';
import { StudioEdits } from './studioEdits.js';
import { ArtRows } from './studioViewModel.js';

const { tags, studioSections } = inspector;
const { art } = studioSections;
const { modal: artModal, inputTypes } = art;
const {
    canvas: canvasCfg,
    classes,
    defaults,
    events,
    glyphs,
    splitter: splitterCfg,
    tabs,
    textKeys: Keys,
    units,
} = artStudio;

let activeBackdrop = null;

function liveCardOf(cardId, fallback)
{
    return studioState.cards.find((entry) => entry.id === cardId) ?? fallback;
}

function makeButton(className, label, title = '')
{
    const btn = El(tags.button, className, label);
    btn.type = inputTypes.button;
    if (title)
    {
        btn.title = title;
    }
    return btn;
}

/** Closes the Art Customization modal if it is currently open. */
export function CloseArtCustomizeModal()
{
    activeBackdrop?.remove();
    activeBackdrop = null;
}

/** Opens the expanded Card Art Studio modal for a card, optionally focusing one layer. */
export function OpenArtCustomizeModal(card, initialLayerId = null)
{
    CloseMenu();
    CloseArtCustomizeModal();

    const frame = KitFrame();
    if (!frame)
    {
        return;
    }

    const backdrop = El(tags.div, artModal.backdropClass);
    const box = El(tags.div, artModal.boxClass);
    box.setAttribute(kit.modal.roleAttribute, kit.modal.role);

    const header = El(tags.div, artModal.headerClass);
    const title = El(tags.span, '', StudioText(Keys.modalTitle, { name: card.name || card.id }));
    const headActions = El(tags.div, classes.headerActions);
    const undoBtn = makeButton(
        inspector.classes.toolButton,
        [glyphs.undo, StudioText(Keys.undo)].join(units.space),
        StudioText(Keys.undoTip),
    );
    const redoBtn = makeButton(
        inspector.classes.toolButton,
        [glyphs.redo, StudioText(Keys.redo)].join(units.space),
        StudioText(Keys.redoTip),
    );
    const copyStyleBtn = makeButton(
        inspector.classes.toolButton,
        StudioText(Keys.copyStyle),
        StudioText(Keys.copyStyleTip),
    );
    const pasteStyleBtn = makeButton(
        inspector.classes.toolButton,
        StudioText(Keys.pasteStyle),
        StudioText(Keys.pasteStyleTip),
    );
    const undockBtn = makeButton(
        inspector.classes.toolButton,
        [glyphs.undock, StudioText(Keys.undockBtn)].join(units.space),
        StudioText(Keys.undockTip),
    );
    const maxBtn = makeButton(
        inspector.classes.toolButton,
        glyphs.maximize,
        StudioText(Keys.maximizeTip),
    );
    const closeBtn = makeButton(inspector.classes.toolButton, kit.toast.closeGlyph);
    headActions.append(undoBtn, redoBtn, copyStyleBtn, pasteStyleBtn, undockBtn, maxBtn, closeBtn);
    header.append(title, headActions);

    const body = El(tags.div, artModal.bodyClass);
    const previewCol = El(tags.div, artModal.previewColClass);
    const previewActions = El(tags.div, artModal.previewActionsClass);
    const resetLayerBtn = makeButton(inspector.classes.toolButton, StudioText(Keys.resetLayer));
    const resetAllBtn = makeButton(inspector.classes.toolButton, StudioText(Keys.resetAll));
    previewActions.append(resetLayerBtn, resetAllBtn);

    const layersCol = El(tags.div, artModal.layersColClass);
    const layersHead = El(tags.div, classes.layersHead);
    const layersHeadBtns = El(tags.div, classes.inlineRow);
    const addLayerBtn = makeButton(
        inspector.classes.toolButton,
        [glyphs.add, StudioText(Keys.addLayer)].join(units.space),
        StudioText(Keys.addLayerTip),
    );
    const pasteLayerBtn = makeButton(
        inspector.classes.toolButton,
        StudioText(Keys.pasteLayer),
        StudioText(Keys.pasteLayerTip),
    );
    layersHeadBtns.append(addLayerBtn, pasteLayerBtn);
    layersHead.append(
        El(tags.div, artModal.panelHeadClass, StudioText(Keys.layersHead)),
        layersHeadBtns,
    );
    const layersList = El(tags.div, artModal.layersListClass);
    layersCol.append(layersHead, layersList);

    const editorCol = El(tags.div, artModal.editorColClass);
    const footer = El(tags.div, artModal.footerClass);
    const footerHint = El(tags.span, classes.footerHint, StudioText(Keys.footerHint));
    const footerActions = El(tags.div, classes.footerActions);
    const cancelBtn = makeButton(kit.modal.classes.button, StudioText(Keys.cancel));
    const doneBtn = makeButton(kit.modal.classes.primary, StudioText(Keys.done));
    footerActions.append(cancelBtn, doneBtn);
    footer.append(footerHint, footerActions);

    const modalState = {
        selectedLayerId: initialLayerId,
        selectedIds: initialLayerId ? [initialLayerId] : [],
        soloLayerId: null,
        activeTab: tabs.controls,
        tabOrder: [tabs.layers, tabs.controls, tabs.assets],
        compact: false,
        splitScale: false,
        artVersion: canvasCfg.zero,
        collapsedParents: new Set(),
        picker: {
            query: '',
            category: artStudio.assetCategories[canvasCfg.zero],
            limit: artStudio.pickerPageSize,
        },
    };
    let syncActiveTransform = null;

    function currentCard()
    {
        return liveCardOf(card.id, card);
    }

    const initialArtSnapshot = currentCard().art === undefined
        ? undefined
        : structuredClone(currentCard().art);
    const initialArtKey = JSON.stringify(initialArtSnapshot);

    async function requestArtReload(fetchPacks, triggerBtn = null)
    {
        const previousText = triggerBtn?.textContent;
        if (triggerBtn)
        {
            triggerBtn.disabled = true;
            if (fetchPacks)
            {
                triggerBtn.textContent = StudioText(Keys.fetchingArt);
            }
        }
        try
        {
            const response = await fetch(canvasCfg.reloadEndpoint, {
                method: canvasCfg.httpPost,
                headers: {
                    [canvasCfg.contentTypeHeader]: canvasCfg.jsonContentType,
                },
                body: JSON.stringify({ fetch: fetchPacks }),
            });
            const payload = await response.json();
            if (!response.ok || !payload?.ok)
            {
                ToastWithUndo(StudioText(Keys.artFetchFailed, {
                    reason: payload?.error || String(response.status),
                }));
                return;
            }
            modalState.artVersion = Date.now();
            refreshAll();
            if (fetchPacks)
            {
                ToastWithUndo(StudioText(Keys.artFetched));
            }
            else if (payload.available)
            {
                ToastWithUndo(StudioText(Keys.artReloaded));
            }
            else
            {
                ToastWithUndo(StudioText(Keys.artStillMissing));
            }
        }
        catch (error)
        {
            modalState.artVersion = Date.now();
            refreshAll();
            if (fetchPacks)
            {
                ToastWithUndo(StudioText(Keys.artFetchFailed, {
                    reason: error?.message || StudioText(Keys.none),
                }));
            }
            else
            {
                ToastWithUndo(StudioText(Keys.artReloaded));
            }
        }
        finally
        {
            if (triggerBtn)
            {
                triggerBtn.disabled = false;
                if (previousText !== undefined)
                {
                    triggerBtn.textContent = previousText;
                }
            }
        }
    }

    function applyLayerTransform(layerId, patch, options)
    {
        const ids = modalState.selectedIds.length > canvasCfg.stepPositive
            && modalState.selectedIds.includes(layerId)
            ? modalState.selectedIds
            : [layerId];
        if (ids.length === canvasCfg.stepPositive)
        {
            ApplyRowTransform(card.id, layerId, patch, options);
            return;
        }
        const rows = AllArtAndComponentRows(currentCard());
        const primary = rows.find((entry) => entry.layerId === layerId);
        const dx = patch.x !== undefined && primary ? patch.x - (primary.transform.x ?? defaults.x) : canvasCfg.zero;
        const dy = patch.y !== undefined && primary ? patch.y - (primary.transform.y ?? defaults.y) : canvasCfg.zero;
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
                    ...(patch.x !== undefined ? { x: (row.transform.x ?? defaults.x) + dx } : {}),
                    ...(patch.y !== undefined ? { y: (row.transform.y ?? defaults.y) + dy } : {}),
                };
            const compId = ComponentIdOf(id);
            if (compId)
            {
                compPatches.push({ componentId: compId, patch: nextPatch });
            }
            else
            {
                StudioEdits.artTransform(card.id, id, nextPatch, options);
            }
        }
        if (compPatches.length)
        {
            StudioEdits.componentBatchTransform(card.id, compPatches, options);
        }
    }

    function commitLayerTransform(layerId)
    {
        CommitRowTransform(layerId);
    }

    async function applyUploadedImage(file, offset = null)
    {
        try
        {
            const saved = await UploadArtFile(file);
            if (!saved)
            {
                return;
            }
            const rows = AllArtAndComponentRows(currentCard());
            const active = rows.find((entry) => entry.layerId === modalState.selectedLayerId);
            if (!offset && active && (!active.isComponent || active.supportsArt))
            {
                ApplyCustomOrCatalogSource(card.id, active, saved, saved);
                refreshAll();
                return;
            }
            const created = StudioEdits.artAddLayer(card.id, saved, offset);
            if (created)
            {
                modalState.selectedLayerId = created;
                modalState.selectedIds = [created];
                ToastWithUndo(StudioText(Keys.layerAdded));
                refreshAll();
            }
        }
        catch (error)
        {
            ToastWithUndo(StudioText(Keys.artSourceUploadFailed, {
                reason: error?.message || StudioText(Keys.none),
            }));
        }
    }

    const canvas = CreateArtCanvas({
        onSelectLayer: (layerId, opts) =>
        {
            selectLayer(layerId, opts);
        },
        onReloadArt: () => requestArtReload(false),
        onClickFrameComponent: (component) =>
        {
            ToastWithUndo(StudioText(Keys.frameComponentNotice, { component }));
        },
        onLiveTransform: (layerId, patch) =>
        {
            applyLayerTransform(layerId, patch, { live: true });
            const rows = refreshCanvasAndLayers();
            const active = rows.find((entry) => entry.layerId === modalState.selectedLayerId);
            if (active)
            {
                syncActiveTransform?.(active.transform);
            }
        },
        onCommitTransform: () =>
        {
            commitLayerTransform(modalState.selectedLayerId);
            refreshAll();
        },
        onDropAsset: (assetId, offset) =>
        {
            const created = StudioEdits.artAddLayer(card.id, assetId, offset);
            if (created)
            {
                modalState.selectedLayerId = created;
                modalState.selectedIds = [created];
                ToastWithUndo(StudioText(Keys.layerAdded));
                refreshAll();
            }
        },
        onDropFile: (file, offset) => applyUploadedImage(file, offset),
    });

    const splitter = El(tags.div, classes.splitter);
    splitter.title = StudioText(Keys.resizeTip);
    splitter.addEventListener(kit.events.pointerDown, (event) =>
    {
        event.preventDefault();
        splitter.classList.add(classes.splitterDragging);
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
            splitter.classList.remove(classes.splitterDragging);
            window.removeEventListener(kit.events.pointerMove, onMove);
            window.removeEventListener(kit.events.pointerUp, onUp);
        }

        window.addEventListener(kit.events.pointerMove, onMove);
        window.addEventListener(kit.events.pointerUp, onUp);
    });

    undockBtn.addEventListener(DomEvent.Click, () =>
    {
        DockArtStudioToWorkspace(modalState, card.id);
        close();
    });

    maxBtn.addEventListener(DomEvent.Click, () =>
    {
        const maxed = box.classList.toggle(classes.modalMaximized);
        maxBtn.textContent = maxed
            ? glyphs.restore
            : glyphs.maximize;
        requestAnimationFrame(() => canvas.fit());
    });

    previewCol.append(canvas.node, previewActions);
    body.append(previewCol, splitter, layersCol, editorCol);
    box.append(header, body, footer);
    backdrop.append(box);
    frame.append(backdrop);
    activeBackdrop = backdrop;

    BindModalLayerReorder(layersList, (topFirstIds) =>
    {
        StudioEdits.artOrder(card.id, topFirstIds);
        refreshAll();
    });

    function syncClipboardButtons()
    {
        undoBtn.disabled = !studioState.undoStack.length;
        redoBtn.disabled = !studioState.redoStack.length;
        pasteStyleBtn.disabled = !StudioEdits.artHasCopiedStyle();
        pasteLayerBtn.disabled = !StudioEdits.artHasCopiedLayer();
    }

    function selectLayer(layerId, { shiftKey = false } = {})
    {
        const latest = currentCard();
        const rows = AllArtAndComponentRows(latest);
        const pickedRow = rows.find((entry) => entry.layerId === layerId);
        const isComp = Boolean(ComponentIdOf(layerId));
        if (shiftKey)
        {
            const set = new Set(modalState.selectedIds);
            if (modalState.selectedLayerId)
            {
                set.add(modalState.selectedLayerId);
            }
            if (set.has(layerId))
            {
                set.delete(layerId);
            }
            else
            {
                set.add(layerId);
            }
            modalState.selectedIds = [...set];
            modalState.selectedLayerId = layerId;
            refreshAll();
            return;
        }
        const group = GroupContaining(latest, layerId);
        const nextIds = group ? [...group.members] : [layerId];
        if (
            modalState.selectedLayerId === layerId
            && modalState.selectedIds.length === nextIds.length
        )
        {
            if (isComp && !pickedRow?.supportsArt && modalState.activeTab === tabs.assets)
            {
                modalState.activeTab = tabs.controls;
                refreshAll();
            }
            return;
        }
        modalState.selectedLayerId = layerId;
        modalState.selectedIds = nextIds;
        modalState.splitScale = false;
        if (isComp && !pickedRow?.supportsArt && modalState.activeTab === tabs.assets)
        {
            modalState.activeTab = tabs.controls;
        }
        refreshAll();
    }

    function allRowsOf(latest)
    {
        return AllArtAndComponentRows(latest);
    }

    function refreshCanvasAndLayers()
    {
        const latest = currentCard();
        const artRows = ArtRows(latest);
        const componentRows = CardComponentRows(latest);
        const rows = [...artRows, ...componentRows];
        if (!rows.some((row) => row.layerId === modalState.selectedLayerId))
        {
            modalState.selectedLayerId = rows[canvasCfg.zero]?.layerId ?? null;
            modalState.selectedIds = modalState.selectedLayerId ? [modalState.selectedLayerId] : [];
        }
        canvas.update(
            latest,
            rows,
            modalState.selectedLayerId,
            modalState.artVersion,
            modalState.selectedIds,
        );
        syncClipboardButtons();
        const rowActions = {
            select: selectLayer,
            hover: (layerId) => canvas.setHoveredLayer(layerId),
            groupOf: (layerId) => GroupContaining(latest, layerId),
            toggleParent: (parentId) =>
            {
                if (modalState.collapsedParents.has(parentId))
                {
                    modalState.collapsedParents.delete(parentId);
                }
                else
                {
                    modalState.collapsedParents.add(parentId);
                }
                refreshCanvasAndLayers();
            },
            toggleSolo: (layerId) =>
            {
                modalState.soloLayerId = modalState.soloLayerId === layerId
                    ? null
                    : layerId;
                canvas.setSoloLayer(modalState.soloLayerId);
                refreshCanvasAndLayers();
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
                refreshAll();
            },
            step: (rowItem, step) =>
            {
                if (StudioEdits.artStep(card.id, rowItem.layerId, step))
                {
                    refreshAll();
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
                refreshAll();
            },
            duplicate: (rowItem) =>
            {
                const created = StudioEdits.artDuplicateLayer(card.id, rowItem.layerId);
                if (created)
                {
                    modalState.selectedLayerId = created;
                    modalState.selectedIds = [created];
                    ToastWithUndo(StudioText(Keys.layerDuplicated, { name: rowItem.label }));
                    refreshAll();
                }
            },
            copy: (rowItem) =>
            {
                if (StudioEdits.artCopyLayer(latest, rowItem.layerId))
                {
                    ToastWithUndo(StudioText(Keys.layerCopied, { name: rowItem.label }));
                    syncClipboardButtons();
                }
            },
            rename: (rowItem, nextName) =>
            {
                if (StudioEdits.artRenameLayer(card.id, rowItem.layerId, nextName))
                {
                    ToastWithUndo(StudioText(Keys.layerRenamed, { name: nextName }));
                    refreshAll();
                }
            },
            remove: (rowItem) =>
            {
                StudioEdits.artRemoveLayer(card.id, rowItem.layerId);
                ToastWithUndo(StudioText(Keys.layerDeleted, { name: rowItem.label }));
                refreshAll();
            },
            replaceAsset: (layerId, assetId) =>
            {
                StudioEdits.artAsset(card.id, layerId, assetId);
                refreshAll();
            },
        };
        const visibleComponents = componentRows.filter((row) =>
            !row.parentId || !modalState.collapsedParents.has(row.parentId));
        const nodes = artRows.map((row) => BuildLayerItem(row, modalState, rowActions));
        if (visibleComponents.length)
        {
            nodes.push(
                El(tags.div, classes.componentsHead, StudioText(Keys.componentsHead)),
                ...visibleComponents.map((row) => BuildLayerItem(row, modalState, rowActions)),
            );
        }
        layersList.replaceChildren(...nodes);
        return rows;
    }

    function buildEditorTabs()
    {
        const bar = El(tags.div, classes.tabBar);
        const tabMap = {
            [tabs.layers]: {
                id: tabs.layers,
                cls: classes.layersTabBtn,
                label: StudioText(Keys.tabLayers),
                paneId: canvasCfg.workspacePanes.layers,
            },
            [tabs.controls]: {
                id: tabs.controls,
                cls: classes.tabBtn,
                label: StudioText(Keys.tabControls),
                paneId: canvasCfg.workspacePanes.controls,
            },
            [tabs.assets]: {
                id: tabs.assets,
                cls: classes.tabBtn,
                label: StudioText(Keys.tabAssets),
                paneId: canvasCfg.workspacePanes.assets,
            },
        };
        let draggedTabId = null;
        for (const tabId of modalState.tabOrder)
        {
            const spec = tabMap[tabId];
            if (!spec)
            {
                continue;
            }
            const tabBtn = makeButton(
                [spec.cls, classes.tabDraggable].join(kit.classSeparator),
                spec.label,
                StudioText(Keys.undockTabTip),
            );
            tabBtn.draggable = true;
            tabBtn.classList.toggle(classes.tabActive, modalState.activeTab === spec.id);
            tabBtn.addEventListener(DomEvent.Click, () =>
            {
                modalState.activeTab = spec.id;
                refreshAll();
            });
            tabBtn.addEventListener(events.dragStart, (event) =>
            {
                draggedTabId = spec.id;
                event.dataTransfer?.setData(canvasCfg.dragTextMime, spec.id);
            });
            tabBtn.addEventListener(events.dragOver, (event) =>
            {
                if (!draggedTabId || draggedTabId === spec.id)
                {
                    return;
                }
                event.preventDefault();
                tabBtn.classList.add(classes.tabDropTarget);
            });
            tabBtn.addEventListener(events.dragLeave, () =>
                tabBtn.classList.remove(classes.tabDropTarget));
            tabBtn.addEventListener(events.drop, (event) =>
            {
                event.preventDefault();
                tabBtn.classList.remove(classes.tabDropTarget);
                if (!draggedTabId || draggedTabId === spec.id)
                {
                    return;
                }
                const next = modalState.tabOrder.filter((id) => id !== draggedTabId);
                const targetIdx = next.indexOf(spec.id);
                next.splice(targetIdx, canvasCfg.zero, draggedTabId);
                modalState.tabOrder = next;
                draggedTabId = null;
                refreshAll();
            });
            tabBtn.addEventListener(kit.events.pointerDown, (event) =>
            {
                const barRect = bar.getBoundingClientRect();
                const onUp = (upEvent) =>
                {
                    window.removeEventListener(kit.events.pointerUp, onUp);
                    const distOut = Math.max(
                        barRect.top - upEvent.clientY,
                        upEvent.clientY - barRect.bottom,
                        barRect.left - upEvent.clientX,
                        upEvent.clientX - barRect.right,
                    );
                    if (distOut > canvasCfg.tabTearOffDistancePx)
                    {
                        TearOffArtStudioPane(spec.paneId, modalState, card.id);
                        ToastWithUndo(StudioText(Keys.undockedToast, { pane: spec.label }));
                        close();
                    }
                };
                if (event.shiftKey)
                {
                    window.addEventListener(kit.events.pointerUp, onUp);
                }
            });
            const tearBtn = El(tags.span, classes.tabUndockBtn, glyphs.undock);
            tearBtn.title = StudioText(Keys.undockTip);
            tearBtn.addEventListener(DomEvent.Click, (event) =>
            {
                event.stopPropagation();
                TearOffArtStudioPane(spec.paneId, modalState, card.id);
                ToastWithUndo(StudioText(Keys.undockedToast, { pane: spec.label }));
                close();
            });
            tabBtn.append(tearBtn);
            bar.append(tabBtn);
        }
        return bar;
    }

    function refreshEditor(rows)
    {
        syncActiveTransform = null;
        const selected = rows.find((row) => row.layerId === modalState.selectedLayerId);
        if (!modalState.compact && modalState.activeTab === tabs.layers)
        {
            modalState.activeTab = tabs.controls;
        }
        if (!modalState.compact && layersCol.parentElement !== body)
        {
            splitter.after(layersCol);
        }
        editorCol.replaceChildren(
            BuildLayerStrip(rows, modalState, selectLayer, () => addLayerBtn.click()),
            buildEditorTabs(),
        );
        if (modalState.compact && modalState.activeTab === tabs.layers)
        {
            editorCol.append(layersCol);
            return;
        }
        if (!selected)
        {
            return;
        }
        if (modalState.activeTab === tabs.assets)
        {
            editorCol.append(BuildVisualAssetPicker({
                row: selected,
                state: modalState.picker,
                artVersion: modalState.artVersion,
                onHoverPreview: (preview) => canvas.setTempPreview(preview),
                onPickAsset: (assetId, assetLabel, thumbUrl) =>
                {
                    ApplyCustomOrCatalogSource(card.id, selected, assetId, assetLabel, thumbUrl);
                    refreshAll();
                },
                onApplyCustomSource: (source) =>
                {
                    ApplyCustomOrCatalogSource(card.id, selected, source, source);
                    refreshAll();
                },
                onUploadError: (error) =>
                {
                    ToastWithUndo(StudioText(Keys.artSourceUploadFailed, {
                        reason: error?.message || StudioText(Keys.none),
                    }));
                },
                onReloadArt: (btn) => requestArtReload(false, btn),
                onFetchArt: (btn) => requestArtReload(true, btn),
                onSwitchToControls: () =>
                {
                    modalState.activeTab = tabs.controls;
                    refreshAll();
                },
            }));
            return;
        }
        const activeGroup = GroupContaining(currentCard(), selected.layerId);
        const transformHandlers = {
            live: (patch) =>
            {
                applyLayerTransform(selected.layerId, patch, { live: true });
                refreshCanvasAndLayers();
            },
            commit: () =>
            {
                commitLayerTransform(selected.layerId);
                refreshCanvasAndLayers();
            },
            instant: (patch) =>
            {
                applyLayerTransform(selected.layerId, patch);
                refreshAll();
            },
            hoverPreview: (preview) => canvas.setTempPreview(preview),
            redrawEditor: () => refreshAll(),
            align: (modeId) =>
            {
                const ids = modalState.selectedIds.length > canvasCfg.stepPositive
                    ? modalState.selectedIds
                    : [selected.layerId];
                AlignArtSelection(card.id, rows, ids, modeId, (r) => canvas.measureBox(r));
                refreshAll();
            },
            canGroup: modalState.selectedIds.length >= canvasCfg.halfDivisor,
            activeGroup,
            group: () =>
            {
                const created = StudioEdits.artGroup(card.id, modalState.selectedIds);
                if (created)
                {
                    ToastWithUndo(StudioText(Keys.groupCreated, {
                        count: modalState.selectedIds.length,
                    }));
                    refreshAll();
                }
            },
            ungroup: (groupId) =>
            {
                StudioEdits.artUngroup(card.id, groupId);
                ToastWithUndo(StudioText(Keys.groupRemoved));
                refreshAll();
            },
        };
        const transformPanel = BuildTransformsSection(selected, modalState, transformHandlers);
        syncActiveTransform = transformPanel.syncTransform;
        editorCol.append(transformPanel.node);
        if (selected.backgroundTint)
        {
            editorCol.append(BuildTintSection(selected.backgroundTint, (value) =>
            {
                StudioEdits.artBackgroundColor(card.id, value);
                refreshAll();
            }));
        }
        editorCol.append(BuildAppearanceSection(selected, transformHandlers));
    }

    function refreshAll()
    {
        const rows = refreshCanvasAndLayers();
        refreshEditor(rows);
    }

    addLayerBtn.addEventListener(DomEvent.Click, () =>
    {
        const created = StudioEdits.artAddLayer(card.id, null);
        if (created)
        {
            modalState.selectedLayerId = created;
            modalState.activeTab = tabs.assets;
            ToastWithUndo(StudioText(Keys.layerAdded));
            refreshAll();
        }
    });
    pasteLayerBtn.addEventListener(DomEvent.Click, () =>
    {
        const created = StudioEdits.artPasteLayer(card.id);
        if (created)
        {
            modalState.selectedLayerId = created;
            ToastWithUndo(StudioText(Keys.layerPasted));
            refreshAll();
        }
    });
    copyStyleBtn.addEventListener(DomEvent.Click, () =>
    {
        if (StudioEdits.artCopyStyle(currentCard()))
        {
            ToastWithUndo(StudioText(Keys.styleCopied));
            syncClipboardButtons();
        }
    });
    pasteStyleBtn.addEventListener(DomEvent.Click, () =>
    {
        if (StudioEdits.artPasteStyle(card.id))
        {
            ToastWithUndo(StudioText(Keys.stylePasted));
            refreshAll();
        }
    });
    resetLayerBtn.addEventListener(DomEvent.Click, () =>
    {
        if (!modalState.selectedLayerId)
        {
            return;
        }
        const activeRow = allRowsOf(currentCard()).find((entry) =>
            entry.layerId === modalState.selectedLayerId);
        const compId = ComponentIdOf(modalState.selectedLayerId);
        if (compId)
        {
            StudioEdits.componentReset(card.id, compId);
        }
        else
        {
            StudioEdits.artLayerReset(card.id, modalState.selectedLayerId);
        }
        ToastWithUndo(StudioText(Keys.resetLayerDone, {
            name: activeRow?.label || modalState.selectedLayerId,
        }));
        refreshAll();
    });
    undoBtn.addEventListener(DomEvent.Click, () => UndoLast());
    redoBtn.addEventListener(DomEvent.Click, () => RedoLast());

    let resetArmedTimer = canvasCfg.zero;

    function disarmResetAll()
    {
        if (resetArmedTimer)
        {
            clearTimeout(resetArmedTimer);
            resetArmedTimer = canvasCfg.zero;
        }
        resetAllBtn.textContent = StudioText(Keys.resetAll);
        resetAllBtn.classList.remove(classes.dangerArmed);
    }

    resetAllBtn.addEventListener(DomEvent.Click, () =>
    {
        if (!resetArmedTimer)
        {
            resetAllBtn.textContent = StudioText(Keys.confirmResetAll);
            resetAllBtn.classList.add(classes.dangerArmed);
            resetArmedTimer = setTimeout(disarmResetAll, canvasCfg.confirmResetMs);
            return;
        }
        disarmResetAll();
        StudioEdits.artReset(card.id);
        ToastWithUndo(StudioText(Keys.resetDone));
        refreshAll();
    });

    const stopHistory = OnStudioEvent(StudioEventNames.historyStep, () =>
    {
        if (backdrop.isConnected)
        {
            refreshAll();
        }
    });

    let compactFrame = canvasCfg.zero;

    function syncCompactMode()
    {
        const width = box.clientWidth;
        if (!width)
        {
            return;
        }
        const nextCompact = width <= splitterCfg.compactBreakpointPx;
        if (nextCompact === modalState.compact)
        {
            return;
        }
        modalState.compact = nextCompact;
        box.classList.toggle(classes.modalCompact, nextCompact);
        refreshAll();
    }

    const boxObserver = globalThis.ResizeObserver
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
    boxObserver?.observe(box);

    function close()
    {
        disarmResetAll();
        stopHistory();
        if (compactFrame)
        {
            cancelAnimationFrame(compactFrame);
            compactFrame = canvasCfg.zero;
        }
        boxObserver?.disconnect();
        canvas.destroy();
        document.removeEventListener(DomEvent.KeyDown, onKey, true);
        document.removeEventListener(events.paste, onPaste);
        CloseArtCustomizeModal();
    }

    function cancelAndClose()
    {
        if (JSON.stringify(currentCard().art) !== initialArtKey)
        {
            StudioEdits.artRestore(card.id, initialArtSnapshot);
            ToastWithUndo(StudioText(Keys.cancelDone));
        }
        close();
    }

    function onKey(event)
    {
        const tag = event.target?.tagName;
        if (event.key === KeyName.Escape)
        {
            if (canvasCfg.editableTags.includes(tag))
            {
                return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            if (OpenMenuAnchor())
            {
                canvas.setTempPreview(null);
                CloseMenu();
                return;
            }
            close();
            return;
        }
        if (canvasCfg.editableTags.includes(tag))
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
                    RedoLast();
                }
                else
                {
                    UndoLast();
                }
                return;
            }
            if (key === canvasCfg.redoKey)
            {
                event.preventDefault();
                event.stopImmediatePropagation();
                RedoLast();
                return;
            }
            if (key === canvasCfg.groupKey)
            {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (event.shiftKey)
                {
                    const grp = GroupContaining(currentCard(), modalState.selectedLayerId);
                    if (grp)
                    {
                        StudioEdits.artUngroup(card.id, grp.id);
                        ToastWithUndo(StudioText(Keys.groupRemoved));
                        refreshAll();
                    }
                }
                else if (modalState.selectedIds.length >= canvasCfg.halfDivisor)
                {
                    const created = StudioEdits.artGroup(card.id, modalState.selectedIds);
                    if (created)
                    {
                        ToastWithUndo(StudioText(Keys.groupCreated, {
                            count: modalState.selectedIds.length,
                        }));
                        refreshAll();
                    }
                }
                return;
            }
        }
        const direction = canvasCfg.nudgeKeyDirections[event.key];
        if (!direction || !modalState.selectedLayerId)
        {
            return;
        }
        const step = event.shiftKey
            ? canvasCfg.nudgeShiftPct
            : canvasCfg.nudgeStepPct;
        const row = allRowsOf(currentCard()).find((entry) =>
            entry.layerId === modalState.selectedLayerId);
        if (!row || row.isLocked)
        {
            return;
        }
        event.preventDefault();
        applyLayerTransform(row.layerId, {
            x: (row.transform.x ?? defaults.x) + direction.x * step,
            y: (row.transform.y ?? defaults.y) + direction.y * step,
        });
        refreshAll();
    }

    closeBtn.addEventListener(DomEvent.Click, close);
    cancelBtn.addEventListener(DomEvent.Click, cancelAndClose);
    doneBtn.addEventListener(DomEvent.Click, close);
    backdrop.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.target === backdrop)
        {
            close();
        }
    });
    function onPaste(event)
    {
        const imgFile = ClipboardImageFile(event.clipboardData);
        if (!imgFile)
        {
            return;
        }
        event.preventDefault();
        applyUploadedImage(imgFile, null);
    }

    document.addEventListener(DomEvent.KeyDown, onKey, true);
    document.addEventListener(events.paste, onPaste);
    modalState.compact = box.clientWidth <= splitterCfg.compactBreakpointPx;
    box.classList.toggle(classes.modalCompact, modalState.compact);
    refreshAll();
    requestAnimationFrame(() => canvas.fit());
}
