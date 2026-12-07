// Unity-style 3-column Combat Backdrop, Viewport Mask, Looping Layer & Map Seat/Node-Tag Studio
// pane (X:backdrops) for Score Studio.
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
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
    BackdropStudioState,
    CurrentBackdropOverrideTable,
    MutateBackdropScene,
    PatchBackdropUi,
    PushBackdropLive,
    ResetBackdropScene,
    SaveBackdropOverridesToDisk,
    SelectBackdropScene,
    SubscribeBackdropStudio,
    TestBackdropInCombat,
    UndoBackdropStudio,
} from './backdropStudioStore.js';
import { CreateBackdropStageCanvas } from './backdropStudioStage.js';
import { BuildBackdropRulesBlock } from './backdropStudioRules.js';
import config from './backdropStudioConfig.json' with { type: 'json' };
import textKeys from './backdropStudioTextKeys.json' with { type: 'json' };

const {
    codeFiles,
    stacks,
    motionModes,
    motionIds,
    layerRoles,
    viewportPresets,
    limits,
    dragMime,
    events,
    tags,
    inputTypes,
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
} = textKeys;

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
    const node = El(tags.button, className, label);
    node.type = inputTypes.button;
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
    const wrap = El(tags.div, classes.field);
    const row = El(tags.div, classes.rangeRow);
    const slider = El(tags.input, strings.empty);
    slider.type = inputTypes.range;
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(value);
    const num = El(tags.input, classes.input);
    num.type = inputTypes.number;
    num.min = String(min);
    num.max = String(max);
    num.step = String(step);
    num.value = String(value);
    num.setAttribute(attributes.ariaLabel, labelText);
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
    wrap.append(El(tags.label, classes.fieldLabel, labelText), row);
    return wrap;
}

function buildToolbar(state)
{
    const bar = El(tags.div, classes.toolbar);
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
    const presetPills = El(tags.div, classes.pills);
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
            PushBackdropLive();
        });
        pBtn.dataset[attributes.presetId] = preset.id;
        pBtn.classList.toggle(classes.active, state.presetId === preset.id);
        presetPills.append(pBtn);
    }
    const tools = El(tags.div, classes.toolbarGroup);
    tools.append(
        btn(
            state.playingLoop
                ? textOf(tbKeys.pauseScroll)
                : textOf(tbKeys.playScroll),
            classes.btn,
            () => PatchBackdropUi({ playingLoop: !state.playingLoop }),
        ),
        btn(glyphs.undo, classes.btn, () => UndoBackdropStudio(), textOf(tbKeys.undo)),
        btn(textOf(tbKeys.resetScene), classes.btn, () =>
        {
            if (ResetBackdropScene(state.sceneId))
            {
                PushBackdropLive();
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
    bar.append(picker, presetPills, tools);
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
                    const idx = draft.layers.length + 1;
                    const id = [strings.defaultLayerPrefix, idx].join(strings.empty);
                    draft.layers.push({
                        id,
                        label: parsed.label || id,
                        asset: parsed.asset,
                        role: parsed.role || layerRoles[0],
                        stack: config.stackIds.rear,
                        motionMode: motionIds.fixed,
                        visible: true,
                        locked: false,
                        opacity: 1,
                        scale: 1,
                        offsetX: 0,
                        offsetY: 0,
                        parallaxDepth: 0,
                        clipToViewport: true,
                        loop: {
                            durationMs: limits.defaultDuration,
                            speedX: limits.defaultLoopSpeedX,
                            speedY: 0,
                            repeatX: true,
                            repeatY: false,
                            tileSize: limits.defaultTileSize,
                        },
                    });
                    PatchBackdropUi({ selectedLayerId: id });
                });
                PushBackdropLive();
                WorkspaceToast(textOf(lKeys.addedToast, { name: parsed.label || parsed.asset }), null);
                return;
            }
        }
        catch
        {
            return;
        }
    }
    const file = dataTransfer?.files?.[0];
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
        const idx = draft.layers.length + 1;
        const id = [strings.defaultLayerPrefix, idx].join(strings.empty);
        draft.layers.push({
            id,
            label: file.name,
            asset,
            role: layerRoles[0],
            stack: config.stackIds.rear,
            motionMode: motionIds.loop,
            visible: true,
            locked: false,
            opacity: 1,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            parallaxDepth: 0,
            clipToViewport: true,
            loop: {
                durationMs: limits.defaultDuration,
                speedX: limits.defaultLoopSpeedX,
                speedY: 0,
                repeatX: true,
                repeatY: false,
                tileSize: limits.defaultTileSize,
            },
        });
        PatchBackdropUi({ selectedLayerId: id });
    });
    PushBackdropLive();
    WorkspaceToast(textOf(lKeys.addedToast, { name: file.name }), null);
}

