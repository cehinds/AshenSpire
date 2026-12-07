// Unity-style 3-column Sprite & Animation Studio pane (X:sprites):
// Left: Sprite / Animation Set / Trigger / Reference Model Gallery (draggable cards).
// Center: Interactive <canvas> Combat Rig Stage (draggable foot anchor, layers, playback) + Timeline.
// Right: Animation Groups, Trigger pills, Combat Scale & Anchor controls, Code links, and Live JSON.
import classesData from '../../../../../content/source/classes.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { RevealPane } from '../hosted/revealPane.js';
import { OpenCodeLocation } from '../character/characterCodeNav.js';
import { SearchablePicker } from '../character/characterUiHelpers.js';
import {
    AllSpriteActors,
    BuildSpriteCatalog,
    FilterSpriteCatalog,
} from './spriteCatalogModel.js';
import {
    ActiveSpriteGroup,
    CurrentSpriteRigTable,
    MutateActorRig,
    PatchSpriteUi,
    PushSpriteRigLive,
    ResetActorRig,
    SaveSpriteRigToDisk,
    SelectSpriteActor,
    SpriteStudioState,
    SubscribeSpriteStudio,
    TestSpriteRigInCombat,
    UndoSpriteStudio,
} from './spriteStudioStore.js';
import { CreateSpriteStudioCanvas } from './spriteStudioStage.js';
import { BuildSpriteTimeline } from './spriteStudioTimeline.js';
import config from './spriteStudioConfig.json' with { type: 'json' };
import textKeys from './spriteStudioTextKeys.json' with { type: 'json' };

const {
    paneId,
    codeFiles,
    triggers,
    galleryModes,
    galleryKinds,
    classFilterEnemy,
    playbackSpeeds,
    layerKeys,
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
    gallery: gKeys,
    stage: stKeys,
    inspector: iKeys,
} = textKeys;

let cachedCatalog = null;
let cachedActors = null;
let playTimer = null;
let hostBody = null;
let subscribed = false;

function textOf(subKey, tokens)
{
    return StudioText([config.textPrefix, subKey].join(separators.dot), tokens);
}

function catalogOf()
{
    cachedCatalog ??= BuildSpriteCatalog();
    return cachedCatalog;
}

