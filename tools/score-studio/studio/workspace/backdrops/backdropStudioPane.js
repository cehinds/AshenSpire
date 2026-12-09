// Unity-style 3-column Combat Backdrop, Viewport Mask, Looping Layer & Map Seat/Node-Tag Studio
// V2 pane (X:backdrops):
// - Toolbar: Scene picker, Viewport presets, Split Playtest, A/B Stock Compare, Undo/Redo,
//   clickable Unsaved Diff modal, Play/Pause Loop, Reset Scene, View JSON, Save JSON, Test Live.
// - Left: Unity Layer Stack with art thumbnails, Eye/Solo(S)/Lock, drag-reorder & asset/image drop.
// - Center: Stage Tool bar (Camera Crop / Move Layer, Fighter/HUD Safe Zones, Multi-Aspect,
//   50% Seam Check, Parallax Pan Scrub), 4-corner resize & Move Layer <canvas>, Camera limits,
//   and Multi-Tag + Extra-Layer Rules Editor with live weighted % Node Simulator.
// - Right: Selected Layer Inspector, Pre-Save Contract Check, Code links, and Live Backdrop JSON.
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { OpenCodeLocation } from '../character/characterCodeNav.js';
import { UploadCharacterArt } from '../character/characterArtUpload.js';
import {
    ReadImageFileAsDataUrl,
    SearchablePicker,
} from '../character/characterUiHelpers.js';
import {
    AllBackdropAssets,
    AllBackdropScenes,
    FilterBackdropAssets,
} from './backdropCatalogModel.js';
import {
    ActiveBackdropScene,
    BackdropStudioDiff,
    BackdropStudioState,
    BackdropStudioValidationIssues,
    CanRedoBackdropStudio,
    CanUndoBackdropStudio,
    CurrentBackdropOverrideTable,
    MutateBackdropScene,
    PatchBackdropUi,
    PushBackdropLive,
    RedoBackdropStudio,
    ResetBackdropScene,
    SaveBackdropOverridesToDisk,
    SelectBackdropScene,
    SplitBackdropStudioBesidePlaytest,
    SubscribeBackdropStudio,
    TestBackdropInCombat,
    ToggleSoloBackdropLayer,
    UndoBackdropStudio,
} from './backdropStudioStore.js';
import { CreateBackdropStageCanvas } from './backdropStudioStage.js';
import { BuildBackdropRulesBlock } from './backdropStudioRules.js';
import config from './backdropStudioConfig.json' with { type: 'json' };
import textKeys from './backdropStudioTextKeys.json' with { type: 'json' };

const {
    codeFiles,
    tools: toolIds,
    defaults,
    stacks,
    stackIds,
    motionModes,
    motionIds,
    layerRoles,
    viewportPresets,
    limits,
    shortcuts,
    diff: diffCfg,
    dragMime,
    attributes,
    classes,
    glyphs,
    separators,
    strings,
} = config;
const {
    toolbar: tbKeys,
    layers: lKeys,
    stage: stKeys,
    inspector: iKeys,
    diffModal: dKeys,
} = textKeys;

const ZERO = defaults.zero;
const ONE = defaults.one;

let hostBody = null;
let subscribed = false;
let activeStage = null;
let cachedScenes = null;
let cachedAssets = null;

function textOf(subKey, tokens)
{
    return StudioText([config.textPrefix, subKey].join(separators.dot), tokens);
}

function scenesOf()
{
    cachedScenes ??= AllBackdropScenes();
    return cachedScenes;
}

function assetsOf()
{
    cachedAssets ??= AllBackdropAssets();
    return cachedAssets;
}

function btn(label, className, onClick, title = strings.empty)
{
    const node = El(DomTag.Button, className, label);
    node.type = InputType.button;
    if (title)
    {
        node.title = title;
    }
    node.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick(event);
    });
    return node;
}

function buildRangeControl(labelText, value, min, max, step, onChange)
{
    const wrap = El(DomTag.Div, classes.field);
    const row = El(DomTag.Div, classes.rangeRow);
    const slider = El(DomTag.Input, strings.empty);
    slider.type = InputType.range;
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(value);
    const num = El(DomTag.Input, classes.input);
    num.type = InputType.number;
    num.min = String(min);
    num.max = String(max);
    num.step = String(step);
    num.value = String(value);
    num.setAttribute(DomAttr.ariaLabel, labelText);
    const commit = (raw) =>
    {
        const parsed = Number(raw);
        if (Number.isFinite(parsed))
        {
            onChange(Math.max(min, Math.min(max, parsed)));
        }
    };
    slider.addEventListener(DomEvent.Input, () => commit(slider.value));
    num.addEventListener(DomEvent.Change, () => commit(num.value));
    row.append(slider, num);
    wrap.append(El(DomTag.Label, classes.fieldLabel, labelText), row);
    return wrap;
}