function buildLayerRow(layer, index, selectedId)
{
    const row = El(tags.div, classes.layerRow);
    row.dataset[attributes.layerId] = layer.id;
    row.dataset[attributes.layerIndex] = String(index);
    row.classList.toggle(classes.active, layer.id === selectedId);
    row.classList.toggle(classes.layerRowHidden, layer.visible === false);
    row.draggable = !layer.locked;
    row.addEventListener(DomEvent.Click, () => PatchBackdropUi({ selectedLayerId: layer.id }));
    row.addEventListener(events.dragStart, (event) =>
    {
        event.dataTransfer?.setData(dragMime.layerIndex, String(index));
    });
    row.addEventListener(events.dragOver, (event) =>
    {
        event.preventDefault();
        row.classList.add(classes.dropHover);
    });
    row.addEventListener(events.dragLeave, () => row.classList.remove(classes.dropHover));
    row.addEventListener(events.drop, async (event) =>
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
                    const [moved] = draft.layers.splice(fromIdx, 1);
                    if (moved)
                    {
                        draft.layers.splice(index, 0, moved);
                    }
                });
                PushBackdropLive();
                WorkspaceToast(textOf(lKeys.reorderedToast), null);
            }
            return;
        }
        await addDroppedAssetLayer(event.dataTransfer);
    });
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
            PushBackdropLive();
        },
    );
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
    const main = El(tags.div, classes.layerMain);
    const badges = El(tags.div, classes.layerBadges);
    badges.append(
        El(tags.span, classes.badgeAccent, textOf(lKeys.motions[layer.motionMode])),
        El(tags.span, classes.badge, textOf(lKeys.stacks[layer.stack])),
    );
    main.append(El(tags.span, classes.assetName, layer.label || layer.id), badges);
    const rmBtn = btn(glyphs.remove, classes.iconBtn, () =>
    {
        MutateBackdropScene((draft) =>
        {
            if (draft.layers.length > 1)
            {
                draft.layers.splice(index, 1);
            }
        });
        PushBackdropLive();
    });
    row.append(visBtn, lockBtn, main, rmBtn);
    return row;
}

