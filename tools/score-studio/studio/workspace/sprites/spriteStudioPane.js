// Unity-style 3-column Sprite & Animation Studio V2 pane (X:sprites):
// - Toolbar: Actor picker, Stage vs. Lineup Audit view toggle, Split Beside Playtest, A/B Stock
//   Compare, Undo/Redo, clickable Unsaved Diff modal, Save JSON, View JSON, Test Live in Combat.
// - Center Stage: 2-handle anchor + pose-scale gizmo, Idle Ghost + Head Caliper, Backdrop & Opponent
//   context, Strike Reach guide, Auto-Ground Feet, keyboard shortcuts, and Drag-and-Drop Timeline.
// - Right Inspector: Pose Presets (Standing/Guard/Lunge/Squat/Leap/Defeated), Lock Idle Pixel
//   Density, Group Pose Scale, Class Inheritance + Apply to Class Default, Frame Transform,
//   Pre-Save Contract Check, Code links, and Live JSON.
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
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
    ActorInheritanceInfo,
    ApplyCalibrationToClassDefault,
    CanRedoSpriteStudio,
    CanUndoSpriteStudio,
    CurrentSpriteRigTable,
    MutateActorRig,
    PatchSpriteUi,
    PushSpriteRigLive,
    RedoSpriteStudio,
    ResetActorRig,
    SaveSpriteRigToDisk,
    SelectSpriteActor,
    SplitSpriteStudioBesidePlaytest,
    SpriteStudioDiff,
    SpriteStudioState,
    SpriteGroupSelection,
    SpriteStudioValidationIssues,
    SubscribeSpriteStudio,
    TestSpriteRigInCombat,
    UndoSpriteStudio,
} from './spriteStudioStore.js';
import {
    BuildSpriteLineupView,
    CachedSpriteBounds,
    CreateSpriteStudioCanvas,
    PrepareSpriteStudioSelection,
    ReleaseSpriteImageCallback,
} from './spriteStudioStage.js';
import {
    ClassRows,
    FramePlacement,
    StockRigOverrides,
    SpritePlayerSources,
} from './spriteGameContent.js';
import { HostElement, HostedElementOf } from '../hosted/hostElement.js';
import { CreateSpriteSourcePaneSession } from './spriteSourcePaneSession.js';
import { SpriteFrameQuery } from './spriteSourceSelection.js';
import { AnalyzeFrameAnomalies } from './spriteRigAnalysis.js';
import { BuildSpriteTimeline } from './spriteStudioTimeline.js';
import config from './spriteStudioConfig.json' with { type: 'json' };
import textKeys from './spriteStudioTextKeys.json' with { type: 'json' };
import sourcePaneConfig from './spriteSourcePaneConfig.json' with { type: 'json' };

const {
    paneId,
    viewModes,
    defaults,
    codeFiles,
    posePresets,
    triggers,
    galleryModes,
    galleryKinds,
    classFilterEnemy,
    playbackSpeeds,
    layerKeys,
    limits,
    analysis,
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
    gallery: gKeys,
    stage: stKeys,
    inspector: iKeys,
    diffModal: dKeys,
} = textKeys;

const ZERO = defaults.anchorX;
const ONE = defaults.combatScale;

let cachedCatalog = null;
let cachedActors = null;
let currentPane = null;
let catalogProvider = null;
const paneOwners = new WeakMap();

function textOf(subKey, tokens)
{
    return StudioText([config.textPrefix, subKey].join(separators.dot), tokens);
}

function sourceText(key, tokens)
{
    return textOf([sourcePaneConfig.textPrefix, key].join(separators.dot), tokens);
}

function sourceRasterStatus(pane, report)
{
    const ready = Boolean(report.loaded);
    const state = ready
        ? pane.groupReady
            ? sourcePaneConfig.rasterStates.ready
            : sourcePaneConfig.rasterStates.waiting
        : sourcePaneConfig.rasterStates.unavailable;
    const key = ready
        ? pane.groupReady
            ? sourcePaneConfig.text.rasterReady
            : sourcePaneConfig.text.rasterWaiting
        : sourcePaneConfig.text.rasterUnavailable;
    if (pane.sourceStatus)
    {
        pane.sourceStatus.dataset[sourcePaneConfig.attributes.raster] = state;
        pane.sourceStatus.textContent = sourceText(key, {
            file: report.placement?.frame.path || strings.empty,
        });
    }
}

function buildSourceProfileControl(session, state)
{
    const profile = El(DomTag.Select, classes.select);
    profile.setAttribute(DomAttr.ariaLabel, sourceText(sourcePaneConfig.text.profile));
    profile.dataset[sourcePaneConfig.attributes.profileId] = state.previewProfileId;
    for (const choice of session.profiles)
    {
        const option = El(
            DomTag.Option,
            strings.empty,
            sourceText(choice.kind, { weapon: choice.weaponProfile }),
        );
        option.value = choice.id;
        option.selected = choice.id === state.previewProfileId;
        profile.append(option);
    }
    profile.value = state.previewProfileId;
    profile.addEventListener(DomEvent.Change, () => PatchSpriteUi({
        previewProfileId: profile.value,
        frameIndex: ZERO,
        playing: false,
    }));
    return profile;
}

function buildSourceOriginControl(state, selection)
{
    const origin = El(DomTag.Select, classes.select);
    origin.setAttribute(DomAttr.ariaLabel, sourceText(sourcePaneConfig.text.origin));
    const rawReady = El(DomTag.Option, strings.empty, sourceText(sourcePaneConfig.text.rawReady));
    rawReady.value = strings.empty;
    origin.append(rawReady);
    for (const stance of Object.keys(selection.sourceContext?.assembly.heldFrames || {}))
    {
        const option = El(
            DomTag.Option,
            strings.empty,
            sourceText(sourcePaneConfig.text.held, { stance }),
        );
        option.value = stance;
        origin.append(option);
    }
    origin.value = state.previewOriginStance || strings.empty;
    origin.dataset[sourcePaneConfig.attributes.origin] = origin.value;
    origin.addEventListener(DomEvent.Change, () => PatchSpriteUi({
        previewOriginStance: origin.value || null,
        frameIndex: ZERO,
        playing: false,
    }));
    return origin;
}