function openDiffDialog(sceneId)
{
    const rows = BackdropStudioDiff();
    const dlg = El(DomTag.Dialog, classes.diffDialog);
    const head = El(DomTag.Div, classes.panelHead);
    head.append(
        El(DomTag.Span, classes.panelTitle, textOf(dKeys.title)),
        btn(textOf(dKeys.close), classes.btn, () =>
        {
            dlg.close();
            dlg.remove();
        }),
    );
    const list = El(DomTag.Div, classes.diffList);
    if (!rows.length)
    {
        list.append(El(DomTag.Div, classes.muted, textOf(dKeys.empty)));
    }
    else
    {
        for (const row of rows)
        {
            const line = El(DomTag.Div, classes.diffRow);
            line.classList.toggle(classes.diffAdded, row.kind === diffCfg.added);
            line.classList.toggle(classes.diffRemoved, row.kind === diffCfg.removed);
            line.classList.toggle(classes.diffChanged, row.kind === diffCfg.changed);
            line.append(
                El(DomTag.Span, classes.badgeAccent, row.kind),
                El(DomTag.Span, classes.assetName, row.path),
            );
            list.append(line);
        }
    }
    const foot = El(DomTag.Div, classes.toolbarGroup);
    foot.append(
        btn(textOf(dKeys.saveNow), classes.primaryBtn, async () =>
        {
            const res = await SaveBackdropOverridesToDisk();
            PushBackdropLive();
            dlg.close();
            dlg.remove();
            const key = res.savedToFile
                ? tbKeys.savedToast
                : tbKeys.savedDraftToast;
            WorkspaceToast(textOf(key, { scene: sceneId }), null);
        }),
        btn(textOf(dKeys.close), classes.btn, () =>
        {
            dlg.close();
            dlg.remove();
        }),
    );
    dlg.append(head, list, foot);
    document.body.append(dlg);
    dlg.showModal();
}

function buildToolbar(state)
{
    const bar = El(DomTag.Div, classes.toolbar);
    const picker = SearchablePicker({
        placeholder: textOf(tbKeys.scenePlaceholder),
        ariaLabel: textOf(tbKeys.sceneLabel),
        items: scenesOf().map((item) => ({
            id: item.id,
            label: item.label,
            sub: item.id,
        })),
        value: state.sceneId,
        onPick: (picked) =>
        {
            if (picked)
            {
                SelectBackdropScene(picked);
            }
        },
    });
    const presetPills = El(DomTag.Div, classes.pills);
    for (const preset of viewportPresets)
    {
        const pBtn = btn(textOf(tbKeys.presets[preset.id]), classes.pillBtn, () =>
        {
            PatchBackdropUi({ presetId: preset.id });
            MutateBackdropScene((draft) =>
            {
                draft.viewport.x = preset.x;
                draft.viewport.y = preset.y;
                draft.viewport.width = preset.width;
                draft.viewport.height = preset.height;
            });
        });
        pBtn.dataset[attributes.presetId] = preset.id;
        pBtn.classList.toggle(classes.active, state.presetId === preset.id);
        presetPills.append(pBtn);
    }

    const toolsGroup = El(DomTag.Div, classes.toolbarGroup);
    const diffCount = BackdropStudioDiff().length;
    if (diffCount > ZERO)
    {
        toolsGroup.append(
            btn(
                textOf(tbKeys.unsavedBadge, { count: diffCount }),
                classes.warnBtn,
                () => openDiffDialog(state.sceneId),
                textOf(tbKeys.unsavedTip),
            ),
        );
    }
    const compareBtn = btn(
        [glyphs.compare, textOf(tbKeys.compareStock)].join(separators.space),
        classes.pillBtn,
        () => PatchBackdropUi({ compareStock: !state.compareStock }),
        textOf(tbKeys.compareStockTip),
    );
    compareBtn.classList.toggle(classes.active, Boolean(state.compareStock));
    const undoBtn = btn(glyphs.undo, classes.btn, () => UndoBackdropStudio(), textOf(tbKeys.undo));
    undoBtn.disabled = !CanUndoBackdropStudio();
    const redoBtn = btn(glyphs.redo, classes.btn, () => RedoBackdropStudio(), textOf(tbKeys.redo));
    redoBtn.disabled = !CanRedoBackdropStudio();

    toolsGroup.append(
        btn(
            state.playingLoop
                ? textOf(tbKeys.pauseScroll)
                : textOf(tbKeys.playScroll),
            classes.btn,
            () => PatchBackdropUi({ playingLoop: !state.playingLoop }),
        ),
        compareBtn,
        btn(
            [glyphs.split, textOf(tbKeys.splitPlaytest)].join(separators.space),
            classes.btn,
            () =>
            {
                SplitBackdropStudioBesidePlaytest();
                WorkspaceToast(textOf(tbKeys.splitToast), null);
            },
            textOf(tbKeys.splitPlaytestTip),
        ),
        undoBtn,
        redoBtn,
        btn(textOf(tbKeys.resetScene), classes.btn, () =>
        {
            if (ResetBackdropScene(state.sceneId))
            {
                WorkspaceToast(textOf(tbKeys.resetToast, { scene: state.sceneId }), null);
            }
        }),
        btn(textOf(tbKeys.viewCode), classes.btn, () => OpenCodeLocation({
            file: codeFiles.overrides,
            anchor: state.sceneId,
        })),
        btn(textOf(tbKeys.save), classes.primaryBtn, async () =>
        {
            const res = await SaveBackdropOverridesToDisk();
            PushBackdropLive();
            const key = res.savedToFile
                ? tbKeys.savedToast
                : tbKeys.savedDraftToast;
            WorkspaceToast(textOf(key, { scene: state.sceneId }), null);
        }),
        btn(textOf(tbKeys.testLive), classes.primaryBtn, () =>
        {
            TestBackdropInCombat();
            WorkspaceToast(textOf(tbKeys.pushedLiveToast, { scene: state.sceneId }), null);
        }),
    );
    bar.append(picker, presetPills, toolsGroup);
    return bar;
}