function buildLeftColumn(state, scene, selectedLayer)
{
    const col = El(tags.div, classes.colLeft);
    const stackBlock = El(tags.div, classes.block);
    const head = El(tags.div, classes.panelHead);
    head.append(
        El(tags.span, classes.panelTitle, textOf(lKeys.title)),
        btn(textOf(lKeys.addLayer), classes.btn, () =>
        {
            MutateBackdropScene((draft) =>
            {
                const idx = draft.layers.length + 1;
                const id = [strings.defaultLayerPrefix, idx].join(strings.empty);
                draft.layers.push({
                    id,
                    label: textOf(lKeys.newLayerName, { index: idx }),
                    asset: draft.layers[0]?.asset || strings.empty,
                    role: layerRoles[0],
                    stack: config.stackIds.rear,
                    motionMode: motionIds.loop,
                    visible: true,
                    locked: false,
                    opacity: 1,
                    scale: 1,
                    offsetX: 0,
                    offsetY: 0,
                    parallaxDepth: 0,
                    clipToViewport: true,
                    loop: {
                        durationMs: limits.defaultDuration,
                        speedX: limits.defaultLoopSpeedX,
                        speedY: 0,
                        repeatX: true,
                        repeatY: false,
                        tileSize: limits.defaultTileSize,
                    },
                });
                PatchBackdropUi({ selectedLayerId: id });
            });
            PushBackdropLive();
        }),
    );
    const list = El(tags.div, classes.layerList);
    list.addEventListener(events.dragOver, (event) =>
    {
        event.preventDefault();
        list.classList.add(classes.dropHover);
    });
    list.addEventListener(events.dragLeave, () => list.classList.remove(classes.dropHover));
    list.addEventListener(events.drop, async (event) =>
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
        list.append(El(tags.div, classes.muted, textOf(lKeys.empty)));
    }
    else
    {
        layers.forEach((layer, idx) => list.append(buildLayerRow(layer, idx, selectedLayer?.id)));
    }
    stackBlock.append(head, El(tags.div, classes.panelMeta, textOf(lKeys.dragHint)), list);

    const assetsBlock = El(tags.div, classes.block);
    const search = El(tags.input, classes.input);
    search.type = inputTypes.text;
    search.placeholder = textOf(lKeys.assetsSearch);
    search.value = state.assetQuery;
    search.addEventListener(DomEvent.Input, () => PatchBackdropUi({ assetQuery: search.value }));
    const grid = El(tags.div, classes.assetGrid);
    for (const item of FilterBackdropAssets(assetsOf(), state.assetQuery))
    {
        const card = El(tags.div, classes.assetCard);
        card.dataset[attributes.assetPath] = item.asset;
        card.draggable = true;
        card.addEventListener(events.dragStart, (event) =>
        {
            event.dataTransfer?.setData(dragMime.asset, JSON.stringify(item));
            event.dataTransfer?.setData(dragMime.text, item.asset);
        });
        const thumb = El(tags.div, classes.assetThumb);
        const img = El(tags.img, strings.empty);
        img.src = item.asset;
        img.alt = item.label;
        img.addEventListener(events.error, () =>
        {
            img.hidden = true;
        });
        thumb.append(img);
        card.append(thumb, El(tags.div, classes.assetName, item.label));
        grid.append(card);
    }
    assetsBlock.append(El(tags.div, classes.panelTitle, textOf(lKeys.assetsTitle)), search, grid);
    col.append(stackBlock, assetsBlock);
    return col;
}