function actorsOf()
{
    cachedActors ??= AllSpriteActors();
    return cachedActors;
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

function stopPlayback()
{
    if (playTimer)
    {
        clearTimeout(playTimer);
        playTimer = null;
    }
}

function schedulePlayback(state, frames)
{
    stopPlayback();
    if (!state.playing || frames.length <= 1)
    {
        return;
    }
    const frame = frames[state.frameIndex] ?? frames[0];
    const baseMs = Number(frame?.durationMs) || limits.defaultFrameMs;
    const waitMs = Math.max(limits.minFrameMs, Math.round(baseMs / (state.speed || 1)));
    playTimer = setTimeout(() =>
    {
        playTimer = null;
        if (!SpriteStudioState().playing)
        {
            return;
        }
        const nextIdx = (SpriteStudioState().frameIndex + 1) % frames.length;
        PatchSpriteUi({ frameIndex: nextIdx });
    }, waitMs);
}

function buildToolbar(state, actorInfo)
{
    const bar = El(tags.div, classes.toolbar);
    const picker = SearchablePicker({
        placeholder: textOf(tbKeys.actorPlaceholder),
        ariaLabel: textOf(tbKeys.actorLabel),
        items: actorsOf().map((item) => ({
            id: item.id,
            label: item.label,
            sub: item.classId,
        })),
        value: state.actorId,
        onPick: (picked) =>
        {
            if (picked)
            {
                SelectSpriteActor(picked);
            }
        },
    });
    const toggleWrap = El(tags.label, classes.toggleLabel);
    toggleWrap.title = textOf(tbKeys.paintedTip);
    const check = El(tags.input, strings.empty);
    check.type = inputTypes.checkbox;
    check.checked = Boolean(state.usePaintedEquipment);
    check.addEventListener(DomEvent.Change, () =>
    {
        PatchSpriteUi({ usePaintedEquipment: check.checked });
        PushSpriteRigLive();
    });
    toggleWrap.append(check, El(tags.span, strings.empty, textOf(tbKeys.paintedToggle)));
    const tools = El(tags.div, classes.toolbarGroup);
    tools.append(
        btn(glyphs.undo, classes.btn, () => UndoSpriteStudio(), textOf(tbKeys.undo)),
        btn(textOf(tbKeys.resetActor), classes.btn, () =>
        {
            if (ResetActorRig(state.actorId))
            {
                PushSpriteRigLive();
                WorkspaceToast(textOf(tbKeys.resetToast, { actor: state.actorId }), null);
            }
        }),
        btn(textOf(tbKeys.viewCode), classes.btn, () => OpenCodeLocation(
            {
                file: codeFiles.overrides,
                anchor: state.actorId,
            },
            state.actorId,
        )),
        btn(textOf(tbKeys.save), classes.primaryBtn, async () =>
        {
            const res = await SaveSpriteRigToDisk();
            PushSpriteRigLive();
            const key = res.savedToFile
                ? tbKeys.savedToast
                : tbKeys.savedDraftToast;
            WorkspaceToast(textOf(key, { actor: state.actorId }), null);
        }),
        btn(textOf(tbKeys.testLive), classes.primaryBtn, () =>
        {
            TestSpriteRigInCombat(Boolean(actorInfo?.isEnemy));
            WorkspaceToast(textOf(tbKeys.pushedLiveToast, { actor: state.actorId }), null);
        }),
    );
    bar.append(picker, toggleWrap, tools);
    return bar;
}

function buildGalleryCard(item)
{
    const card = El(tags.div, classes.galleryCard);
    if (item.file)
    {
        card.dataset[attributes.spriteFile] = item.file;
        card.draggable = true;
        card.addEventListener(events.dragStart, (event) =>
        {
            event.dataTransfer?.setData(dragMime.sprite, JSON.stringify({
                file: item.file,
                label: item.label,
                classId: item.classId,
                modelId: item.modelId,
            }));
            event.dataTransfer?.setData(dragMime.text, item.file);
        });
    }
    card.addEventListener(DomEvent.Click, () =>
    {
        if (item.actorId)
        {
            SelectSpriteActor(item.actorId, item.groupId || strings.empty);
        }
    });
    const thumb = El(tags.div, classes.galleryThumb);
    if (item.file)
    {
        const img = El(tags.img, strings.empty);
        img.src = item.file;
        img.alt = item.label;
        img.addEventListener(events.error, () =>
        {
            img.hidden = true;
        });
        thumb.append(img);
    }
    const badges = El(tags.div, classes.galleryBadges);
    badges.append(El(tags.span, classes.badgeAccent, textOf(gKeys.badges[item.kind])));
    if (item.classId)
    {
        badges.append(El(tags.span, classes.badge, item.classId));
    }
    if (item.count)
    {
        const key = item.kind === galleryKinds.triggers
            ? gKeys.badges.actorsCount
            : gKeys.badges.framesCount;
        badges.append(El(tags.span, classes.badge, textOf(key, { count: item.count })));
    }
    card.append(thumb, El(tags.div, classes.galleryName, item.label), badges);
    return card;
}

function buildGalleryColumn(state)
{
    const col = El(tags.div, classes.colLeft);
    const items = FilterSpriteCatalog(catalogOf(), {
        mode: state.galleryMode,
        classId: state.galleryClass,
        query: state.galleryQuery,
    });
    const head = El(tags.div, classes.panelHead);
    head.append(
        El(tags.span, classes.panelTitle, textOf(gKeys.title)),
        El(tags.span, classes.panelMeta, textOf(gKeys.count, { count: items.length })),
    );
    const pills = El(tags.div, classes.pills);
    for (const mode of galleryModes)
    {
        const pBtn = btn(textOf(gKeys.modes[mode]), classes.pillBtn, () =>
        {
            PatchSpriteUi({ galleryMode: mode });
        });
        pBtn.dataset[attributes.galleryMode] = mode;
        pBtn.classList.toggle(classes.active, state.galleryMode === mode);
        pills.append(pBtn);
    }
    const searchRow = El(tags.div, classes.searchRow);
    const search = El(tags.input, classes.input);
    search.type = inputTypes.text;
    search.placeholder = textOf(gKeys.searchPlaceholder);
    search.value = state.galleryQuery;
    search.addEventListener(DomEvent.Input, () => PatchSpriteUi({ galleryQuery: search.value }));
    const clsSelect = El(tags.select, classes.select);
    const clsOpts = [
        { value: strings.empty, label: textOf(gKeys.allClasses) },
        ...(classesData ?? []).map((cls) => ({ value: cls.id, label: cls.name || cls.id })),
        { value: classFilterEnemy, label: textOf(gKeys.enemyClass) },
    ];
    for (const optItem of clsOpts)
    {
        const opt = El(tags.option, strings.empty, optItem.label);
        opt.value = optItem.value;
        opt.selected = optItem.value === state.galleryClass;
        clsSelect.append(opt);
    }
    clsSelect.addEventListener(DomEvent.Change, () => PatchSpriteUi({ galleryClass: clsSelect.value }));
    searchRow.append(search, clsSelect);
    const grid = El(tags.div, classes.galleryGrid);
    if (!items.length)
    {
        grid.append(El(tags.div, classes.muted, textOf(gKeys.empty)));
    }
    else
    {
        items.forEach((item) => grid.append(buildGalleryCard(item)));
    }
    col.append(head, pills, searchRow, El(tags.div, classes.panelMeta, textOf(gKeys.dragHint)), grid);
    return col;
}

function buildStageColumn(state, actorInfo, rig, groupId, group)
{
    const col = El(tags.div, classes.colCenter);
    const frames = group?.frames ?? [];
    const activeFrame = frames[state.frameIndex] ?? frames[0] ?? null;
    const prevFrame = state.frameIndex > 0
        ? frames[state.frameIndex - 1]
        : null;
    const totalMs = frames.reduce((acc, f) => acc + (Number(f.durationMs) || limits.defaultFrameMs), 0);
    const metaEl = El(tags.span, classes.panelMeta, [
        textOf(stKeys.anchorReadout, { x: rig.anchorX, y: rig.anchorY }),
        textOf(stKeys.scaleReadout, { scale: Number(rig.combatScale || 1).toFixed(limits.scaleDecimals) }),
        textOf(stKeys.totalMsReadout, { ms: totalMs }),
    ].join(separators.comma));
    const head = El(tags.div, classes.panelHead);
    head.append(
        El(tags.span, classes.panelTitle, textOf(stKeys.title)),
        metaEl,
    );
    const stageWrap = El(tags.div, classes.stageWrap);
    const canvasStage = CreateSpriteStudioCanvas({
        missingLabel: textOf(stKeys.missingFrame),
        onAnchorPreview: (nextX, nextY) =>
        {
            metaEl.textContent = [
                textOf(stKeys.anchorReadout, { x: nextX, y: nextY }),
                textOf(stKeys.scaleReadout, { scale: Number(rig.combatScale || 1).toFixed(limits.scaleDecimals) }),
                textOf(stKeys.totalMsReadout, { ms: totalMs }),
            ].join(separators.comma);
        },
        onAnchorDrag: (nextX, nextY) =>
        {
            MutateActorRig((draft) =>
            {
                draft.anchorX = nextX;
                draft.anchorY = nextY;
            });
            PushSpriteRigLive();
        },
    });
    canvasStage.render({
        rig,
        frame: activeFrame,
        prevFrame,
        idleFile: actorInfo?.idleFile || strings.empty,
        layers: state.layers,
    });
    stageWrap.append(
        canvasStage.node,
        El(tags.div, classes.stageHud, textOf(stKeys.dragAnchorHint)),
    );
    const layerBar = El(tags.div, classes.layerBar);
    for (const key of layerKeys)
    {
        const lBtn = btn(textOf(stKeys.layers[key]), classes.pillBtn, () =>
        {
            PatchSpriteUi({
                layers: {
                    ...state.layers,
                    [key]: !state.layers[key],
                },
            });
        });
        lBtn.dataset[attributes.layerKey] = key;
        lBtn.classList.toggle(classes.active, Boolean(state.layers[key]));
        layerBar.append(lBtn);
    }
    const controls = El(tags.div, classes.stageControls);
    const playBtn = btn(
        state.playing
            ? glyphs.pause
            : glyphs.play,
        classes.btn,
        () => PatchSpriteUi({ playing: !state.playing }),
        textOf(state.playing ? stKeys.pause : stKeys.play),
    );
    const prevBtn = btn(glyphs.prev, classes.btn, () =>
    {
        const len = Math.max(1, frames.length);
        PatchSpriteUi({
            playing: false,
            frameIndex: (state.frameIndex - 1 + len) % len,
        });
    }, textOf(stKeys.prev));
    const nextBtn = btn(glyphs.next, classes.btn, () =>
    {
        const len = Math.max(1, frames.length);
        PatchSpriteUi({
            playing: false,
            frameIndex: (state.frameIndex + 1) % len,
        });
    }, textOf(stKeys.next));
    const readout = El(tags.span, classes.panelMeta, textOf(stKeys.frameReadout, {
        current: frames.length ? state.frameIndex + 1 : 0,
        total: frames.length,
    }));
    const speedPills = El(tags.div, classes.pills);
    for (const spd of playbackSpeeds)
    {
        const sBtn = btn([spd, strings.xSuffix].join(strings.empty), classes.pillBtn, () =>
        {
            PatchSpriteUi({ speed: spd });
        });
        sBtn.dataset[attributes.speedVal] = String(spd);
        sBtn.classList.toggle(classes.active, state.speed === spd);
        speedPills.append(sBtn);
    }
    controls.append(playBtn, prevBtn, nextBtn, readout, speedPills);
    schedulePlayback(state, frames);
    col.append(
        head,
        stageWrap,
        layerBar,
        controls,
        BuildSpriteTimeline(state.actorId, groupId, group, state.frameIndex),
    );
    return col;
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

function buildGroupsBlock(state, actorInfo, rig, groupId, group)
{
    const block = El(tags.div, classes.inspectorBlock);
    const head = El(tags.div, classes.panelHead);
    head.append(
        El(tags.span, classes.panelTitle, textOf(iKeys.groupsTitle)),
        btn(textOf(iKeys.newGroup), classes.btn, () =>
        {
            const count = Object.keys(rig.groups ?? {}).length + 1;
            const nextId = [strings.customGroupPrefix, count].join(strings.empty);
            MutateActorRig((draft) =>
            {
                draft.groups[nextId] = {
                    label: textOf(iKeys.newGroupDefault, { index: count }),
                    classId: actorInfo?.classId || state.actorId,
                    referenceModel: actorInfo?.id || state.actorId,
                    triggers: [],
                    frames: [
                        {
                            file: actorInfo?.idleFile || strings.empty,
                            durationMs: limits.defaultFrameMs,
                            weight: 1,
                            scale: 1,
                            offsetX: 0,
                            offsetY: 0,
                            isContact: false,
                        },
                    ],
                };
            });
            PatchSpriteUi({
                groupId: nextId,
                frameIndex: 0,
            });
        }),
    );
    const list = El(tags.div, classes.groupList);
    for (const [id, entry] of Object.entries(rig.groups ?? {}))
    {
        const gBtn = btn(entry.label || id, classes.groupRow, () =>
        {
            PatchSpriteUi({
                groupId: id,
                frameIndex: 0,
                playing: false,
            });
        });
        gBtn.dataset[attributes.groupId] = id;
        gBtn.classList.toggle(classes.active, id === groupId);
        list.append(gBtn);
    }
    block.append(head, list);
    if (group)
    {
        const nameField = El(tags.div, classes.field);
        const nameInput = El(tags.input, classes.input);
        nameInput.type = inputTypes.text;
        nameInput.value = group.label || groupId;
        nameInput.addEventListener(DomEvent.Change, () =>
        {
            MutateActorRig((draft) =>
            {
                if (draft.groups[groupId])
                {
                    draft.groups[groupId].label = nameInput.value.trim() || groupId;
                }
            });
        });
        nameField.append(El(tags.label, classes.fieldLabel, textOf(iKeys.groupNameLabel)), nameInput);
        const trigWrap = El(tags.div, classes.triggerGrid);
        for (const trig of triggers)
        {
            const on = (group.triggers ?? []).includes(trig);
            const tBtn = btn(
                textOf([iKeys.triggersPrefix, trig].join(separators.dot)),
                classes.pillBtn,
                () =>
                {
                    MutateActorRig((draft) =>
                    {
                        const target = draft.groups[groupId];
                        if (!target)
                        {
                            return;
                        }
                        const set = new Set(target.triggers ?? []);
                        if (set.has(trig))
                        {
                            set.delete(trig);
                        }
                        else
                        {
                            set.add(trig);
                        }
                        target.triggers = [...set];
                    });
                    PushSpriteRigLive();
                },
            );
            tBtn.dataset[attributes.triggerKey] = trig;
            tBtn.classList.toggle(classes.active, on);
            trigWrap.append(tBtn);
        }
        block.append(
            nameField,
            El(tags.div, classes.fieldLabel, textOf(iKeys.triggersTitle)),
            trigWrap,
        );
    }
    return block;
}

function buildInspectorColumn(state, actorInfo, rig, groupId, group)
{
    const col = El(tags.div, classes.colRight);
    const rigBlock = El(tags.div, classes.inspectorBlock);
    rigBlock.append(
        El(tags.div, classes.panelTitle, textOf(iKeys.rigTitle)),
        buildRangeControl(
            textOf(iKeys.combatScale),
            rig.combatScale,
            limits.minScale,
            limits.maxScale,
            limits.scaleStep,
            (val) =>
            {
                MutateActorRig((draft) =>
                {
                    draft.combatScale = val;
                });
                PushSpriteRigLive();
            },
        ),
        buildRangeControl(
            textOf(iKeys.anchorX),
            rig.anchorX,
            limits.minAnchor,
            limits.maxAnchor,
            1,
            (val) =>
            {
                MutateActorRig((draft) =>
                {
                    draft.anchorX = Math.round(val);
                });
                PushSpriteRigLive();
            },
        ),
        buildRangeControl(
            textOf(iKeys.anchorY),
            rig.anchorY,
            limits.minAnchor,
            limits.maxAnchor,
            1,
            (val) =>
            {
                MutateActorRig((draft) =>
                {
                    draft.anchorY = Math.round(val);
                });
                PushSpriteRigLive();
            },
        ),
    );
    const linksBlock = El(tags.div, classes.inspectorBlock);
    linksBlock.append(El(tags.div, classes.panelTitle, textOf(iKeys.sourceLinksTitle)));
    const linkRow = El(tags.div, classes.pills);
    linkRow.append(
        btn(textOf(iKeys.openOverrides), classes.btn, () => OpenCodeLocation({ file: codeFiles.overrides })),
        btn(textOf(iKeys.openEquipment), classes.btn, () => OpenCodeLocation({ file: codeFiles.equipmentAnimations })),
        btn(textOf(iKeys.openActionAnims), classes.btn, () => OpenCodeLocation({ file: codeFiles.actionAnimations })),
        btn(textOf(iKeys.openDefeated), classes.btn, () => OpenCodeLocation({ file: codeFiles.defeatedArt })),
    );
    linksBlock.append(linkRow);
    const jsonBlock = El(tags.div, classes.inspectorBlock);
    jsonBlock.append(
        El(tags.div, classes.panelTitle, textOf(iKeys.liveJsonTitle)),
        El(
            tags.pre,
            classes.jsonPre,
            JSON.stringify(CurrentSpriteRigTable(), null, limits.jsonIndent),
        ),
    );
    col.append(
        buildGroupsBlock(state, actorInfo, rig, groupId, group),
        rigBlock,
        linksBlock,
        jsonBlock,
    );
    return col;
}

function redraw()
{
    if (!hostBody)
    {
        stopPlayback();
        return;
    }
    const state = SpriteStudioState();
    const actorInfo = actorsOf().find((item) => item.id === state.actorId) ?? actorsOf()[0];
    const { rig, groupId, group } = ActiveSpriteGroup();
    const root = El(tags.div, classes.root);
    const workspace = El(tags.div, classes.workspace);
    workspace.append(
        buildGalleryColumn(state),
        buildStageColumn(state, actorInfo, rig, groupId, group),
        buildInspectorColumn(state, actorInfo, rig, groupId, group),
    );
    root.append(buildToolbar(state, actorInfo), workspace);
    hostBody.replaceChildren(root);
}

/** Draws the Sprite & Animation Studio workspace inside pane X:sprites. */
export function DrawSpriteStudioPane(body)
{
    hostBody = body;
    if (!subscribed)
    {
        subscribed = true;
        SubscribeSpriteStudio(redraw);
    }
    redraw();
}

/** Opens the Sprite Studio pane focused on `actorId` (called from Character Inspector). */
export function OpenSpriteStudioForActor(actorId)
{
    if (actorId)
    {
        SelectSpriteActor(actorId);
    }
    RevealPane(paneId);
}