async function addDroppedAssetLayer(dataTransfer)
{
    const assetRaw = dataTransfer?.getData(dragMime.asset);
    if (assetRaw)
    {
        try
        {
            const parsed = JSON.parse(assetRaw);
            if (parsed?.asset)
            {
                MutateBackdropScene((draft) =>
                {
                    const idx = draft.layers.length + ONE;
                    const id = [strings.defaultLayerPrefix, idx].join(strings.empty);
                    draft.layers.push({
                        id,
                        label: parsed.label || id,
                        asset: parsed.asset,
                        role: parsed.role || layerRoles[ZERO],
                        stack: stackIds.rear,
                        motionMode: motionIds.fixed,
                        visible: defaults.visible,
                        locked: defaults.locked,
                        opacity: defaults.opacity,
                        scale: defaults.scale,
                        offsetX: defaults.offsetX,
                        offsetY: defaults.offsetY,
                        parallaxDepth: defaults.parallaxDepth,
                        clipToViewport: defaults.clipToViewport,
                        loop: {
                            durationMs: limits.defaultDuration,
                            speedX: limits.defaultLoopSpeedX,
                            speedY: ZERO,
                            repeatX: defaults.repeatX,
                            repeatY: defaults.repeatY,
                            tileSize: limits.defaultTileSize,
                        },
                    });
                    PatchBackdropUi({ selectedLayerId: id });
                });
                WorkspaceToast(textOf(lKeys.addedToast, { name: parsed.label || parsed.asset }), null);
                return;
            }
        }
        catch
        {
            return;
        }
    }
    const file = dataTransfer?.files?.[ZERO];
    if (!file)
    {
        return;
    }
    const dataUrl = await ReadImageFileAsDataUrl(file);
    const uploaded = await UploadCharacterArt({
        characterId: strings.uploadCharId,
        slot: strings.uploadSlot,
        fileName: file.name,
        dataUrl,
    });
    const asset = uploaded.uploaded
        ? uploaded.file
        : (uploaded.dataUrl || uploaded.file);
    MutateBackdropScene((draft) =>
    {
        const idx = draft.layers.length + ONE;
        const id = [strings.defaultLayerPrefix, idx].join(strings.empty);
        draft.layers.push({
            id,
            label: file.name,
            asset,
            role: layerRoles[ZERO],
            stack: stackIds.rear,
            motionMode: motionIds.loop,
            visible: defaults.visible,
            locked: defaults.locked,
            opacity: defaults.opacity,
            scale: defaults.scale,
            offsetX: defaults.offsetX,
            offsetY: defaults.offsetY,
            parallaxDepth: defaults.parallaxDepth,
            clipToViewport: defaults.clipToViewport,
            loop: {
                durationMs: limits.defaultDuration,
                speedX: limits.defaultLoopSpeedX,
                speedY: ZERO,
                repeatX: defaults.repeatX,
                repeatY: defaults.repeatY,
                tileSize: limits.defaultTileSize,
            },
        });
        PatchBackdropUi({ selectedLayerId: id });
    });
    WorkspaceToast(textOf(lKeys.addedToast, { name: file.name }), null);
}