function buildCenterColumn(state, scene, selectedLayer)
{
    const col = El(tags.div, classes.colCenter);
    const vp = scene.viewport;
    const summaryEl = El(tags.span, classes.panelMeta, textOf(stKeys.viewportSummary, {
        w: Math.round(vp.width * limits.percentScale),
        h: Math.round(vp.height * limits.percentScale),
        floor: Math.round(vp.floorPercent),
        zoom: Number(vp.zoom || 1).toFixed(limits.decimals),
    }));
    const head = El(tags.div, classes.panelHead);
    head.append(El(tags.span, classes.panelTitle, textOf(stKeys.title)), summaryEl);
    const stageWrap = El(tags.div, classes.stageWrap);
    activeStage?.dispose?.();
    activeStage = CreateBackdropStageCanvas({
        onViewportPreview: (nextVp) =>
        {
            summaryEl.textContent = textOf(stKeys.viewportSummary, {
                w: Math.round(nextVp.width * limits.percentScale),
                h: Math.round(nextVp.height * limits.percentScale),
                floor: Math.round(nextVp.floorPercent),
                zoom: Number(nextVp.zoom || 1).toFixed(limits.decimals),
            });
        },
        onViewportCommit: (nextX, nextY) =>
        {
            MutateBackdropScene((draft) =>
            {
                draft.viewport.x = nextX;
                draft.viewport.y = nextY;
            });
            PushBackdropLive();
        },
    });
    activeStage.render({
        scene,
        selectedLayerId: selectedLayer?.id,
        playingLoop: state.playingLoop,
    });
    stageWrap.addEventListener(events.dragOver, (event) =>
    {
        event.preventDefault();
        stageWrap.classList.add(classes.dropHover);
    });
    stageWrap.addEventListener(events.dragLeave, () => stageWrap.classList.remove(classes.dropHover));
    stageWrap.addEventListener(events.drop, async (event) =>
    {
        event.preventDefault();
        stageWrap.classList.remove(classes.dropHover);
        await addDroppedAssetLayer(event.dataTransfer);
    });
    stageWrap.append(activeStage.node, El(tags.div, classes.stageHud, textOf(stKeys.dragHint)));

    const camBlock = El(tags.div, classes.block);
    const camGrid = El(tags.div, classes.fieldGrid);
    const setVp = (patch) =>
    {
        MutateBackdropScene((draft) =>
        {
            Object.assign(draft.viewport, patch);
        });
        PushBackdropLive();
    };
    camGrid.append(
        buildRangeControl(textOf(stKeys.cropW), vp.width, limits.minCrop, limits.maxCrop, limits.cropStep, (width) => setVp({ width })),
        buildRangeControl(textOf(stKeys.cropH), vp.height, limits.minCrop, limits.maxCrop, limits.cropStep, (height) => setVp({ height })),
        buildRangeControl(textOf(stKeys.cropX), vp.x, 0, Math.max(0, 1 - vp.width), limits.cropStep, (x) => setVp({ x })),
        buildRangeControl(textOf(stKeys.cropY), vp.y, 0, Math.max(0, 1 - vp.height), limits.cropStep, (y) => setVp({ y })),
        buildRangeControl(textOf(stKeys.floorPercent), vp.floorPercent, limits.minFloor, limits.maxFloor, 1, (floorPercent) => setVp({ floorPercent })),
        buildRangeControl(textOf(stKeys.zoom), vp.zoom, limits.minZoom, limits.maxZoom, limits.zoomStep, (zoom) => setVp({ zoom })),
    );
    camBlock.append(El(tags.div, classes.panelTitle, textOf(stKeys.cameraTitle)), camGrid);
    col.append(head, stageWrap, camBlock, BuildBackdropRulesBlock(state));
    return col;
}