function sourceProfilePair(session)
{
    const none = sourceText(sourcePaneConfig.text.none);
    const pair = El(
        DomTag.Span,
        classes.panelMeta,
        sourceText(sourcePaneConfig.text.pair, {
            weapon: session.profile.weaponProfile || none,
            smash: session.profile.smashProfile || none,
        }),
    );
    pair.dataset[sourcePaneConfig.attributes.weaponProfile] = session.profile.weaponProfile
        || strings.empty;
    pair.dataset[sourcePaneConfig.attributes.smashProfile] = session.profile.smashProfile
        || strings.empty;
    return pair;
}

function sourceBankStatus(session, selection)
{
    const none = sourceText(sourcePaneConfig.text.none);
    const mode = session.provider.current.mode;
    const phase = session.provider.state.phase;
    const status = El(
        DomTag.Span,
        classes.panelMeta,
        sourceText(sourcePaneConfig.text.bank, {
            mode: sourceText(mode || sourcePaneConfig.text.preparing),
            phase,
            selected: session.provider.state.selectedSets?.join(separators.comma) || none,
            blocked: session.provider.state.blockedSets?.join(separators.comma) || none,
        }),
    );
    status.dataset[sourcePaneConfig.attributes.mode] = mode || strings.empty;
    status.dataset[sourcePaneConfig.attributes.phase] = phase;
    status.dataset[sourcePaneConfig.attributes.groupOrigin] = selection.groupOrigin;
    return status;
}

function buildSourceControls(pane, state, selection)
{
    pane.sourceStatus = null;
    const wrap = El(DomTag.Div, classes.toolbarGroup);
    const session = pane.session;
    if (!session.provider)
    {
        wrap.append(El(DomTag.Span, classes.panelMeta, sourceText(sourcePaneConfig.text.generic)));
        return wrap;
    }
    pane.sourceStatus = El(DomTag.Span, classes.panelMeta);
    wrap.append(
        buildSourceProfileControl(session, state),
        buildSourceOriginControl(state, selection),
        sourceProfilePair(session),
        btn(sourceText(sourcePaneConfig.text.refresh), classes.btn, () =>
        {
            void session.provider.refresh(state.rasterTier);
        }),
        sourceBankStatus(session, selection),
        pane.sourceStatus,
    );
    return wrap;
}

function catalogOf()
{
    const provider = SpritePlayerSources();
    if (catalogProvider !== provider)
    {
        catalogProvider = provider;
        cachedCatalog = null;
    }
    cachedCatalog ??= BuildSpriteCatalog();
    return cachedCatalog;
}