function buildLayerRow(layer, index, selectedId, soloLayerId)
{
    const row = El(DomTag.Div, classes.layerRow);
    row.dataset[attributes.layerId] = layer.id;
    row.dataset[attributes.layerIndex] = String(index);
    row.classList.toggle(classes.active, layer.id === selectedId);
    row.classList.toggle(classes.layerRowHidden, layer.visible === false);
    row.draggable = !layer.locked;
    row.addEventListener(DomEvent.Click, () => PatchBackdropUi({ selectedLayerId: layer.id }));
    row.addEventListener(DomEvent.DragStart, (event) =>
    {
        event.dataTransfer?.setData(dragMime.layerIndex, String(index));
    });
    row.addEventListener(DomEvent.DragOver, (event) =>
    {
        event.preventDefault();
        row.classList.add(classes.dropHover);
    });
    row.addEventListener(DomEvent.DragLeave, () => row.classList.remove(classes.dropHover));
    row.addEventListener(DomEvent.Drop, async (event) =>
    {
        event.preventDefault();
        row.classList.remove(classes.dropHover);
        const fromRaw = event.dataTransfer?.getData(dragMime.layerIndex);
        if (fromRaw !== strings.empty && fromRaw !== undefined)
        {
            const fromIdx = Number(fromRaw);
            if (Number.isInteger(fromIdx) && fromIdx !== index)
            {
                MutateBackdropScene((draft) =>
                {
                    const [moved] = draft.layers.splice(fromIdx, ONE);
                    if (moved)
                    {
                        draft.layers.splice(index, ZERO, moved);
                    }
                });
                WorkspaceToast(textOf(lKeys.reorderedToast), null);
            }
            return;
        }
        await addDroppedAssetLayer(event.dataTransfer);
    });
    const thumb = El(DomTag.Div, classes.layerThumb);
    if (layer.asset)
    {
        const img = El(DomTag.Image, strings.empty);
        img.src = layer.asset;
        img.alt = layer.label || layer.id;
        img.addEventListener(DomEvent.Error, () =>
        {
            img.hidden = true;
        });
        thumb.append(img);
    }
    const visBtn = btn(
        layer.visible === false ? glyphs.eyeOff : glyphs.eye,
        classes.iconBtn,
        () =>
        {
            MutateBackdropScene((draft) =>
            {
                if (draft.layers[index])
                {
                    draft.layers[index].visible = draft.layers[index].visible === false;
                }
            });
        },
    );
    const soloBtn = btn(
        glyphs.solo,
        classes.iconBtn,
        () => ToggleSoloBackdropLayer(layer.id),
        textOf(lKeys.soloTip),
    );
    soloBtn.classList.toggle(classes.active, soloLayerId === layer.id);
    const lockBtn = btn(
        layer.locked ? glyphs.lock : glyphs.unlock,
        classes.iconBtn,
        () =>
        {
            MutateBackdropScene((draft) =>
            {
                if (draft.layers[index])
                {
                    draft.layers[index].locked = !draft.layers[index].locked;
                }
            });
        },
    );
    const main = El(DomTag.Div, classes.layerMain);
    const badges = El(DomTag.Div, classes.layerBadges);
    badges.append(
        El(DomTag.Span, classes.badgeAccent, textOf(lKeys.motions[layer.motionMode])),
        El(DomTag.Span, classes.badge, textOf(lKeys.stacks[layer.stack])),
    );
    main.append(El(DomTag.Span, classes.assetName, layer.label || layer.id), badges);
    const rmBtn = btn(glyphs.remove, classes.iconBtn, () =>
    {
        MutateBackdropScene((draft) =>
        {
            if (draft.layers.length > ONE)
            {
                draft.layers.splice(index, ONE);
            }
        });
    });
    row.append(thumb, visBtn, soloBtn, lockBtn, main, rmBtn);
    return row;
}

function buildLeftColumn(state, scene, selectedLayer)
{
    const col = El(DomTag.Div, classes.colLeft);
    const stackBlock = El(DomTag.Div, classes.block);
    const head = El(DomTag.Div, classes.panelHead);
    head.append(
        El(DomTag.Span, classes.panelTitle, textOf(lKeys.title)),
        btn(textOf(lKeys.addLayer), classes.btn, () =>
        {
            MutateBackdropScene((draft) =>
            {
                const idx = draft.layers.length + ONE;
                const id = [strings.defaultLayerPrefix, idx].join(strings.empty);
                draft.layers.push({
                    id,
                    label: textOf(lKeys.newLayerName, { index: idx }),
                    asset: draft.layers[ZERO]?.asset || strings.empty,
                    role: layerRoles[ZERO],
                    stack: stackIds.rear,
                    motionMode: motionIds.loop,
                    visible: defaults.visible,
                    locked: defaults.locked,
                    opacity: defaults.opacity,
                    scale: defaults.scale,
                    offsetX: defaults.offsetX,
                    offsetY: defaults.offsetY,
                    parallaxDepth: defaults.parallaxDepth,
                    clipToViewport: defaults.clipToViewport,
                    loop: {
                        durationMs: limits.defaultDuration,
                        speedX: limits.defaultLoopSpeedX,
                        speedY: ZERO,
                        repeatX: defaults.repeatX,
                        repeatY: defaults.repeatY,
                        tileSize: limits.defaultTileSize,
                    },
                });
                PatchBackdropUi({ selectedLayerId: id });
            });
        }),
    );
    const list = El(DomTag.Div, classes.layerList);
    list.addEventListener(DomEvent.DragOver, (event) =>
    {
        event.preventDefault();
        list.classList.add(classes.dropHover);
    });
    list.addEventListener(DomEvent.DragLeave, () => list.classList.remove(classes.dropHover));
    list.addEventListener(DomEvent.Drop, async (event) =>
    {
        event.preventDefault();
        list.classList.remove(classes.dropHover);
        if (event.dataTransfer?.getData(dragMime.layerIndex))
        {
            return;
        }
        await addDroppedAssetLayer(event.dataTransfer);
    });
    const layers = scene?.layers ?? [];
    if (!layers.length)
    {
        list.append(El(DomTag.Div, classes.muted, textOf(lKeys.empty)));
    }
    else
    {
        layers.forEach((layer, idx) =>
        {
            list.append(buildLayerRow(layer, idx, selectedLayer?.id, state.soloLayerId));
        });
    }
    stackBlock.append(head, El(DomTag.Div, classes.panelMeta, textOf(lKeys.dragHint)), list);

    const assetsBlock = El(DomTag.Div, classes.block);
    const search = El(DomTag.Input, classes.input);
    search.type = InputType.text;
    search.placeholder = textOf(lKeys.assetsSearch);
    search.value = state.assetQuery;
    search.addEventListener(DomEvent.Input, () => PatchBackdropUi({ assetQuery: search.value }));
    const grid = El(DomTag.Div, classes.assetGrid);
    for (const item of FilterBackdropAssets(assetsOf(), state.assetQuery))
    {
        const card = El(DomTag.Div, classes.assetCard);
        card.dataset[attributes.assetPath] = item.asset;
        card.draggable = true;
        card.addEventListener(DomEvent.DragStart, (event) =>
        {
            event.dataTransfer?.setData(dragMime.asset, JSON.stringify(item));
            event.dataTransfer?.setData(dragMime.text, item.asset);
        });
        const thumb = El(DomTag.Div, classes.assetThumb);
        const img = El(DomTag.Image, strings.empty);
        img.src = item.asset;
        img.alt = item.label;
        img.addEventListener(DomEvent.Error, () =>
        {
            img.hidden = true;
        });
        thumb.append(img);
        card.append(thumb, El(DomTag.Div, classes.assetName, item.label));
        grid.append(card);
    }
    assetsBlock.append(El(DomTag.Div, classes.panelTitle, textOf(lKeys.assetsTitle)), search, grid);
    col.append(stackBlock, assetsBlock);
    return col;
}