function buildLayerInspector(layer)
{
    const block = El(tags.div, classes.block);
    block.append(El(tags.div, classes.panelTitle, textOf(iKeys.layerTitle)));
    if (!layer)
    {
        block.append(El(tags.div, classes.muted, textOf(iKeys.noLayer)));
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
        PushBackdropLive();
    };
    const nameField = El(tags.div, classes.field);
    const nameInput = El(tags.input, classes.input);
    nameInput.type = inputTypes.text;
    nameInput.value = layer.label || layer.id;
    nameInput.addEventListener(DomEvent.Change, () => patchLayer((l) =>
    {
        l.label = nameInput.value.trim() || l.id;
    }));
    nameField.append(El(tags.label, classes.fieldLabel, textOf(iKeys.name)), nameInput);

    const stackPills = El(tags.div, classes.pills);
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
    const motionPills = El(tags.div, classes.pills);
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
        El(tags.div, classes.fieldLabel, textOf(iKeys.stack)),
        stackPills,
        El(tags.div, classes.fieldLabel, textOf(iKeys.motionMode)),
        motionPills,
        buildRangeControl(textOf(iKeys.opacity), layer.opacity, limits.minOpacity, limits.maxOpacity, limits.opacityStep, (opacity) => patchLayer((l) =>
        {
            l.opacity = opacity;
        })),
        buildRangeControl(textOf(iKeys.scale), layer.scale, limits.minScale, limits.maxScale, limits.scaleStep, (scale) => patchLayer((l) =>
        {
            l.scale = scale;
        })),
        buildRangeControl(textOf(iKeys.offsetX), layer.offsetX, limits.minOffset, limits.maxOffset, 1, (offsetX) => patchLayer((l) =>
        {
            l.offsetX = Math.round(offsetX);
        })),
        buildRangeControl(textOf(iKeys.offsetY), layer.offsetY, limits.minOffset, limits.maxOffset, 1, (offsetY) => patchLayer((l) =>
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
            buildRangeControl(textOf(iKeys.speedX), layer.loop.speedX, limits.minSpeed, limits.maxSpeed, 1, (speedX) => patchLayer((l) =>
            {
                l.loop.speedX = Math.round(speedX);
            })),
            buildRangeControl(textOf(iKeys.speedY), layer.loop.speedY, limits.minSpeed, limits.maxSpeed, 1, (speedY) => patchLayer((l) =>
            {
                l.loop.speedY = Math.round(speedY);
            })),
            buildRangeControl(textOf(iKeys.durationMs), layer.loop.durationMs, limits.minDuration, limits.maxDuration, limits.durationStep, (durationMs) => patchLayer((l) =>
            {
                l.loop.durationMs = Math.round(durationMs);
            })),
        );
        const repXWrap = El(tags.label, classes.toggleLabel);
        const repX = El(tags.input, strings.empty);
        repX.type = inputTypes.checkbox;
        repX.checked = Boolean(layer.loop.repeatX);
        repX.addEventListener(DomEvent.Change, () => patchLayer((l) =>
        {
            l.loop.repeatX = repX.checked;
        }));
        repXWrap.append(repX, El(tags.span, strings.empty, textOf(iKeys.repeatX)));
        const repYWrap = El(tags.label, classes.toggleLabel);
        const repY = El(tags.input, strings.empty);
        repY.type = inputTypes.checkbox;
        repY.checked = Boolean(layer.loop.repeatY);
        repY.addEventListener(DomEvent.Change, () => patchLayer((l) =>
        {
            l.loop.repeatY = repY.checked;
        }));
        repYWrap.append(repY, El(tags.span, strings.empty, textOf(iKeys.repeatY)));
        block.append(repXWrap, repYWrap);
    }
    return block;
}

function buildRightColumn(layer)
{
    const col = El(tags.div, classes.colRight);
    const linksBlock = El(tags.div, classes.block);
    const linkRow = El(tags.div, classes.pills);
    linkRow.append(
        btn(textOf(iKeys.openOverrides), classes.btn, () => OpenCodeLocation({ file: codeFiles.overrides })),
        btn(textOf(iKeys.openLocations), classes.btn, () => OpenCodeLocation({ file: codeFiles.locationPresentation })),
        btn(textOf(iKeys.openEnvironments), classes.btn, () => OpenCodeLocation({ file: codeFiles.environments })),
        btn(textOf(iKeys.openSeats), classes.btn, () => OpenCodeLocation({ file: codeFiles.seats })),
    );
    linksBlock.append(El(tags.div, classes.panelTitle, textOf(iKeys.sourceLinksTitle)), linkRow);
    const jsonBlock = El(tags.div, classes.block);
    jsonBlock.append(
        El(tags.div, classes.panelTitle, textOf(iKeys.liveJsonTitle)),
        El(
            tags.pre,
            classes.jsonPre,
            JSON.stringify(CurrentBackdropOverrideTable(), null, limits.jsonIndent),
        ),
    );
    col.append(buildLayerInspector(layer), linksBlock, jsonBlock);
    return col;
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
    const root = El(tags.div, classes.root);
    const workspace = El(tags.div, classes.workspace);
    workspace.append(
        buildLeftColumn(state, scene, layer),
        buildCenterColumn(state, scene, layer),
        buildRightColumn(layer),
    );
    root.append(buildToolbar(state), workspace);
    hostBody.replaceChildren(root);
}

/** Draws the Unity-style Combat Backdrop & Map Layer Studio inside pane X:backdrops. */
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