function actorsOf()
{
    if (!cachedActors?.length)
    {
        cachedActors = AllSpriteActors();
    }
    return cachedActors;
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

function mutateGroup(actorInfo, groupId, mutator)
{
    const actorId = actorInfo?.id || SpriteStudioState().actorId;
    MutateActorRig(mutator, actorId, {
        materializeGroupId: groupId,
        classId: actorInfo?.classId || actorId,
    });
}

function mutateActor(actorInfo, mutator)
{
    const actorId = actorInfo?.id || SpriteStudioState().actorId;
    MutateActorRig(mutator, actorId, { classId: actorInfo?.classId || actorId });
}

function sourceSelectionKey(pane, state, groupId = state.groupId)
{
    return JSON.stringify([
        state.actorId,
        pane.session.profileKey,
        state.previewProfileId,
        groupId,
        state.frameIndex,
        state.previewOriginStance,
        state.compareStock,
        state.viewMode,
    ]);
}

function openDiffDialog(actorId)
{
    const rows = SpriteStudioDiff();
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
                El(DomTag.Span, classes.galleryName, row.path),
            );
            list.append(line);
        }
    }
    const foot = El(DomTag.Div, classes.toolbarGroup);
    foot.append(
        btn(textOf(dKeys.saveNow), classes.primaryBtn, async () =>
        {
            const res = await SaveSpriteRigToDisk();
            PushSpriteRigLive();
            dlg.close();
            dlg.remove();
            const key = res.savedToFile
                ? tbKeys.savedToast
                : tbKeys.savedDraftToast;
            WorkspaceToast(textOf(key, { actor: actorId }), null);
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

function buildToolbar(state, actorInfo)
{
    const bar = El(DomTag.Div, classes.toolbar);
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
    const viewPills = El(DomTag.Div, classes.pills);
    const stageBtn = btn(textOf(tbKeys.stageView), classes.pillBtn, () =>
    {
        PatchSpriteUi({ viewMode: viewModes.stage });
    });
    stageBtn.dataset[attributes.viewMode] = viewModes.stage;
    stageBtn.classList.toggle(classes.active, state.viewMode === viewModes.stage);
    const lineupBtn = btn(textOf(tbKeys.lineupView), classes.pillBtn, () =>
    {
        PatchSpriteUi({ viewMode: viewModes.lineup });
    });
    lineupBtn.dataset[attributes.viewMode] = viewModes.lineup;
    lineupBtn.classList.toggle(classes.active, state.viewMode === viewModes.lineup);
    viewPills.append(stageBtn, lineupBtn);

    const toggleWrap = El(DomTag.Label, classes.toggleLabel);
    toggleWrap.title = textOf(tbKeys.paintedTip);
    const check = El(DomTag.Input, strings.empty);
    check.type = InputType.checkbox;
    check.checked = Boolean(state.usePaintedEquipment);
    check.addEventListener(DomEvent.Change, () =>
    {
        PatchSpriteUi({ usePaintedEquipment: check.checked });
        PushSpriteRigLive();
    });
    toggleWrap.append(check, El(DomTag.Span, strings.empty, textOf(tbKeys.paintedToggle)));

    const tools = El(DomTag.Div, classes.toolbarGroup);
    const diffCount = SpriteStudioDiff().length;
    if (diffCount > ZERO)
    {
        tools.append(
            btn(
                textOf(tbKeys.unsavedBadge, { count: diffCount }),
                classes.warnBtn,
                () => openDiffDialog(state.actorId),
                textOf(tbKeys.unsavedTip),
            ),
        );
    }
    const compareBtn = btn(
        [glyphs.compare, textOf(tbKeys.compareStock)].join(separators.space),
        classes.pillBtn,
        () => PatchSpriteUi({ compareStock: !state.compareStock }),
        textOf(tbKeys.compareStockTip),
    );
    compareBtn.classList.toggle(classes.active, Boolean(state.compareStock));
    const undoBtn = btn(glyphs.undo, classes.btn, () => UndoSpriteStudio(), textOf(tbKeys.undo));
    undoBtn.disabled = !CanUndoSpriteStudio();
    const redoBtn = btn(glyphs.redo, classes.btn, () => RedoSpriteStudio(), textOf(tbKeys.redo));
    redoBtn.disabled = !CanRedoSpriteStudio();

    tools.append(
        compareBtn,
        btn(
            [glyphs.split, textOf(tbKeys.splitPlaytest)].join(separators.space),
            classes.btn,
            () =>
            {
                SplitSpriteStudioBesidePlaytest();
                WorkspaceToast(textOf(tbKeys.splitToast), null);
            },
            textOf(tbKeys.splitPlaytestTip),
        ),
        undoBtn,
        redoBtn,
        btn(textOf(tbKeys.resetActor), classes.btn, () =>
        {
            if (ResetActorRig(state.actorId))
            {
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
    bar.append(picker, viewPills, toggleWrap, tools);
    return bar;
}

function buildGalleryCard(item)
{
    const card = El(DomTag.Div, classes.galleryCard);
    if (item.file)
    {
        card.dataset[attributes.spriteFile] = item.file;
        card.draggable = true;
        card.addEventListener(DomEvent.DragStart, (event) =>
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
    const thumb = El(DomTag.Div, classes.galleryThumb);
    if (item.file)
    {
        const img = El(DomTag.Image, strings.empty);
        img.src = item.file;
        img.alt = item.label;
        img.addEventListener(DomEvent.Error, () =>
        {
            img.hidden = true;
        });
        thumb.append(img);
    }
    const badges = El(DomTag.Div, classes.galleryBadges);
    badges.append(El(DomTag.Span, classes.badgeAccent, textOf(gKeys.badges[item.kind])));
    if (item.classId)
    {
        badges.append(El(DomTag.Span, classes.badge, item.classId));
    }
    if (item.count)
    {
        const key = item.kind === galleryKinds.triggers
            ? gKeys.badges.actorsCount
            : gKeys.badges.framesCount;
        badges.append(El(DomTag.Span, classes.badge, textOf(key, { count: item.count })));
    }
    card.append(thumb, El(DomTag.Div, classes.galleryName, item.label), badges);
    return card;
}

function buildGalleryColumn(state)
{
    const col = El(DomTag.Div, classes.colLeft);
    const items = FilterSpriteCatalog(catalogOf(), {
        mode: state.galleryMode,
        classId: state.galleryClass,
        query: state.galleryQuery,
    });
    const head = El(DomTag.Div, classes.panelHead);
    head.append(
        El(DomTag.Span, classes.panelTitle, textOf(gKeys.title)),
        El(DomTag.Span, classes.panelMeta, textOf(gKeys.count, { count: items.length })),
    );
    const pills = El(DomTag.Div, classes.pills);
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
    const searchRow = El(DomTag.Div, classes.searchRow);
    const search = El(DomTag.Input, classes.input);
    search.type = InputType.text;
    search.placeholder = textOf(gKeys.searchPlaceholder);
    search.value = state.galleryQuery;
    search.addEventListener(DomEvent.Input, () => PatchSpriteUi({ galleryQuery: search.value }));
    const clsSelect = El(DomTag.Select, classes.select);
    const clsOpts = [
        { value: strings.empty, label: textOf(gKeys.allClasses) },
        ...ClassRows().map((cls) => ({ value: cls.id, label: cls.name || cls.id })),
        { value: classFilterEnemy, label: textOf(gKeys.enemyClass) },
    ];
    for (const optItem of clsOpts)
    {
        const opt = El(DomTag.Option, strings.empty, optItem.label);
        opt.value = optItem.value;
        opt.selected = optItem.value === state.galleryClass;
        clsSelect.append(opt);
    }
    clsSelect.addEventListener(
        DomEvent.Change,
        () => PatchSpriteUi({ galleryClass: clsSelect.value }),
    );
    searchRow.append(search, clsSelect);
    const grid = El(DomTag.Div, classes.galleryGrid);
    if (!items.length)
    {
        grid.append(El(DomTag.Div, classes.muted, textOf(gKeys.empty)));
    }
    else
    {
        items.forEach((item) => grid.append(buildGalleryCard(item)));
    }
    const dragHint = El(DomTag.Div, classes.panelMeta, textOf(gKeys.dragHint));
    col.append(head, pills, searchRow, dragHint, grid);
    return col;
}

function canvasOf(pane, handlers)
{
    pane.stageHandlers = handlers;
    pane.mainCanvas ??= CreateSpriteStudioCanvas({
        missingLabel: textOf(stKeys.missingFrame),
        pendingLabel: sourceText(sourcePaneConfig.text.rasterUnavailable),
        onDragStart: () => pane.session.beginDrag(pane.selection),
        onDragCancel: pane.queue,
        onAnchorDrag: (...args) => pane.stageHandlers.onAnchorDrag?.(...args),
        onAnchorPreview: (...args) => pane.stageHandlers.onAnchorPreview?.(...args),
        onScaleDrag: (...args) => pane.stageHandlers.onScaleDrag?.(...args),
        onScalePreview: (...args) => pane.stageHandlers.onScalePreview?.(...args),
        onAnalysis: report =>
        {
            sourceRasterStatus(pane, report);
            pane.stageHandlers.onAnalysis?.(report);
        },
    });
    return pane.mainCanvas;
}

function buildStageColumn(state, actorInfo, rig, groupId, group, pane, metadata)
{
    const col = El(DomTag.Div, classes.colCenter);
    const interactionKey = sourceSelectionKey(pane, state, groupId);
    const selection = SpriteFrameQuery(
        {
            ...metadata,
            interactionKey,
            isCurrent: () =>
                !pane.disposed
                && interactionKey === sourceSelectionKey(pane, SpriteStudioState()),
            actorId: actorInfo?.id || state.actorId,
            classId: actorInfo?.classId || state.actorId,
            rigTable: state.compareStock ? StockRigOverrides() : CurrentSpriteRigTable(),
            groupId,
            group,
            frameIndex: state.frameIndex,
            rasterTier: state.rasterTier,
            zoom: state.zoom,
            targetDurationMs: (group?.frames?.length || ZERO) * limits.defaultFrameMs,
        },
        group?.frames?.[state.frameIndex],
        state.frameIndex,
    );
    pane.selection = selection;
    pane.groupReady = PrepareSpriteStudioSelection(selection, pane.queue);
    const placement = FramePlacement(selection);
    const sourceControls = buildSourceControls(pane, state, selection);
    if (state.viewMode === viewModes.lineup)
    {
        pane.session.clock.stop();
        const lineup = BuildSpriteLineupView({
            ...selection,
            rig,
            activeGroupId: groupId,
            idleFile: actorInfo?.idleFile || strings.empty,
            pendingLabel: sourceText(sourcePaneConfig.text.rasterUnavailable),
            selectionForGroup: pickedGroupId =>
                SpriteGroupSelection(state.actorId, pickedGroupId, {
                    classId: actorInfo?.classId,
                    compareStock: state.compareStock,
                }),
            onSelectGroup: (pickedGroupId) => PatchSpriteUi({
                groupId: pickedGroupId,
                frameIndex: ZERO,
                viewMode: viewModes.stage,
            }),
            onApplyPreset: (targetGroupId, preset) =>
            {
                mutateGroup(actorInfo, targetGroupId, (draft) =>
                {
                    const target = draft.groups[targetGroupId];
                    if (target)
                    {
                        target.poseType = preset.id;
                        target.poseScale = preset.poseScale;
                        target.lockIdlePixelScale = Boolean(preset.lockIdlePixelScale);
                    }
                });
            },
        });
        pane.cleanupRender = () => lineup.Dispose();
        sourceRasterStatus(pane, { loaded: pane.groupReady, placement });
        col.append(
            sourceControls,
            lineup,
        );
        return col;
    }
    const frames = group?.frames ?? [];
    const activeFrame = frames[state.frameIndex] ?? frames[ZERO] ?? null;
    const prevFrame = state.frameIndex > ZERO
        ? frames[state.frameIndex - ONE]
        : null;
    const durations = placement?.durations.length
        ? placement.durations
        : frames.map(frame => Number(frame.durationMs) || limits.defaultFrameMs);
    const totalMs = durations.reduce((sum, duration) => sum + duration, ZERO);
    const poseRatio = Number(group?.poseScale) || defaults.poseScale;
    const formatMeta = (ax, ay, pRatio) =>
        [
            textOf(stKeys.anchorReadout, { x: ax, y: ay }),
            textOf(stKeys.scaleReadout, {
                scale: Number(rig.combatScale || ONE).toFixed(limits.scaleDecimals),
            }),
            textOf(stKeys.poseReadout, {
                pose: group?.poseType || defaults.poseType,
                ratio: Number(pRatio).toFixed(limits.scaleDecimals),
            }),
            textOf(stKeys.totalMsReadout, { ms: totalMs }),
        ].join(separators.comma);

    const metaEl = El(
        DomTag.Span,
        classes.panelMeta,
        formatMeta(rig.anchorX, rig.anchorY, poseRatio),
    );
    const caliperBadge = El(
        DomTag.Span,
        classes.badgeGood,
        textOf(stKeys.caliperMatch, {
            ratio: ONE.toFixed(limits.scaleDecimals),
        }),
    );
    const head = El(DomTag.Div, classes.panelHead);
    head.append(
        El(DomTag.Span, classes.panelTitle, textOf(stKeys.title)),
        caliperBadge,
        metaEl,
    );
    const opponentActor = actorsOf().find((item) => item.id === strings.defaultOpponentId)
        ?? actorsOf().find((item) => item.isEnemy && item.id !== state.actorId);
    const stageWrap = El(DomTag.Div, classes.stageWrap);
    const canvasStage = canvasOf(pane, {
        onAnchorPreview: (nextX, nextY) =>
        {
            metaEl.textContent = formatMeta(nextX, nextY, poseRatio);
        },
        onAnchorDrag: (nextX, nextY) =>
        {
            mutateActor(actorInfo, (draft) =>
            {
                draft.anchorX = nextX;
                draft.anchorY = nextY;
            });
        },
        onScalePreview: (nextPoseScale) =>
        {
            metaEl.textContent = formatMeta(rig.anchorX, rig.anchorY, nextPoseScale);
        },
        onScaleDrag: (nextPoseScale) =>
        {
            if (!groupId)
            {
                return;
            }
            mutateGroup(actorInfo, groupId, (draft) =>
            {
                if (draft.groups[groupId])
                {
                    draft.groups[groupId].poseScale = nextPoseScale;
                }
            });
        },
        onAnalysis: (report) =>
        {
            if (report.placement)
            {
                caliperBadge.className = classes.badge;
                caliperBadge.textContent = textOf(stKeys.placementStatus, {
                    status: report.placement.receipt.status,
                });
                return;
            }
            const matched = Math.abs(report.headRatio - ONE) <= analysis.caliperMatchTolerance;
            caliperBadge.className = matched
                ? classes.badgeGood
                : classes.badgeWarn;
            caliperBadge.textContent = textOf(
                matched ? stKeys.caliperMatch : stKeys.caliperDrift,
                { ratio: report.headRatio.toFixed(limits.scaleDecimals) },
            );
        },
    });
    canvasStage.render({
        ...selection,
        rig,
        group,
        frame: activeFrame,
        prevFrame,
        idleFile: actorInfo?.idleFile || strings.empty,
        opponentFile: opponentActor?.idleFile || strings.empty,
        layers: state.layers,
        compareStock: state.compareStock,
        interactive: pane.groupReady,
    });
    stageWrap.append(
        canvasStage.node,
        El(DomTag.Div, classes.stageHud, textOf(stKeys.dragAnchorHint)),
    );
    const layerBar = El(DomTag.Div, classes.layerBar);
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
    const controls = El(DomTag.Div, classes.stageControls);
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
        const len = Math.max(ONE, frames.length);
        PatchSpriteUi({
            playing: false,
            frameIndex: (state.frameIndex - ONE + len) % len,
        });
    }, textOf(stKeys.prev));
    const nextBtn = btn(glyphs.next, classes.btn, () =>
    {
        const len = Math.max(ONE, frames.length);
        PatchSpriteUi({
            playing: false,
            frameIndex: (state.frameIndex + ONE) % len,
        });
    }, textOf(stKeys.next));
    const autoGroundBtn = btn(
        [glyphs.ground, textOf(stKeys.autoGround)].join(separators.space),
        classes.btn,
        () =>
        {
            const report = AnalyzeFrameAnomalies(
                CachedSpriteBounds(activeFrame?.file),
                CachedSpriteBounds(actorInfo?.idleFile),
                poseRatio,
            );
            if (!report.autoGroundOffsetY && !report.autoCenterOffsetX)
            {
                WorkspaceToast(textOf(tbKeys.autoGroundNoneToast), null);
                return;
            }
            mutateGroup(actorInfo, groupId, (draft) =>
            {
                const target = draft.groups[groupId]?.frames?.[state.frameIndex];
                if (target)
                {
                    target.offsetY = report.autoGroundOffsetY;
                    target.offsetX = report.autoCenterOffsetX;
                }
            });
            WorkspaceToast(textOf(tbKeys.autoGroundToast, { dy: report.autoGroundOffsetY }), null);
        },
        textOf(stKeys.autoGroundTip),
    );
    const readout = El(
        DomTag.Span,
        classes.panelMeta,
        textOf(stKeys.frameReadout, {
            current: frames.length ? state.frameIndex + ONE : ZERO,
            total: frames.length,
        }),
    );
    const speedPills = El(DomTag.Div, classes.pills);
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
    const rasterPills = El(DomTag.Div, classes.pills);
    for (const tier of config.rasterTiers)
    {
        const tierButton = btn(
            textOf(stKeys.rasterTiers[tier]),
            classes.pillBtn,
            () => PatchSpriteUi({ rasterTier: tier }),
        );
        tierButton.dataset[attributes.rasterTier] = tier;
        tierButton.classList.toggle(classes.active, state.rasterTier === tier);
        rasterPills.append(tierButton);
    }
    const zoomPills = El(DomTag.Div, classes.pills);
    for (const zoom of config.stage.zoomOptions)
    {
        const zoomButton = btn(
            textOf(stKeys.zoom, { zoom }),
            classes.pillBtn,
            () => PatchSpriteUi({ zoom }),
        );
        zoomButton.dataset[attributes.zoom] = String(zoom);
        zoomButton.classList.toggle(classes.active, state.zoom === zoom);
        zoomPills.append(zoomButton);
    }
    controls.append(playBtn, prevBtn, nextBtn, readout, speedPills, rasterPills, zoomPills);
    if (!placement)
    {
        controls.append(autoGroundBtn);
    }
    pane.session.syncPlayback(selection, durations, pane.groupReady);
    const timeline = BuildSpriteTimeline(
        state.actorId,
        groupId,
        group,
        state.frameIndex,
        selection,
    );
    pane.cleanupRender = () => timeline.Dispose();
    col.append(
        sourceControls,
        head,
        stageWrap,
        layerBar,
        controls,
        timeline,
    );
    return col;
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

function buildGroupsBlock(state, actorInfo, rig, groupId, group)
{
    const block = El(DomTag.Div, classes.inspectorBlock);
    const head = El(DomTag.Div, classes.panelHead);
    head.append(
        El(DomTag.Span, classes.panelTitle, textOf(iKeys.groupsTitle)),
        btn(textOf(iKeys.newGroup), classes.btn, () =>
        {
            const count = Object.keys(rig.groups ?? {}).length + ONE;
            const nextId = [strings.customGroupPrefix, count].join(strings.empty);
            mutateGroup(actorInfo, nextId, (draft) =>
            {
                draft.groups[nextId] = {
                    label: textOf(iKeys.newGroupDefault, { index: count }),
                    classId: actorInfo?.classId || state.actorId,
                    poseType: defaults.poseType,
                    poseScale: defaults.poseScale,
                    lockIdlePixelScale: defaults.lockIdlePixelScale,
                    referenceModel: actorInfo?.id || state.actorId,
                    triggers: [],
                    frames: [
                        {
                            file: actorInfo?.idleFile || strings.empty,
                            durationMs: limits.defaultFrameMs,
                            weight: ONE,
                            scale: defaults.frameScale,
                            offsetX: defaults.offsetX,
                            offsetY: defaults.offsetY,
                            isContact: defaults.isContact,
                        },
                    ],
                };
            });
            PatchSpriteUi({
                groupId: nextId,
                frameIndex: ZERO,
            });
        }),
    );
    const list = El(DomTag.Div, classes.groupList);
    for (const [id, entry] of Object.entries(rig.groups ?? {}))
    {
        const gBtn = btn(entry.label || id, classes.groupRow, () =>
        {
            PatchSpriteUi({
                groupId: id,
                frameIndex: ZERO,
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
        const nameField = El(DomTag.Div, classes.field);
        const nameInput = El(DomTag.Input, classes.input);
        nameInput.type = InputType.text;
        nameInput.value = group.label || groupId;
        nameInput.addEventListener(DomEvent.Change, () =>
        {
            mutateGroup(actorInfo, groupId, (draft) =>
            {
                if (draft.groups[groupId])
                {
                    draft.groups[groupId].label = nameInput.value.trim() || groupId;
                }
            });
        });
        const nameLabel = El(DomTag.Label, classes.fieldLabel, textOf(iKeys.groupNameLabel));
        nameField.append(nameLabel, nameInput);

        const poseGrid = El(DomTag.Div, classes.presetGrid);
        for (const preset of posePresets)
        {
            const pBtn = btn(
                textOf([iKeys.posePresetsPrefix, preset.id].join(separators.dot)),
                classes.pillBtn,
                () =>
                {
                    mutateGroup(actorInfo, groupId, (draft) =>
                    {
                        const target = draft.groups[groupId];
                        if (target)
                        {
                            target.poseType = preset.id;
                            target.poseScale = preset.poseScale;
                            target.lockIdlePixelScale = Boolean(preset.lockIdlePixelScale);
                        }
                    });
                },
            );
            pBtn.dataset[attributes.posePreset] = preset.id;
            pBtn.classList.toggle(
                classes.active,
                (group.poseType || defaults.poseType) === preset.id,
            );
            poseGrid.append(pBtn);
        }

        const lockWrap = El(DomTag.Label, classes.toggleLabel);
        lockWrap.title = textOf(iKeys.lockIdlePixelTip);
        const lockCheck = El(DomTag.Input, strings.empty);
        lockCheck.type = InputType.checkbox;
        lockCheck.checked = Boolean(group.lockIdlePixelScale);
        lockCheck.addEventListener(DomEvent.Change, () =>
        {
            mutateGroup(actorInfo, groupId, (draft) =>
            {
                if (draft.groups[groupId])
                {
                    draft.groups[groupId].lockIdlePixelScale = lockCheck.checked;
                }
            });
        });
        lockWrap.append(lockCheck, El(DomTag.Span, strings.empty, textOf(iKeys.lockIdlePixel)));

        const trigWrap = El(DomTag.Div, classes.triggerGrid);
        for (const trig of triggers)
        {
            const on = (group.triggers ?? []).includes(trig);
            const tBtn = btn(
                textOf([iKeys.triggersPrefix, trig].join(separators.dot)),
                classes.pillBtn,
                () =>
                {
                    mutateGroup(actorInfo, groupId, (draft) =>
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
                },
            );
            tBtn.dataset[attributes.triggerKey] = trig;
            tBtn.classList.toggle(classes.active, on);
            trigWrap.append(tBtn);
        }
        block.append(
            nameField,
            El(DomTag.Div, classes.fieldLabel, textOf(iKeys.poseTitle)),
            poseGrid,
            buildRangeControl(
                textOf(iKeys.poseScale),
                Number(group.poseScale) || defaults.poseScale,
                limits.minPoseScale,
                limits.maxPoseScale,
                limits.scaleStep,
                (val) =>
                {
                    mutateGroup(actorInfo, groupId, (draft) =>
                    {
                        if (draft.groups[groupId])
                        {
                            draft.groups[groupId].poseScale = val;
                        }
                    });
                },
            ),
            lockWrap,
            El(DomTag.Div, classes.fieldLabel, textOf(iKeys.triggersTitle)),
            trigWrap,
        );
    }
    return block;
}

function buildInspectorColumn(state, actorInfo, rig, groupId, group)
{
    const col = El(DomTag.Div, classes.colRight);
    const inheritInfo = ActorInheritanceInfo(state.actorId, actorInfo?.classId);
    const rigBlock = El(DomTag.Div, classes.inspectorBlock);
    const rigHead = El(DomTag.Div, classes.panelHead);
    rigHead.append(
        El(DomTag.Span, classes.panelTitle, textOf(iKeys.rigTitle)),
        El(
            DomTag.Span,
            inheritInfo.hasClassDefault && !inheritInfo.hasActorOverride
                ? classes.badgeAccent
                : classes.badge,
            textOf(
                inheritInfo.hasClassDefault && !inheritInfo.hasActorOverride
                    ? iKeys.inheritedBadge
                    : iKeys.overriddenBadge,
            ),
        ),
    );
    rigBlock.append(
        rigHead,
        buildRangeControl(
            textOf(iKeys.combatScale),
            rig.combatScale,
            limits.minScale,
            limits.maxScale,
            limits.scaleStep,
            (val) =>
            {
                mutateActor(actorInfo, (draft) =>
                {
                    draft.combatScale = val;
                });
            },
        ),
        buildRangeControl(
            textOf(iKeys.anchorX),
            rig.anchorX,
            limits.minAnchor,
            limits.maxAnchor,
            ONE,
            (val) =>
            {
                mutateActor(actorInfo, (draft) =>
                {
                    draft.anchorX = Math.round(val);
                });
            },
        ),
        buildRangeControl(
            textOf(iKeys.anchorY),
            rig.anchorY,
            limits.minAnchor,
            limits.maxAnchor,
            ONE,
            (val) =>
            {
                mutateActor(actorInfo, (draft) =>
                {
                    draft.anchorY = Math.round(val);
                });
            },
        ),
        btn(
            textOf(iKeys.applyClassBtn),
            classes.btn,
            () =>
            {
                const clsId = actorInfo?.classId || state.actorId;
                if (ApplyCalibrationToClassDefault(clsId, state.actorId))
                {
                    WorkspaceToast(textOf(tbKeys.appliedClassToast, { classId: clsId }), null);
                }
            },
            textOf(iKeys.applyClassTip),
        ),
    );

    const activeFrame = group?.frames?.[state.frameIndex] ?? null;
    if (activeFrame)
    {
        const frameBlock = El(DomTag.Div, classes.inspectorBlock);
        frameBlock.append(
            El(DomTag.Div, classes.panelTitle, textOf(iKeys.frameAdjustTitle)),
            buildRangeControl(
                textOf(iKeys.frameScale),
                Number(activeFrame.scale) || defaults.frameScale,
                limits.minPoseScale,
                limits.maxPoseScale,
                limits.scaleStep,
                (val) =>
                {
                    mutateGroup(actorInfo, groupId, (draft) =>
                    {
                        const target = draft.groups[groupId]?.frames?.[state.frameIndex];
                        if (target)
                        {
                            target.scale = val;
                        }
                    });
                },
            ),
            buildRangeControl(
                textOf(iKeys.frameOffsetX),
                Number(activeFrame.offsetX) || defaults.offsetX,
                limits.minAnchor,
                limits.maxAnchor,
                ONE,
                (val) =>
                {
                    mutateGroup(actorInfo, groupId, (draft) =>
                    {
                        const target = draft.groups[groupId]?.frames?.[state.frameIndex];
                        if (target)
                        {
                            target.offsetX = Math.round(val);
                        }
                    });
                },
            ),
            buildRangeControl(
                textOf(iKeys.frameOffsetY),
                Number(activeFrame.offsetY) || defaults.offsetY,
                limits.minAnchor,
                limits.maxAnchor,
                ONE,
                (val) =>
                {
                    mutateGroup(actorInfo, groupId, (draft) =>
                    {
                        const target = draft.groups[groupId]?.frames?.[state.frameIndex];
                        if (target)
                        {
                            target.offsetY = Math.round(val);
                        }
                    });
                },
            ),
        );
        col.append(buildGroupsBlock(state, actorInfo, rig, groupId, group), rigBlock, frameBlock);
    }
    else
    {
        col.append(buildGroupsBlock(state, actorInfo, rig, groupId, group), rigBlock);
    }

    const valBlock = El(DomTag.Div, classes.inspectorBlock);
    valBlock.append(El(DomTag.Div, classes.panelTitle, textOf(iKeys.validationTitle)));
    const issues = SpriteStudioValidationIssues();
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
                scope: issue.scope,
                id: issue.id,
                group: issue.groupId || strings.empty,
                value: issue.value ?? ZERO,
            });
            valList.append(El(DomTag.Span, classes.badgeWarn, msg));
        }
    }
    valBlock.append(valList);

    const linksBlock = El(DomTag.Div, classes.inspectorBlock);
    linksBlock.append(El(DomTag.Div, classes.panelTitle, textOf(iKeys.sourceLinksTitle)));
    const linkRow = El(DomTag.Div, classes.pills);
    linkRow.append(
        btn(
            textOf(iKeys.openOverrides),
            classes.btn,
            () => OpenCodeLocation({ file: codeFiles.overrides }),
        ),
        btn(
            textOf(iKeys.openRules),
            classes.btn,
            () => OpenCodeLocation({ file: codeFiles.rules }),
        ),
        btn(
            textOf(iKeys.openEquipment),
            classes.btn,
            () => OpenCodeLocation({ file: codeFiles.equipmentAnimations }),
        ),
        btn(
            textOf(iKeys.openActionAnims),
            classes.btn,
            () => OpenCodeLocation({ file: codeFiles.actionAnimations }),
        ),
        btn(
            textOf(iKeys.openDefeated),
            classes.btn,
            () => OpenCodeLocation({ file: codeFiles.defeatedArt }),
        ),
    );
    linksBlock.append(linkRow);
    const jsonBlock = El(DomTag.Div, classes.inspectorBlock);
    jsonBlock.append(
        El(DomTag.Div, classes.panelTitle, textOf(iKeys.liveJsonTitle)),
        El(
            DomTag.Pre,
            classes.jsonPre,
            JSON.stringify(CurrentSpriteRigTable(), null, limits.jsonIndent),
        ),
    );
    col.append(valBlock, linksBlock, jsonBlock);
    return col;
}

function wireKeyboardShortcuts(root, state, frames, actorInfo)
{
    root.setAttribute(DomAttr.tabIndex, strings.zeroTabIndex);
    const onKeyDown = (event) =>
    {
        if (shortcuts.ignoreTags.includes(event.target?.tagName))
        {
            return;
        }
        const key = event.key;
        if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === shortcuts.undo)
        {
            event.preventDefault();
            UndoSpriteStudio();
            return;
        }
        if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === shortcuts.redo)
        {
            event.preventDefault();
            RedoSpriteStudio();
            return;
        }
        if (key === shortcuts.playPause)
        {
            event.preventDefault();
            PatchSpriteUi({ playing: !state.playing });
            return;
        }
        const len = Math.max(ONE, frames.length);
        if (key === shortcuts.prevFrame)
        {
            event.preventDefault();
            PatchSpriteUi({
                playing: false,
                frameIndex: (state.frameIndex - ONE + len) % len,
            });
            return;
        }
        if (key === shortcuts.nextFrame)
        {
            event.preventDefault();
            PatchSpriteUi({
                playing: false,
                frameIndex: (state.frameIndex + ONE) % len,
            });
            return;
        }
        const delta = event.shiftKey ? shortcuts.fastStepPx : shortcuts.stepPx;
        if (
            key === shortcuts.nudgeLeft || key === shortcuts.nudgeRight
            || key === shortcuts.nudgeUp || key === shortcuts.nudgeDown
        )
        {
            event.preventDefault();
            const dx = key === shortcuts.nudgeLeft
                ? -delta
                : (key === shortcuts.nudgeRight ? delta : ZERO);
            const dy = key === shortcuts.nudgeUp
                ? -delta
                : (key === shortcuts.nudgeDown ? delta : ZERO);
            mutateActor(actorInfo, (draft) =>
            {
                draft.anchorX = Math.max(
                    limits.minAnchor,
                    Math.min(limits.maxAnchor, (draft.anchorX || ZERO) + dx),
                );
                draft.anchorY = Math.max(
                    limits.minAnchor,
                    Math.min(limits.maxAnchor, (draft.anchorY || ZERO) + dy),
                );
            });
        }
    };
    root.addEventListener(DomEvent.KeyDown, onKeyDown);
    return () => root.removeEventListener(DomEvent.KeyDown, onKeyDown);
}

function toolbarIdentity(state, actorInfo)
{
    return JSON.stringify([
        actorsOf().map(item => [
            item.id,
            item.label,
            item.classId,
            item.isEnemy,
        ]),
        actorInfo.id,
        actorInfo.classId,
        actorInfo.isEnemy,
        state.actorId,
        state.viewMode,
        state.usePaintedEquipment,
        state.compareStock,
        SpriteStudioDiff().length,
        CanUndoSpriteStudio(),
        CanRedoSpriteStudio(),
    ]);
}

function disposeMainCanvas(pane)
{
    const stage = pane.mainCanvas;
    pane.mainCanvas = null;
    stage?.dispose();
}

function cleanRender(pane)
{
    const cleanup = pane.cleanupRender;
    pane.cleanupRender = null;
    cleanup?.();
}

function cleanupAll(actions)
{
    let failure = null;
    for (const action of actions)
    {
        try
        {
            action();
        }
        catch (error)
        {
            failure ??= error;
        }
    }
    return failure;
}

function queueRedraw(pane)
{
    if (pane.disposed || pane.queued)
    {
        return;
    }
    pane.queued = true;
    queueMicrotask(() =>
    {
        pane.queued = false;
        if (!pane.disposed && currentPane === pane)
        {
            redraw(pane);
        }
    });
}

function redraw(pane)
{
    if (pane.disposed)
    {
        return;
    }
    try
    {
        pane.releaseKeyboard?.();
        pane.releaseKeyboard = null;
        const state = SpriteStudioState();
        const actorInfo = actorsOf().find((item) => item.id === state.actorId) ?? actorsOf()[ZERO]
            ?? { id: state.actorId, classId: state.actorId };
        if (state.viewMode !== viewModes.stage)
        {
            disposeMainCanvas(pane);
        }
        else
        {
            pane.mainCanvas?.cancelInvalidInteraction();
        }
        const selection = pane.session.selection(actorInfo);
        const { rig, groupId, group } = selection;
        cleanRender(pane);
        pane.workspace.replaceChildren(
            buildGalleryColumn(state),
            buildStageColumn(state, actorInfo, rig, groupId, group, pane, selection),
            buildInspectorColumn(state, actorInfo, rig, groupId, group),
        );
        const toolbarKey = toolbarIdentity(state, actorInfo);
        if (pane.toolbarKey !== toolbarKey)
        {
            const toolbar = buildToolbar(state, actorInfo);
            pane.toolbar.replaceWith(toolbar);
            pane.toolbar = toolbar;
            pane.toolbarKey = toolbarKey;
        }
        pane.releaseKeyboard = wireKeyboardShortcuts(
            pane.root,
            state,
            group?.frames ?? [],
            actorInfo,
        );
    }
    catch (error)
    {
        const cleanup = cleanupAll([
            () => pane.session.clock.stop(),
            () => disposeMainCanvas(pane),
        ]);
        if (cleanup)
        {
            error.cause ??= cleanup;
        }
        throw error;
    }
}

function createPaneOwner(shell)
{
    const pane = { shell, disposed: false, queued: false, mainCanvas: null, cleanupRender: null };
    pane.root = El(DomTag.Div, classes.root);
    pane.workspace = El(DomTag.Div, classes.workspace);
    pane.toolbar = El(DomTag.Div, classes.toolbar);
    pane.root.append(pane.toolbar, pane.workspace);
    shell.append(pane.root);
    pane.queue = () => queueRedraw(pane);
    pane.session = CreateSpriteSourcePaneSession({
        onChange: pane.queue,
        onReplace: () => disposeMainCanvas(pane),
    });
    pane.unsubscribe = SubscribeSpriteStudio(pane.queue);
    shell.Dispose = () =>
    {
        if (pane.disposed)
        {
            return;
        }
        pane.disposed = true;
        pane.unsubscribe();
        const failure = cleanupAll([
            () => pane.releaseKeyboard?.(),
            () => cleanRender(pane),
            () => disposeMainCanvas(pane),
            () => ReleaseSpriteImageCallback(pane.queue),
            () => pane.session.dispose(),
        ]);
        if (currentPane === pane)
        {
            currentPane = null;
            PatchSpriteUi({ playing: false });
        }
        if (failure)
        {
            throw failure;
        }
    };
    paneOwners.set(shell, pane);
    return pane;
}

/** Draws the Sprite & Animation Studio V2 workspace inside pane X:sprites. */
export function DrawSpriteStudioPane(body)
{
    const hosted = HostedElementOf(paneId);
    let pane = hosted && paneOwners.get(hosted);
    if (!pane || pane.disposed)
    {
        pane = createPaneOwner(El(DomTag.Div, classes.root));
    }
    currentPane = pane;
    HostElement(paneId, pane.shell, body, { created: true });
    redraw(pane);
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