function buildCenterColumn(state, scene, selectedLayer)
{
    const col = El(DomTag.Div, classes.colCenter);
    const vp = scene.viewport;
    const summaryEl = El(DomTag.Span, classes.panelMeta, textOf(stKeys.viewportSummary, {
        w: Math.round(vp.width * limits.percentScale),
        h: Math.round(vp.height * limits.percentScale),
        floor: Math.round(vp.floorPercent),
        zoom: Number(vp.zoom || ONE).toFixed(limits.decimals),
    }));
    const head = El(DomTag.Div, classes.panelHead);
    head.append(El(DomTag.Span, classes.panelTitle, textOf(stKeys.title)), summaryEl);

    const stageBar = El(DomTag.Div, classes.stageBar);
    const camToolBtn = btn(textOf(stKeys.toolCamera), classes.pillBtn, () =>
    {
        PatchBackdropUi({ stageTool: toolIds.camera });
    });
    camToolBtn.dataset[attributes.toolId] = toolIds.camera;
    camToolBtn.classList.toggle(classes.active, state.stageTool === toolIds.camera);
    const moveToolBtn = btn(textOf(stKeys.toolMoveLayer), classes.pillBtn, () =>
    {
        PatchBackdropUi({ stageTool: toolIds.moveLayer });
    });
    moveToolBtn.dataset[attributes.toolId] = toolIds.moveLayer;
    moveToolBtn.classList.toggle(classes.active, state.stageTool === toolIds.moveLayer);
    const safeBtn = btn(textOf(stKeys.safeZones), classes.pillBtn, () =>
    {
        PatchBackdropUi({ showSafeZones: !state.showSafeZones });
    });
    safeBtn.classList.toggle(classes.active, Boolean(state.showSafeZones));
    const aspectBtn = btn(textOf(stKeys.multiAspect), classes.pillBtn, () =>
    {
        PatchBackdropUi({ showMultiAspect: !state.showMultiAspect });
    });
    aspectBtn.classList.toggle(classes.active, Boolean(state.showMultiAspect));
    const seamBtn = btn(textOf(stKeys.seamCheck), classes.pillBtn, () =>
    {
        PatchBackdropUi({ seamCheck: !state.seamCheck });
    });
    seamBtn.classList.toggle(classes.active, Boolean(state.seamCheck));
    stageBar.append(camToolBtn, moveToolBtn, safeBtn, aspectBtn, seamBtn);

    const stageWrap = El(DomTag.Div, classes.stageWrap);
    activeStage?.dispose?.();
    activeStage = CreateBackdropStageCanvas({
        onViewportPreview: (nextVp) =>
        {
            summaryEl.textContent = textOf(stKeys.viewportSummary, {
                w: Math.round(nextVp.width * limits.percentScale),
                h: Math.round(nextVp.height * limits.percentScale),
                floor: Math.round(nextVp.floorPercent),
                zoom: Number(nextVp.zoom || ONE).toFixed(limits.decimals),
            });
        },
        onViewportCommit: (finalVp) =>
        {
            MutateBackdropScene((draft) =>
            {
                draft.viewport.x = finalVp.x;
                draft.viewport.y = finalVp.y;
                draft.viewport.width = finalVp.width;
                draft.viewport.height = finalVp.height;
            });
        },
        onLayerOffsetCommit: (layerId, ox, oy) =>
        {
            MutateBackdropScene((draft) =>
            {
                const target = draft.layers.find((item) => item.id === layerId);
                if (target)
                {
                    target.offsetX = ox;
                    target.offsetY = oy;
                }
            });
        },
    });
    activeStage.render({
        scene,
        selectedLayerId: selectedLayer?.id,
        soloLayerId: state.soloLayerId,
        playingLoop: state.playingLoop,
        showSafeZones: state.showSafeZones,
        showMultiAspect: state.showMultiAspect,
        seamCheck: state.seamCheck,
        compareStock: state.compareStock,
        stageTool: state.stageTool,
        parallaxScrub: state.parallaxScrub,
    });
    stageWrap.addEventListener(DomEvent.DragOver, (event) =>
    {
        event.preventDefault();
        stageWrap.classList.add(classes.dropHover);
    });
    stageWrap.addEventListener(
        DomEvent.DragLeave,
        () => stageWrap.classList.remove(classes.dropHover),
    );
    stageWrap.addEventListener(DomEvent.Drop, async (event) =>
    {
        event.preventDefault();
        stageWrap.classList.remove(classes.dropHover);
        await addDroppedAssetLayer(event.dataTransfer);
    });
    stageWrap.append(activeStage.node, El(DomTag.Div, classes.stageHud, textOf(stKeys.dragHint)));

    const camBlock = El(DomTag.Div, classes.block);
    const camGrid = El(DomTag.Div, classes.fieldGrid);
    const setVp = (patch) =>
    {
        MutateBackdropScene((draft) =>
        {
            Object.assign(draft.viewport, patch);
        });
    };
    camGrid.append(
        buildRangeControl(textOf(stKeys.cropW), vp.width, limits.minCrop, limits.maxCrop, limits.cropStep, (width) => setVp({ width })),
        buildRangeControl(textOf(stKeys.cropH), vp.height, limits.minCrop, limits.maxCrop, limits.cropStep, (height) => setVp({ height })),
        buildRangeControl(textOf(stKeys.cropX), vp.x, ZERO, Math.max(ZERO, ONE - vp.width), limits.cropStep, (x) => setVp({ x })),
        buildRangeControl(textOf(stKeys.cropY), vp.y, ZERO, Math.max(ZERO, ONE - vp.height), limits.cropStep, (y) => setVp({ y })),
        buildRangeControl(textOf(stKeys.floorPercent), vp.floorPercent, limits.minFloor, limits.maxFloor, ONE, (floorPercent) => setVp({ floorPercent })),
        buildRangeControl(textOf(stKeys.zoom), vp.zoom, limits.minZoom, limits.maxZoom, limits.zoomStep, (zoom) => setVp({ zoom })),
        buildRangeControl(
            textOf(stKeys.parallaxScrub),
            state.parallaxScrub,
            limits.minParallax,
            limits.maxParallax,
            limits.parallaxStep,
            (parallaxScrub) => PatchBackdropUi({ parallaxScrub }),
        ),
    );
    camBlock.append(El(DomTag.Div, classes.panelTitle, textOf(stKeys.cameraTitle)), camGrid);
    col.append(head, stageBar, stageWrap, camBlock, BuildBackdropRulesBlock(state));
    return col;
}

function buildLayerInspector(layer)
{
    const block = El(DomTag.Div, classes.block);
    block.append(El(DomTag.Div, classes.panelTitle, textOf(iKeys.layerTitle)));
    if (!layer)
    {
        block.append(El(DomTag.Div, classes.muted, textOf(iKeys.noLayer)));
        return block;
    }
    const patchLayer = (mutator) =>
    {
        MutateBackdropScene((draft) =>
        {
            const target = draft.layers.find((item) => item.id === layer.id);
            if (target)
            {
                mutator(target);
            }
        });
    };
    const nameField = El(DomTag.Div, classes.field);
    const nameInput = El(DomTag.Input, classes.input);
    nameInput.type = InputType.text;
    nameInput.value = layer.label || layer.id;
    nameInput.addEventListener(DomEvent.Change, () => patchLayer((l) =>
    {
        l.label = nameInput.value.trim() || l.id;
    }));
    nameField.append(El(DomTag.Label, classes.fieldLabel, textOf(iKeys.name)), nameInput);

    const stackPills = El(DomTag.Div, classes.pills);
    for (const st of stacks)
    {
        const sBtn = btn(textOf(lKeys.stacks[st]), classes.pillBtn, () => patchLayer((l) =>
        {
            l.stack = st;
        }));
        sBtn.dataset[attributes.stackId] = st;
        sBtn.classList.toggle(classes.active, layer.stack === st);
        stackPills.append(sBtn);
    }
    const motionPills = El(DomTag.Div, classes.pills);
    for (const mode of motionModes)
    {
        const mBtn = btn(textOf(lKeys.motions[mode]), classes.pillBtn, () => patchLayer((l) =>
        {
            l.motionMode = mode;
        }));
        mBtn.dataset[attributes.motionMode] = mode;
        mBtn.classList.toggle(classes.active, layer.motionMode === mode);
        motionPills.append(mBtn);
    }
    block.append(
        nameField,
        El(DomTag.Div, classes.fieldLabel, textOf(iKeys.stack)),
        stackPills,
        El(DomTag.Div, classes.fieldLabel, textOf(iKeys.motionMode)),
        motionPills,
        buildRangeControl(textOf(iKeys.opacity), layer.opacity, limits.minOpacity, limits.maxOpacity, limits.opacityStep, (opacity) => patchLayer((l) =>
        {
            l.opacity = opacity;
        })),
        buildRangeControl(textOf(iKeys.scale), layer.scale, limits.minScale, limits.maxScale, limits.scaleStep, (scale) => patchLayer((l) =>
        {
            l.scale = scale;
        })),
        buildRangeControl(textOf(iKeys.offsetX), layer.offsetX, limits.minOffset, limits.maxOffset, ONE, (offsetX) => patchLayer((l) =>
        {
            l.offsetX = Math.round(offsetX);
        })),
        buildRangeControl(textOf(iKeys.offsetY), layer.offsetY, limits.minOffset, limits.maxOffset, ONE, (offsetY) => patchLayer((l) =>
        {
            l.offsetY = Math.round(offsetY);
        })),
    );
    if (layer.motionMode === motionIds.parallax)
    {
        block.append(buildRangeControl(
            textOf(iKeys.parallaxDepth),
            layer.parallaxDepth,
            limits.minParallax,
            limits.maxParallax,
            limits.parallaxStep,
            (parallaxDepth) => patchLayer((l) =>
            {
                l.parallaxDepth = parallaxDepth;
            }),
        ));
    }
    if (layer.motionMode === motionIds.loop)
    {
        block.append(
            buildRangeControl(textOf(iKeys.speedX), layer.loop.speedX, limits.minSpeed, limits.maxSpeed, ONE, (speedX) => patchLayer((l) =>
            {
                l.loop.speedX = Math.round(speedX);
            })),
            buildRangeControl(textOf(iKeys.speedY), layer.loop.speedY, limits.minSpeed, limits.maxSpeed, ONE, (speedY) => patchLayer((l) =>
            {
                l.loop.speedY = Math.round(speedY);
            })),
            buildRangeControl(textOf(iKeys.durationMs), layer.loop.durationMs, limits.minDuration, limits.maxDuration, limits.durationStep, (durationMs) => patchLayer((l) =>
            {
                l.loop.durationMs = Math.round(durationMs);
            })),
        );
        const repXWrap = El(DomTag.Label, classes.toggleLabel);
        const repX = El(DomTag.Input, strings.empty);
        repX.type = InputType.checkbox;
        repX.checked = Boolean(layer.loop.repeatX);
        repX.addEventListener(DomEvent.Change, () => patchLayer((l) =>
        {
            l.loop.repeatX = repX.checked;
        }));
        repXWrap.append(repX, El(DomTag.Span, strings.empty, textOf(iKeys.repeatX)));
        const repYWrap = El(DomTag.Label, classes.toggleLabel);
        const repY = El(DomTag.Input, strings.empty);
        repY.type = InputType.checkbox;
        repY.checked = Boolean(layer.loop.repeatY);
        repY.addEventListener(DomEvent.Change, () => patchLayer((l) =>
        {
            l.loop.repeatY = repY.checked;
        }));
        repYWrap.append(repY, El(DomTag.Span, strings.empty, textOf(iKeys.repeatY)));
        block.append(repXWrap, repYWrap);
    }
    return block;
}

function buildRightColumn(layer)
{
    const col = El(DomTag.Div, classes.colRight);
    const valBlock = El(DomTag.Div, classes.block);
    valBlock.append(El(DomTag.Div, classes.panelTitle, textOf(iKeys.validationTitle)));
    const issues = BackdropStudioValidationIssues();
    const valList = El(DomTag.Div, classes.validationList);
    if (!issues.length)
    {
        valList.append(El(DomTag.Span, classes.badgeGood, textOf(iKeys.validationClean)));
    }
    else
    {
        for (const issue of issues)
        {
            const msg = textOf([iKeys.validationIssuesPrefix, issue.kind].join(separators.dot), {
                id: issue.id || strings.empty,
                layer: issue.layerId || strings.empty,
                count: issue.count ?? ZERO,
            });
            valList.append(El(DomTag.Span, classes.badgeWarn, msg));
        }
    }
    valBlock.append(valList);

    const linksBlock = El(DomTag.Div, classes.block);
    const linkRow = El(DomTag.Div, classes.pills);
    linkRow.append(
        btn(textOf(iKeys.openOverrides), classes.btn, () => OpenCodeLocation({ file: codeFiles.overrides })),
        btn(textOf(iKeys.openRules), classes.btn, () => OpenCodeLocation({ file: codeFiles.rules })),
        btn(textOf(iKeys.openLocations), classes.btn, () => OpenCodeLocation({ file: codeFiles.locationPresentation })),
        btn(textOf(iKeys.openEnvironments), classes.btn, () => OpenCodeLocation({ file: codeFiles.environments })),
        btn(textOf(iKeys.openSeats), classes.btn, () => OpenCodeLocation({ file: codeFiles.seats })),
    );
    linksBlock.append(El(DomTag.Div, classes.panelTitle, textOf(iKeys.sourceLinksTitle)), linkRow);
    const jsonBlock = El(DomTag.Div, classes.block);
    jsonBlock.append(
        El(DomTag.Div, classes.panelTitle, textOf(iKeys.liveJsonTitle)),
        El(
            DomTag.Pre,
            classes.jsonPre,
            JSON.stringify(CurrentBackdropOverrideTable(), null, limits.jsonIndent),
        ),
    );
    col.append(buildLayerInspector(layer), valBlock, linksBlock, jsonBlock);
    return col;
}

function wireKeyboardShortcuts(root, state, selectedLayer)
{
    root.setAttribute(DomAttr.tabIndex, strings.zeroTabIndex);
    root.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (shortcuts.ignoreTags.includes(event.target?.tagName))
        {
            return;
        }
        const key = event.key;
        if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === shortcuts.undo)
        {
            event.preventDefault();
            UndoBackdropStudio();
            return;
        }
        if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === shortcuts.redo)
        {
            event.preventDefault();
            RedoBackdropStudio();
            return;
        }
        if (key === shortcuts.playPause)
        {
            event.preventDefault();
            PatchBackdropUi({ playingLoop: !state.playingLoop });
            return;
        }
        if (key.toLowerCase() === shortcuts.toggleVis && selectedLayer)
        {
            event.preventDefault();
            MutateBackdropScene((draft) =>
            {
                const target = draft.layers.find((item) => item.id === selectedLayer.id);
                if (target)
                {
                    target.visible = target.visible === false;
                }
            });
            return;
        }
        if (key === shortcuts.nudgeLeft || key === shortcuts.nudgeRight
            || key === shortcuts.nudgeUp || key === shortcuts.nudgeDown)
        {
            event.preventDefault();
            if (state.stageTool === toolIds.moveLayer && selectedLayer)
            {
                const step = event.shiftKey ? shortcuts.layerFastStepPx : shortcuts.layerStepPx;
                const dx = key === shortcuts.nudgeLeft ? -step : (key === shortcuts.nudgeRight ? step : ZERO);
                const dy = key === shortcuts.nudgeUp ? -step : (key === shortcuts.nudgeDown ? step : ZERO);
                MutateBackdropScene((draft) =>
                {
                    const target = draft.layers.find((item) => item.id === selectedLayer.id);
                    if (target)
                    {
                        target.offsetX = Math.max(limits.minOffset, Math.min(limits.maxOffset, (target.offsetX || ZERO) + dx));
                        target.offsetY = Math.max(limits.minOffset, Math.min(limits.maxOffset, (target.offsetY || ZERO) + dy));
                    }
                });
                return;
            }
            const step = event.shiftKey ? shortcuts.cropFastStep : shortcuts.cropStep;
            const dx = key === shortcuts.nudgeLeft ? -step : (key === shortcuts.nudgeRight ? step : ZERO);
            const dy = key === shortcuts.nudgeUp ? -step : (key === shortcuts.nudgeDown ? step : ZERO);
            MutateBackdropScene((draft) =>
            {
                const vp = draft.viewport;
                vp.x = Math.round(Math.max(ZERO, Math.min(ONE - vp.width, vp.x + dx)) * limits.percentScale) / limits.percentScale;
                vp.y = Math.round(Math.max(ZERO, Math.min(ONE - vp.height, vp.y + dy)) * limits.percentScale) / limits.percentScale;
            });
        }
    });
}

function redraw()
{
    if (!hostBody)
    {
        activeStage?.dispose?.();
        return;
    }
    const state = BackdropStudioState();
    const { scene, layer } = ActiveBackdropScene();
    if (!scene)
    {
        return;
    }
    const root = El(DomTag.Div, classes.root);
    const workspace = El(DomTag.Div, classes.workspace);
    workspace.append(
        buildLeftColumn(state, scene, layer),
        buildCenterColumn(state, scene, layer),
        buildRightColumn(layer),
    );
    root.append(buildToolbar(state), workspace);
    wireKeyboardShortcuts(root, state, layer);
    hostBody.replaceChildren(root);
}

/** Draws the Unity-style Combat Backdrop & Map Layer Studio V2 inside pane X:backdrops. */
export function DrawBackdropStudioPane(body)
{
    hostBody = body;
    if (!subscribed)
    {
        subscribed = true;
        SubscribeBackdropStudio(redraw);
    }
    redraw();
}
