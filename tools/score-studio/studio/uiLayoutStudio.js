// tools/score-studio/studio/uiLayoutStudio.js — Three-Way Synced UI Layout & Placement Studio
// (`Visual Canvas` <-> `Programmatic API (window.uiLayout)` <-> `Live JSON Editor`)
// with Responsive Viewport Presets (isolated per-breakpoint overrides), snap guides,
// alignment tools, safe-area margins, anchor/z-index/visibility controls, Undo/Redo,
// Diff Preview, and live `ui-validate` contract validation.
import uiLayoutConfig from './uiLayoutStudio.json' with { type: 'json' };
import {
    CreateUiLayoutApi,
    UI_ANCHORS,
    UI_BREAKPOINTS,
} from '../../../src/model/uiLayoutApi.js';
import { EscapeHtml } from './studioCore.js';
import { Toast } from './toast.js';
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    SystemsComponentLabel,
    SystemsText,
} from './kit/systemsText.js';
import {
    SystemsCheckboxHtml,
    SystemsHistoryButtonsHtml,
    SystemsOptionHtml,
    SystemsSubtabsHtml,
} from './kit/systemsChrome.js';
import {
    BindSystemsUndoShortcuts,
    ClearSystemsDraft,
    LoadSystemsDraft,
    SaveSystemsDraft,
} from './kit/systemsDraft.js';
import {
    SystemsFocusButtonHtml,
    ToggleSystemsFocus,
} from './kit/systemsFocus.js';
import compConfig from './kit/components/components.json' with { type: 'json' };
import {
    BadgeHtml,
    ButtonHtml,
    CheckboxHtml,
    ClassNames,
    CodeBlockHtml,
    CodeInlineHtml,
    DivHtml,
    FieldHtml,
    FormGridHtml,
    IframeHtml,
    InputHtml,
    JoinHtml,
    ListHtml,
    ListRowHtml,
    MutedTextHtml,
    OptionHtml,
    PaneHeadHtml,
    PaneHtml,
    SelectHtml,
    SpanHtml,
    SplitLayoutHtml,
    StrongHtml,
    StudioShellHtml,
    TextareaHtml,
    ToolbarGroupHtml,
} from './kit/components/index.js';

const {
    classes: COMP_CLS,
    inputTypes: INPUT_TYPES,
    buttonVariants: BTN_VARIANTS,
} = compConfig;

const UIL_PANEL = Object.freeze(systemsConfig.panels.uiLayout);
const {
    numbers: SYS_NUMS,
    flags: SYS_FLAGS,
    tokens: SYS_TOKENS,
    chrome: SYS_CHROME,
    toastLevels: TOAST_LEVELS,
    emptyCount: ZERO_COUNT,
    endpoints: SYS_ENDPOINTS,
    http: SYS_HTTP,
} = systemsConfig;
const JSON_HEADERS = Object.freeze({
    [SYS_HTTP.contentTypeHeader]: SYS_HTTP.jsonMime,
});
const RIGHT_TAB_IDS = Object.freeze(uiLayoutConfig.rightTabIds);
const RIGHT_TABS = Object.freeze(uiLayoutConfig.rightTabs);
const JSON_SCOPES = Object.freeze(uiLayoutConfig.jsonScopes);
const PATCH_OPS = Object.freeze(uiLayoutConfig.patchOps);
const CLEAR_DRAFT_REASONS = Object.freeze(uiLayoutConfig.clearDraftReasons);
const UIL_CLASSES = Object.freeze(uiLayoutConfig.classes);
const MOCK_PREVIEW = Object.freeze(uiLayoutConfig.mockPreview);
const SCREEN_SHOT_MAP = Object.freeze(uiLayoutConfig.screenShotMap);
const CANVAS_CFG = Object.freeze(uiLayoutConfig.canvas);
const ZOOM_MODES = Object.freeze(uiLayoutConfig.zoomModes);
const OVERLAY_CFG = Object.freeze(uiLayoutConfig.overlays);
const OVERLAY_COMPONENT_IDS = new Set(OVERLAY_CFG.componentIds);

const uilState = {
    loaded: SYS_FLAGS.no,
    writable: SYS_FLAGS.yes,
    api: null,
    screenId: uiLayoutConfig.defaults.screenId,
    breakpoint: uiLayoutConfig.defaults.breakpoint,
    selectedComponentId: null,
    rightTab: uiLayoutConfig.defaults.rightTab,
    snapGrid: uiLayoutConfig.defaults.snapGrid,
    showSafeArea: uiLayoutConfig.defaults.showSafeArea,
    showLiveUnderlay: uiLayoutConfig.defaults.showLiveUnderlay,
    showOverlays: uiLayoutConfig.defaults.showOverlays,
    jsonScope: uiLayoutConfig.defaults.jsonScope,
    apiScript: uiLayoutConfig.defaults.apiScript,
    apiOutput: '',
    zoomMode: uiLayoutConfig.defaults.zoomMode,
};
let stageResizeObserver = null;

function isOverlayPlacement(item)
{
    return String(item?.slot || '').startsWith(OVERLAY_CFG.slotPrefix)
        || OVERLAY_COMPONENT_IDS.has(item?.componentId);
}

async function loadBundle()
{
    let bundle;
    try
    {
        const response = await fetch(SYS_ENDPOINTS.uiLayoutBundle);
        if (!response.ok)
        {
            throw new Error(`HTTP ${response.status}`);
        }
        bundle = await response.json();
        uilState.writable = bundle.writable !== SYS_FLAGS.no;
    }
    catch
    {
        uilState.writable = SYS_FLAGS.no;
        bundle = structuredClone(uiLayoutConfig.fallbackBundle);
    }

    uilState.api = CreateUiLayoutApi(bundle);
    const savedDraft = LoadSystemsDraft(UIL_PANEL.draftKey);
    if (savedDraft?.payload?.screenLayouts)
    {
        uilState.api.applyPatch({
            op: PATCH_OPS.replaceJson,
            target: JSON_SCOPES.screenLayouts,
            value: savedDraft.payload.screenLayouts,
        });
        for (const [bp, doc] of Object.entries(savedDraft.payload.hudLayout || {}))
        {
            uilState.api.applyPatch({
                op: PATCH_OPS.replaceJson,
                target: JSON_SCOPES.hudLayout,
                breakpoint: bp,
                value: doc,
            });
        }
        Toast(SystemsText(UIL_PANEL.restoredToastKey));
    }
    uilState.api.subscribe(({ reason }) =>
    {
        if (CLEAR_DRAFT_REASONS.includes(reason))
        {
            ClearSystemsDraft(UIL_PANEL.draftKey);
        }
        else
        {
            const exported = uilState.api.exportState();
            SaveSystemsDraft(
                UIL_PANEL.draftKey,
                {
                    screenLayouts: exported.screenLayouts,
                    hudLayout: exported.hudLayout,
                },
            );
        }
        RenderUiLayoutStudio();
    });
    window.uiLayout = uilState.api;
    const screenIds = Object.keys(bundle.screens || {});
    if (!bundle.screens?.[uilState.screenId] && screenIds.length)
    {
        uilState.screenId = screenIds[SYS_NUMS.zero];
    }
    const firstRegion = bundle.screens?.[uilState.screenId]?.regions?.[SYS_NUMS.zero];
    const firstComp = firstRegion?.component || null;
    uilState.selectedComponentId = firstComp;
    uilState.loaded = SYS_FLAGS.yes;
}

async function saveBundle()
{
    const exported = uilState.api.exportState();
    try
    {
        const response = await fetch(SYS_ENDPOINTS.uiLayoutSave, {
            method: SYS_HTTP.methodPost,
            headers: JSON_HEADERS,
            body: JSON.stringify({
                screens: exported.screens,
                components: exported.components,
                screenLayouts: exported.screenLayouts,
                hudLayout: exported.hudLayout,
            }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok)
        {
            throw new Error(data.error || `Save failed (${response.status})`);
        }
        uilState.api.markSaved();
        Toast(
            SystemsText(
                'uiLayout.toasts.saved',
                { count: data.written?.length || ZERO_COUNT },
            ),
        );
    }
    catch (error)
    {
        Toast(
            SystemsText('uiLayout.toasts.saveFailed', { message: error.message }),
            TOAST_LEVELS.error,
        );
    }
}

function liveUnderlayUrl(screenId)
{
    const shot = SCREEN_SHOT_MAP[screenId] || uiLayoutConfig.defaults.screenId;
    return `${CANVAS_CFG.underlayBasePath}?shot=${encodeURIComponent(shot)}`;
}

function snapAxis(value, step, minValue = null)
{
    const snapped = Math.round(value / step) * step;
    if (minValue === null)
    {
        return snapped;
    }
    return Math.max(minValue, snapped);
}

function underlayFrameHtml(bp, scale)
{
    if (!uilState.showLiveUnderlay)
    {
        return SYS_TOKENS.empty;
    }
    const style = [
        `width:${bp.width}px`,
        `height:${bp.height}px`,
        `transform:scale(${scale})`,
        'transform-origin:top left',
    ].join(';');
    return IframeHtml({
        className: 'uil-underlay-frame',
        title: SystemsText('uiLayout.liveUnderlayTitle'),
        src: liveUnderlayUrl(uilState.screenId),
        style,
    });
}

function compChipHtml(item)
{
    const activeClass = item.componentId === uilState.selectedComponentId
        ? UIL_CLASSES.active.trim()
        : null;
    const overlayClass = isOverlayPlacement(item)
        ? UIL_CLASSES.overlay.trim()
        : null;
    return ButtonHtml({
        label: SystemsComponentLabel(item.componentId),
        variant: ClassNames('uil-comp-chip', activeClass, overlayClass),
        title: item.slot,
        data: { 'uil-pick': item.componentId },
    });
}

function syncUnderlayTokens(frame)
{
    try
    {
        const docEl = frame?.contentDocument?.documentElement;
        if (!docEl || !uilState.api)
        {
            return;
        }
        const tokens = uilState.api.getHudTokens(uilState.breakpoint);
        const defs = uilState.api.exportState().hudTokenDefs || [];
        for (const def of defs)
        {
            const val = tokens[def.name];
            if (val !== undefined && val !== '')
            {
                docEl.style.setProperty(def.name, val);
            }
            else
            {
                docEl.style.removeProperty(def.name);
            }
        }
    }
    catch
    {
        // Cross-origin or unloaded iframe — skip live injection cleanly.
    }
}

function renderCanvas(host)
{
    const bp = UI_BREAKPOINTS[uilState.breakpoint];
    const screenData = uilState.api.get(
        uilState.screenId,
        null,
        { breakpoint: uilState.breakpoint },
    );
    const placements = screenData?.placements || [];

    const measuredW = host.clientWidth > CANVAS_CFG.stageMinMeasurePx
        ? host.clientWidth - CANVAS_CFG.stagePadX
        : CANVAS_CFG.maxWidth;
    const measuredH = host.clientHeight > CANVAS_CFG.stageMinMeasurePx
        ? host.clientHeight - CANVAS_CFG.stagePadY
        : CANVAS_CFG.maxHeight;
    const fitScale = Math.min(
        measuredW / bp.width,
        measuredH / bp.height,
        CANVAS_CFG.maxScale,
    );
    const actualScale = Math.min(
        CANVAS_CFG.maxWidth / bp.width,
        CANVAS_CFG.maxHeight / bp.height,
        CANVAS_CFG.maxScale,
    );
    const scale = uilState.zoomMode === ZOOM_MODES.actual
        ? actualScale
        : Math.max(CANVAS_CFG.minFitScale, fitScale);
    const viewW = Math.round(bp.width * scale);
    const viewH = Math.round(bp.height * scale);
    const zoomPct = Math.round(scale * CANVAS_CFG.percentScale);
    const visiblePlacements = placements.filter(item =>
        uilState.showOverlays
        || !isOverlayPlacement(item)
        || item.componentId === uilState.selectedComponentId);

    const safeAreaHtml = uilState.showSafeArea
        ? DivHtml({ className: 'uil-safe-area' })
        : SYS_TOKENS.empty;
    const compStrip = placements.map(compChipHtml);
    const zoomKey = uilState.zoomMode === ZOOM_MODES.fit
        ? 'uiLayout.toolbar.zoomFit'
        : 'uiLayout.toolbar.zoomStd';
    const canvasStyle = `width:${viewW}px;height:${viewH}px`;
    host.innerHTML = JoinHtml([
        DivHtml({
            className: 'uil-canvas-frame',
            content: [
                DivHtml({
                    className: 'uil-canvas',
                    style: canvasStyle,
                    data: { scale },
                    content: [
                        underlayFrameHtml(bp, scale),
                        safeAreaHtml,
                        DivHtml({ id: 'uil-guide-v', className: 'uil-guide-v' }),
                        DivHtml({ id: 'uil-guide-h', className: 'uil-guide-h' }),
                    ],
                }),
                DivHtml({
                    className: 'uil-comp-strip',
                    content: compStrip,
                }),
            ],
        }),
        DivHtml({
            className: 'uil-zoom-bar',
            content: [
                SpanHtml({ content: `${zoomPct}%` }),
                ButtonHtml({
                    id: 'uil-zoom-toggle',
                    label: SystemsText(zoomKey),
                    variant: 'uil-zoom-btn',
                }),
            ],
        }),
    ]);
    host.querySelectorAll('[data-uil-pick]').forEach(btn =>
    {
        btn.addEventListener('click', () =>
        {
            uilState.selectedComponentId = btn.dataset.uilPick;
            RenderUiLayoutStudio();
        });
    });
    host.querySelector('#uil-zoom-toggle')?.addEventListener('click', () =>
    {
        uilState.zoomMode = uilState.zoomMode === ZOOM_MODES.fit
            ? ZOOM_MODES.actual
            : ZOOM_MODES.fit;
        renderCanvas(host);
    });
    if (typeof ResizeObserver === 'function')
    {
        stageResizeObserver?.disconnect();
        let lastW = host.clientWidth;
        let lastH = host.clientHeight;
        stageResizeObserver = new ResizeObserver(() =>
        {
            if (uilState.zoomMode !== ZOOM_MODES.fit || !host.isConnected)
            {
                return;
            }
            const deltaW = Math.abs(host.clientWidth - lastW);
            const deltaH = Math.abs(host.clientHeight - lastH);
            const threshold = CANVAS_CFG.resizeDeltaThresholdPx;
            if (deltaW > threshold || deltaH > threshold)
            {
                lastW = host.clientWidth;
                lastH = host.clientHeight;
                renderCanvas(host);
            }
        });
        stageResizeObserver.observe(host);
    }
    const canvas = host.querySelector('.uil-canvas');
    const underlayFrame = host.querySelector('.uil-underlay-frame');
    if (underlayFrame)
    {
        underlayFrame.addEventListener('load', () => syncUnderlayTokens(underlayFrame));
    }
    const guideV = host.querySelector('#uil-guide-v');
    const guideH = host.querySelector('#uil-guide-h');

    for (const item of visiblePlacements)
    {
        const box = document.createElement('div');
        const boxW = Math.max(CANVAS_CFG.minRenderedBoxWidthPx, Math.round(item.width * scale));
        const boxH = Math.max(CANVAS_CFG.minRenderedBoxHeightPx, Math.round(item.height * scale));
        const selectedCls = item.componentId === uilState.selectedComponentId
            ? ' is-selected'
            : '';
        const hiddenCls = item.visible ? '' : ' is-hidden-comp';
        box.className = `uil-box${selectedCls}${hiddenCls}`;
        box.style.left = `${Math.round(item.x * scale)}px`;
        box.style.top = `${Math.round(item.y * scale)}px`;
        box.style.width = `${boxW}px`;
        box.style.height = `${boxH}px`;
        box.style.zIndex = String(item.zIndex);
        const compLabel = SystemsComponentLabel(item.componentId);
        const dims = `${item.width}×${item.height}`;
        box.title = `${compLabel} (${item.slot}) · ${dims} @ ${item.x},${item.y}`;
        const showSlot = boxW >= CANVAS_CFG.slotLabelMinBoxWidthPx;
        const showMock = boxH >= CANVAS_CFG.previewTextMinBoxHeightPx;
        const slotHtml = showSlot
            ? SpanHtml({ className: 'uil-box-slot', content: EscapeHtml(item.slot) })
            : SYS_TOKENS.empty;
        const mockText = MOCK_PREVIEW[item.componentId] || dims;
        const mockHtml = showMock
            ? DivHtml({ className: 'uil-box-preview', content: EscapeHtml(mockText) })
            : SYS_TOKENS.empty;
        box.innerHTML = JoinHtml([
            DivHtml({
                className: 'uil-box-head',
                content: [
                    SpanHtml({ className: 'uil-box-name', content: EscapeHtml(compLabel) }),
                    slotHtml,
                ],
            }),
            mockHtml,
            DivHtml({
                className: 'uil-resize-handle',
                title: SystemsText('uiLayout.toolbar.resizeTip'),
            }),
        ]);

        box.addEventListener('pointerdown', event =>
        {
            event.stopPropagation();
            uilState.selectedComponentId = item.componentId;
            const isResize = event.target.classList.contains('uil-resize-handle');
            const startX = event.clientX;
            const startY = event.clientY;
            const origX = item.x;
            const origY = item.y;
            const origW = item.width;
            const origH = item.height;
            let moved = SYS_FLAGS.no;

            const onMove = moveEvent =>
            {
                const dx = (moveEvent.clientX - startX) / scale;
                const dy = (moveEvent.clientY - startY) / scale;
                const pastDrag = Math.abs(dx) > CANVAS_CFG.dragThresholdPx
                    || Math.abs(dy) > CANVAS_CFG.dragThresholdPx;
                if (pastDrag)
                {
                    moved = SYS_FLAGS.yes;
                }
                const step = uilState.snapGrid
                    ? CANVAS_CFG.snapStepPx
                    : CANVAS_CFG.snapStepOff;
                if (isResize)
                {
                    const nextW = snapAxis(origW + dx, step, CANVAS_CFG.minWidthPx);
                    const nextH = snapAxis(origH + dy, step, CANVAS_CFG.minHeightPx);
                    box.style.width = `${Math.round(nextW * scale)}px`;
                    box.style.height = `${Math.round(nextH * scale)}px`;
                }
                else
                {
                    let nextX = Math.round((origX + dx) / step) * step;
                    let nextY = Math.round((origY + dy) / step) * step;
                    const half = CANVAS_CFG.centerDivisor;
                    const centerX = Math.round((bp.width - origW) / half);
                    if (Math.abs(nextX - centerX) <= CANVAS_CFG.centerSnapTolerancePx)
                    {
                        nextX = centerX;
                        guideV.style.display = 'block';
                        guideV.style.left = `${Math.round((bp.width / half) * scale)}px`;
                    }
                    else
                    {
                        guideV.style.display = 'none';
                    }
                    const centerY = Math.round((bp.height - origH) / half);
                    if (Math.abs(nextY - centerY) <= CANVAS_CFG.centerSnapTolerancePx)
                    {
                        nextY = centerY;
                        guideH.style.display = 'block';
                        guideH.style.top = `${Math.round((bp.height / half) * scale)}px`;
                    }
                    else
                    {
                        guideH.style.display = 'none';
                    }
                    box.style.left = `${Math.round(nextX * scale)}px`;
                    box.style.top = `${Math.round(nextY * scale)}px`;
                }
            };

            const onUp = upEvent =>
            {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                guideV.style.display = 'none';
                guideH.style.display = 'none';
                if (!moved)
                {
                    RenderUiLayoutStudio();
                    return;
                }
                const dx = (upEvent.clientX - startX) / scale;
                const dy = (upEvent.clientY - startY) / scale;
                const step = uilState.snapGrid
                    ? CANVAS_CFG.snapStepPx
                    : CANVAS_CFG.snapStepOff;
                if (isResize)
                {
                    uilState.api.resize(
                        uilState.screenId,
                        item.componentId,
                        {
                            width: snapAxis(origW + dx, step, CANVAS_CFG.minWidthPx),
                            height: snapAxis(origH + dy, step, CANVAS_CFG.minHeightPx),
                            breakpoint: uilState.breakpoint,
                        },
                    );
                }
                else
                {
                    uilState.api.move(uilState.screenId, item.componentId, {
                        x: Math.round(origX + dx),
                        y: Math.round(origY + dy),
                        snap: uilState.snapGrid,
                        breakpoint: uilState.breakpoint,
                    });
                }
            };

            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        });

        canvas.append(box);
    }
}

function renderInspectorRight(host)
{
    const bp = UI_BREAKPOINTS[uilState.breakpoint];
    const item = uilState.selectedComponentId
        ? uilState.api.get(
            uilState.screenId,
            uilState.selectedComponentId,
            { breakpoint: uilState.breakpoint },
        )
        : null;
    if (!item)
    {
        host.innerHTML = MutedTextHtml({ text: SystemsText('uiLayout.inspector.emptyState') });
        return;
    }
    const compDef = uilState.api.exportState().components?.[item.componentId];
    const noneLabel = SystemsText('common.none');
    const eventPairs = Object.entries(compDef?.events || {})
        .map(([key, val]) => `${key} -> ${val}`);
    const eventsText = eventPairs.length
        ? eventPairs.join(', ')
        : noneLabel;
    const visRule = compDef?.viewModel?.visibility?.query || noneLabel;
    const compDisplay = SystemsComponentLabel(item.componentId);
    const badgeClass = item.hasOverride
        ? SYS_CHROME.badgeWarnClass
        : SYS_CHROME.badgeOkClass;
    const badgeText = item.hasOverride
        ? SystemsText('uiLayout.inspector.overrideBadge', { breakpoint: bp.id })
        : SystemsText('uiLayout.inspector.defaultBadge');
    const anchorOptionsHtml = JoinHtml(
        UI_ANCHORS.map(anchor => SystemsOptionHtml(anchor, anchor, anchor === item.anchor)),
    );
    const inspectorFields = [
        FieldHtml({
            label: SystemsText('uiLayout.inspector.slotLabel'),
            control: InputHtml({
                id: 'uil-f-slot',
                type: INPUT_TYPES.text,
                value: item.slot,
            }),
        }),
        FieldHtml({
            label: SystemsText('uiLayout.inspector.anchorLabel'),
            control: SelectHtml({ id: 'uil-f-anchor', optionsHtml: anchorOptionsHtml }),
        }),
        FieldHtml({
            label: SystemsText('uiLayout.inspector.xLabel'),
            control: InputHtml({
                id: 'uil-f-x',
                type: INPUT_TYPES.number,
                value: item.x,
            }),
        }),
        FieldHtml({
            label: SystemsText('uiLayout.inspector.yLabel'),
            control: InputHtml({
                id: 'uil-f-y',
                type: INPUT_TYPES.number,
                value: item.y,
            }),
        }),
        FieldHtml({
            label: SystemsText('uiLayout.inspector.widthLabel'),
            control: InputHtml({
                id: 'uil-f-w',
                type: INPUT_TYPES.number,
                min: CANVAS_CFG.minWidthPx,
                value: item.width,
            }),
        }),
        FieldHtml({
            label: SystemsText('uiLayout.inspector.heightLabel'),
            control: InputHtml({
                id: 'uil-f-h',
                type: INPUT_TYPES.number,
                min: CANVAS_CFG.minHeightPx,
                value: item.height,
            }),
        }),
        FieldHtml({
            label: SystemsText('uiLayout.inspector.zIndexLabel'),
            control: InputHtml({
                id: 'uil-f-z',
                type: INPUT_TYPES.number,
                value: item.zIndex,
            }),
        }),
        FieldHtml({
            label: SystemsText('uiLayout.inspector.paddingLabel'),
            control: InputHtml({
                id: 'uil-f-pad',
                type: INPUT_TYPES.number,
                min: CANVAS_CFG.minZIndex,
                value: item.padding,
            }),
        }),
        DivHtml({
            className: ClassNames(COMP_CLS.field, COMP_CLS.fieldWide),
            content: CheckboxHtml({
                id: 'uil-f-vis',
                checked: Boolean(item.visible),
                label: SystemsText('uiLayout.inspector.visibleOn', { label: bp.label }),
            }),
        }),
        FieldHtml({
            label: SystemsText('uiLayout.inspector.whenLabel'),
            wide: SYS_FLAGS.yes,
            control: InputHtml({
                id: 'uil-f-when',
                type: INPUT_TYPES.text,
                value: item.when || SYS_TOKENS.empty,
                placeholder: SystemsText('uiLayout.inspector.whenPlaceholder'),
            }),
        }),
    ];

    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: `${compDisplay} (${bp.label})`,
            actions: BadgeHtml({ label: badgeText, tone: badgeClass }),
        }),
        ToolbarGroupHtml({
            style: 'margin-bottom:6px',
            items: [
                ButtonHtml({
                    id: 'uil-al-left',
                    label: SystemsText('uiLayout.inspector.alignLeft'),
                }),
                ButtonHtml({
                    id: 'uil-al-cx',
                    label: SystemsText('uiLayout.inspector.centerX'),
                }),
                ButtonHtml({
                    id: 'uil-al-right',
                    label: SystemsText('uiLayout.inspector.alignRight'),
                }),
                ButtonHtml({
                    id: 'uil-z-up',
                    label: SystemsText('uiLayout.inspector.zUp', { step: CANVAS_CFG.zStep }),
                }),
                ButtonHtml({
                    id: 'uil-z-down',
                    label: SystemsText('uiLayout.inspector.zDown', { step: CANVAS_CFG.zStep }),
                }),
            ],
        }),
        FormGridHtml({ fields: inspectorFields }),
        DivHtml({
            className: COMP_CLS.muted,
            style: 'font-size:0.76rem;margin-top:8px',
            content: [
                DivHtml({
                    content: [
                        StrongHtml({
                            text: SystemsText('uiLayout.inspector.visibilityContract'),
                        }),
                        ' ',
                        EscapeHtml(visRule),
                    ],
                }),
                DivHtml({
                    content: [
                        StrongHtml({ text: SystemsText('uiLayout.inspector.commandEvents') }),
                        ' ',
                        EscapeHtml(eventsText),
                    ],
                }),
            ],
        }),
    ]);

    const placeUpdate = patch => uilState.api.place(
        uilState.screenId,
        item.componentId,
        {
            breakpoint: uilState.breakpoint,
            ...patch,
        },
    );
    const margin = CANVAS_CFG.alignMarginPx;
    const rightX = Math.max(margin, bp.width - item.width - margin);
    const centerX = Math.round((bp.width - item.width) / CANVAS_CFG.centerDivisor);
    const minW = CANVAS_CFG.minWidthPx;
    const minH = CANVAS_CFG.minHeightPx;
    const minZ = CANVAS_CFG.minZIndex;
    host.querySelector('#uil-al-left').addEventListener('click', () => placeUpdate({ x: margin }));
    host.querySelector('#uil-al-cx').addEventListener('click', () => placeUpdate({ x: centerX }));
    host.querySelector('#uil-al-right').addEventListener('click', () => placeUpdate({ x: rightX }));
    host.querySelector('#uil-z-up').addEventListener(
        'click',
        () => placeUpdate({ zIndex: item.zIndex + CANVAS_CFG.zStep }),
    );
    host.querySelector('#uil-z-down').addEventListener(
        'click',
        () => placeUpdate({ zIndex: Math.max(minZ, item.zIndex - CANVAS_CFG.zStep) }),
    );

    host.querySelector('#uil-f-slot').addEventListener(
        'change',
        event => placeUpdate({ slot: event.target.value.trim() }),
    );
    host.querySelector('#uil-f-anchor').addEventListener(
        'change',
        event => placeUpdate({ anchor: event.target.value }),
    );
    host.querySelector('#uil-f-x').addEventListener(
        'change',
        event => placeUpdate({ x: Number(event.target.value) || ZERO_COUNT }),
    );
    host.querySelector('#uil-f-y').addEventListener(
        'change',
        event => placeUpdate({ y: Number(event.target.value) || ZERO_COUNT }),
    );
    host.querySelector('#uil-f-w').addEventListener(
        'change',
        event => placeUpdate({ width: Math.max(minW, Number(event.target.value) || minW) }),
    );
    host.querySelector('#uil-f-h').addEventListener(
        'change',
        event => placeUpdate({ height: Math.max(minH, Number(event.target.value) || minH) }),
    );
    host.querySelector('#uil-f-z').addEventListener(
        'change',
        event => placeUpdate({ zIndex: Number(event.target.value) || ZERO_COUNT }),
    );
    host.querySelector('#uil-f-pad').addEventListener(
        'change',
        event => placeUpdate({
            padding: Math.max(ZERO_COUNT, Number(event.target.value) || ZERO_COUNT),
        }),
    );
    host.querySelector('#uil-f-vis').addEventListener('change', e =>
    {
        uilState.api.setVisibility(uilState.screenId, item.componentId, {
            visible: e.target.checked,
            breakpoint: uilState.breakpoint,
        });
    });
    host.querySelector('#uil-f-when').addEventListener('change', e =>
    {
        uilState.api.setVisibility(uilState.screenId, item.componentId, {
            when: e.target.value.trim(),
            breakpoint: uilState.breakpoint,
        });
    });
}

function hudTokenInputHtml(def, value)
{
    if (def.type === uiLayoutConfig.keywordTokenType && Array.isArray(def.values))
    {
        const optionsHtml = JoinHtml([
            OptionHtml({
                value: SYS_TOKENS.empty,
                label: SystemsText('uiLayout.hudTokens.defaultOption', { value: def.default }),
            }),
            ...def.values.map(opt => SystemsOptionHtml(opt, opt, value === opt)),
        ]);
        return SelectHtml({
            className: 'uil-tok-input',
            data: { token: def.name },
            optionsHtml,
        });
    }
    return InputHtml({
        className: 'uil-tok-input',
        type: INPUT_TYPES.text,
        data: { token: def.name },
        value,
        placeholder: SystemsText('uiLayout.hudTokens.defaultPlaceholder', { value: def.default }),
    });
}

function hudTokenRowHtml(def, value)
{
    return DivHtml({
        className: 'uil-token-row',
        content: [
            DivHtml({
                className: 'uil-token-meta',
                content: [
                    CodeInlineHtml(def.name),
                    MutedTextHtml({ text: def.type, inline: SYS_FLAGS.yes }),
                ],
            }),
            DivHtml({
                className: 'uil-token-ctrl',
                content: [
                    hudTokenInputHtml(def, value),
                    ButtonHtml({
                        label: SystemsText('uiLayout.hudTokens.clearGlyph'),
                        className: 'uil-tok-clear',
                        data: { token: def.name },
                        title: SystemsText('uiLayout.hudTokens.clearTip'),
                        disabled: !value,
                    }),
                ],
            }),
        ],
    });
}

function renderHudTokensRight(host)
{
    const exported = uilState.api.exportState();
    const bp = UI_BREAKPOINTS[uilState.breakpoint];
    const defs = exported.hudTokenDefs || [];
    const tokens = uilState.api.getHudTokens(uilState.breakpoint);
    const overrideCount = Object.keys(tokens).length;
    const listHtml = defs.length
        ? defs.map(def => hudTokenRowHtml(def, tokens[def.name] ?? SYS_TOKENS.empty))
        : MutedTextHtml({ text: SystemsText('uiLayout.hudTokens.unavailable') });

    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: SystemsText('uiLayout.hudTokens.heading', { label: bp.label }),
            actions: ToolbarGroupHtml({
                items: [
                    BadgeHtml({
                        label: SystemsText(
                            'uiLayout.hudTokens.overrideCount',
                            { count: overrideCount },
                        ),
                        tone: SYS_CHROME.badgeOkClass,
                    }),
                    ButtonHtml({
                        id: 'uil-hud-reset',
                        label: SystemsText(
                            'uiLayout.hudTokens.resetButton',
                            { breakpoint: bp.id },
                        ),
                    }),
                ],
            }),
        }),
        MutedTextHtml({
            html: SystemsText('uiLayout.hudTokens.description', { breakpoint: EscapeHtml(bp.id) }),
            style: 'font-size:0.75rem;margin:0 0 8px',
        }),
        DivHtml({
            className: 'uil-token-list',
            content: listHtml,
        }),
    ]);

    host.querySelector('#uil-hud-reset')?.addEventListener('click', () =>
    {
        uilState.api.resetHudBreakpoint(uilState.breakpoint);
        Toast(SystemsText('uiLayout.toasts.resetHud', { label: bp.label }));
    });
    for (const input of host.querySelectorAll('.uil-tok-input'))
    {
        input.addEventListener('change', event =>
        {
            const name = event.currentTarget.dataset.token;
            uilState.api.setHudToken(uilState.breakpoint, name, event.currentTarget.value);
        });
    }
    for (const btn of host.querySelectorAll('.uil-tok-clear'))
    {
        btn.addEventListener('click', event =>
        {
            const name = event.currentTarget.dataset.token;
            uilState.api.setHudToken(uilState.breakpoint, name, null);
        });
    }
}

function jsonScopeOptionsHtml()
{
    const fallbackCompId = uilState.selectedComponentId
        || uiLayoutConfig.defaults.defaultComponentId;
    const scopes = [
        {
            value: JSON_SCOPES.screenLayouts,
            label: SystemsText('uiLayout.jsonScopes.screenLayouts'),
        },
        {
            value: JSON_SCOPES.hudLayout,
            label: SystemsText(
                'uiLayout.jsonScopes.hudLayout',
                { breakpoint: uilState.breakpoint },
            ),
        },
        {
            value: JSON_SCOPES.screen,
            label: SystemsText('uiLayout.jsonScopes.screen', { screenId: uilState.screenId }),
        },
        {
            value: JSON_SCOPES.component,
            label: SystemsText(
                'uiLayout.jsonScopes.component',
                { componentId: fallbackCompId },
            ),
        },
    ];
    return scopes
        .map(scope =>
        {
            const isSelected = uilState.jsonScope === scope.value;
            return SystemsOptionHtml(scope.value, scope.label, isSelected);
        })
        .join('');
}

function renderJsonRight(host)
{
    const fullState = uilState.api.exportState();
    const targetObj = uilState.jsonScope === JSON_SCOPES.screen
        ? fullState.screens[uilState.screenId]
        : uilState.jsonScope === JSON_SCOPES.component
            ? fullState.components[uilState.selectedComponentId]
            : uilState.jsonScope === JSON_SCOPES.hudLayout
                ? fullState.hudLayout?.[uilState.breakpoint]
                : fullState.screenLayouts;
    const text = JSON.stringify(targetObj || {}, null, SYS_NUMS.jsonIndent);

    const codeBoxStyle = [
        'width:100%',
        'font-family:monospace',
        'font-size:0.76rem',
        'background:#12100d',
        'color:#e6dec8',
        'border:1px solid #3e372d',
        'border-radius:6px',
        'padding:8px',
        'box-sizing:border-box',
    ].join(';');
    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: SystemsText('uiLayout.json.heading'),
            actions: SelectHtml({
                id: 'uil-json-scope',
                className: COMP_CLS.inlineInput,
                optionsHtml: jsonScopeOptionsHtml(),
            }),
        }),
        TextareaHtml({
            id: 'uil-json-text',
            rows: CANVAS_CFG.jsonEditorRows,
            style: codeBoxStyle,
            value: text,
        }),
        ToolbarGroupHtml({
            style: 'margin-top:6px',
            items: [
                ButtonHtml({
                    id: 'uil-json-apply',
                    label: SystemsText('uiLayout.json.applyButton'),
                    variant: BTN_VARIANTS.primary,
                }),
            ],
        }),
        DivHtml({
            id: 'uil-json-err',
            className: COMP_CLS.muted,
            style: 'color:#f5a3a3;font-size:0.78rem',
        }),
    ]);
    host.querySelector('#uil-json-scope').addEventListener('change', e =>
    {
        uilState.jsonScope = e.target.value;
        RenderUiLayoutStudio();
    });
    host.querySelector('#uil-json-apply').addEventListener('click', () =>
    {
        try
        {
            const parsed = JSON.parse(host.querySelector('#uil-json-text').value);
            if (uilState.jsonScope === JSON_SCOPES.screenLayouts)
            {
                uilState.api.applyPatch({
                    op: PATCH_OPS.replaceJson,
                    target: JSON_SCOPES.screenLayouts,
                    value: parsed,
                });
            }
            else if (uilState.jsonScope === JSON_SCOPES.hudLayout)
            {
                uilState.api.applyPatch({
                    op: PATCH_OPS.replaceJson,
                    target: JSON_SCOPES.hudLayout,
                    breakpoint: uilState.breakpoint,
                    value: parsed,
                });
            }
            else if (uilState.jsonScope === JSON_SCOPES.screen)
            {
                uilState.api.applyPatch({
                    op: PATCH_OPS.replaceJson,
                    target: JSON_SCOPES.screen,
                    screenId: uilState.screenId,
                    value: parsed,
                });
            }
            else if (uilState.selectedComponentId)
            {
                uilState.api.applyPatch({
                    op: PATCH_OPS.replaceJson,
                    target: JSON_SCOPES.component,
                    componentId: uilState.selectedComponentId,
                    value: parsed,
                });
            }
            Toast(SystemsText('uiLayout.toasts.jsonSynced'));
        }
        catch (error)
        {
            host.querySelector('#uil-json-err').textContent = error.message;
        }
    });
}

function renderApiRight(host)
{
    const scriptStyle = [
        'width:100%',
        'font-family:monospace',
        'font-size:0.78rem',
        'background:#12100d',
        'color:#e6dec8',
        'border:1px solid #3e372d',
        'border-radius:6px',
        'padding:8px',
        'box-sizing:border-box',
    ].join(';');
    const preStyle = [
        'font-size:0.74rem',
        'background:#12100d',
        'padding:8px',
        'border-radius:6px',
        'overflow:auto',
        'max-height:180px',
        'margin:0',
    ].join(';');
    host.innerHTML = JoinHtml([
        PaneHeadHtml({ heading: SystemsText('uiLayout.api.heading') }),
        MutedTextHtml({
            html: SystemsText('uiLayout.api.methodsHint'),
            style: 'font-size:0.78rem;margin:0',
        }),
        TextareaHtml({
            id: 'uil-api-script',
            rows: CANVAS_CFG.apiScriptRows,
            style: scriptStyle,
            value: uilState.apiScript,
        }),
        ToolbarGroupHtml({
            items: [
                ButtonHtml({
                    id: 'uil-api-run',
                    label: SystemsText('uiLayout.api.runButton'),
                    variant: BTN_VARIANTS.primary,
                }),
                ButtonHtml({
                    id: 'uil-api-patch',
                    label: SystemsText('uiLayout.api.samplePatchButton'),
                }),
            ],
        }),
        CodeBlockHtml({
            style: preStyle,
            content: uilState.apiOutput || SystemsText('uiLayout.api.emptyOutput'),
        }),
    ]);
    host.querySelector('#uil-api-patch').addEventListener('click', () =>
    {
        const sampleCompId = uilState.selectedComponentId
            || uiLayoutConfig.defaults.defaultComponentId;
        const samplePatch = [
            {
                op: 'move',
                screenId: uilState.screenId,
                componentId: sampleCompId,
                dx: uiLayoutConfig.defaults.samplePatchDx,
                dy: SYS_NUMS.zero,
                breakpoint: uilState.breakpoint,
            },
        ];
        uilState.apiScript = `uiLayout.applyPatch(${JSON.stringify(samplePatch)})`;
        RenderUiLayoutStudio();
    });
    host.querySelector('#uil-api-run').addEventListener('click', () =>
    {
        const code = host.querySelector('#uil-api-script').value;
        uilState.apiScript = code;
        try
        {
            const fn = new Function('uiLayout', `return (${code});`);
            const result = fn(uilState.api);
            uilState.apiOutput = JSON.stringify(result, null, SYS_NUMS.jsonIndent);
            Toast(SystemsText('uiLayout.toasts.apiExecuted'));
        }
        catch (error)
        {
            uilState.apiOutput = `Error: ${error.message}`;
        }
        RenderUiLayoutStudio();
    });
}

function renderDiffRight(host)
{
    const validation = uilState.api.validate();
    const diffs = uilState.api.diff();
    const badgeClass = validation.ok
        ? SYS_CHROME.badgeOkClass
        : SYS_CHROME.badgeErrClass;
    const badgeLabel = validation.ok
        ? SystemsText('uiLayout.diff.validBadge')
        : SystemsText('uiLayout.diff.errorCountBadge', { count: validation.errors.length });
    const errorsHtml = validation.errors.length
        ? ListHtml({
            style: 'color:#f5a3a3;font-size:0.78rem',
            items: validation.errors.map(err => ListRowHtml({ content: EscapeHtml(err) })),
        })
        : MutedTextHtml({
            text: SystemsText('uiLayout.diff.zeroErrorsHint'),
            style: 'font-size:0.78rem;margin:0',
        });
    const diffItems = diffs.length
        ? diffs.map(item => DivHtml({
            className: COMP_CLS.diffFile,
            content: [
                StrongHtml({ text: item.label }),
                DivHtml({
                    className: COMP_CLS.diffEntry,
                    content: EscapeHtml(
                        item.after.slice(SYS_NUMS.zero, uiLayoutConfig.defaults.diffSnippetChars),
                    ),
                }),
            ],
        }))
        : MutedTextHtml({
            text: SystemsText('uiLayout.diff.noDiffs'),
            inline: SYS_FLAGS.yes,
        });
    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: SystemsText('uiLayout.diff.heading'),
            actions: BadgeHtml({ label: badgeLabel, tone: badgeClass }),
        }),
        errorsHtml,
        DivHtml({
            className: COMP_CLS.diffList,
            style: 'margin-top:8px',
            content: diffItems,
        }),
    ]);
}

function rightTabButtonsHtml(diffCount)
{
    const items = RIGHT_TABS.map(entry => ({
        id: entry.selector.slice(CANVAS_CFG.selectorPrefixLength),
        tab: entry.tab,
        labelKey: entry.labelKey,
        tokens: { count: diffCount },
    }));
    return SystemsSubtabsHtml(items, uilState.rightTab);
}

function underlayCheckboxHtml()
{
    return SystemsCheckboxHtml({
        id: 'uil-underlay',
        checked: uilState.showLiveUnderlay,
        labelKey: 'uiLayout.liveUnderlayLabel',
    });
}

export async function RenderUiLayoutStudio()
{
    const root = document.getElementById(UIL_PANEL.panelId);
    if (!root)
    {
        return;
    }
    if (!uilState.loaded)
    {
        await loadBundle();
    }
    const exported = uilState.api.exportState();
    const screenIds = Object.keys(exported.screens || {}).sort();
    const validation = uilState.api.validate();
    const diffCount = uilState.api.diff().length;
    const screenOptionsHtml = screenIds
        .map(id => SystemsOptionHtml(id, id, id === uilState.screenId))
        .join('');
    const bpOptionsHtml = Object.values(UI_BREAKPOINTS)
        .map(bp => SystemsOptionHtml(bp.id, bp.label, bp.id === uilState.breakpoint))
        .join('');
    const snapHtml = SystemsCheckboxHtml({
        id: 'uil-snap',
        checked: uilState.snapGrid,
        labelKey: 'uiLayout.toolbar.snap',
    });
    const safeHtml = SystemsCheckboxHtml({
        id: 'uil-safe',
        checked: uilState.showSafeArea,
        labelKey: 'uiLayout.toolbar.safe',
    });
    const overlaysHtml = SystemsCheckboxHtml({
        id: 'uil-overlays',
        checked: uilState.showOverlays,
        labelKey: 'uiLayout.toolbar.overlays',
        titleKey: 'uiLayout.toolbar.overlaysTip',
    });
    const validClass = validation.ok
        ? SYS_CHROME.badgeOkClass
        : SYS_CHROME.badgeErrClass;
    const validText = validation.ok
        ? SystemsText('uiLayout.toolbar.valid')
        : SystemsText('uiLayout.toolbar.errorsBadge', { count: validation.errors.length });
    const historyHtml = SystemsHistoryButtonsHtml({
        prefix: 'uil',
        canUndo: uilState.api.canUndo(),
        canRedo: uilState.api.canRedo(),
    });
    root.innerHTML = StudioShellHtml({
        toolbar: [
            ToolbarGroupHtml({
                items: [
                    SelectHtml({
                        id: 'uil-screen',
                        className: COMP_CLS.inlineInput,
                        optionsHtml: screenOptionsHtml,
                    }),
                    SelectHtml({
                        id: 'uil-bp',
                        className: COMP_CLS.inlineInput,
                        optionsHtml: bpOptionsHtml,
                    }),
                    snapHtml,
                    safeHtml,
                    underlayCheckboxHtml(),
                    overlaysHtml,
                    BadgeHtml({ label: validText, tone: validClass }),
                ],
            }),
            ToolbarGroupHtml({
                items: [
                    SystemsFocusButtonHtml('uil-focus'),
                    historyHtml,
                    ButtonHtml({
                        id: 'uil-reset-bp',
                        label: SystemsText('uiLayout.toolbar.resetBp'),
                        title: SystemsText('uiLayout.toolbar.resetBpTip'),
                    }),
                    ButtonHtml({
                        id: 'uil-reset-all',
                        label: SystemsText('uiLayout.toolbar.resetAll'),
                        title: SystemsText('uiLayout.toolbar.resetAllTip'),
                        disabled: !diffCount,
                    }),
                    ButtonHtml({
                        id: 'uil-save',
                        label: SystemsText('uiLayout.toolbar.saveValidate'),
                        variant: BTN_VARIANTS.primary,
                        disabled: !(uilState.writable && validation.ok),
                    }),
                ],
            }),
        ],
        body: SplitLayoutHtml({
            className: ClassNames(COMP_CLS.grid2, 'uil-layout-grid'),
            panes: [
                DivHtml({ id: 'uil-canvas-host', className: 'uil-stage-wrap' }),
                PaneHtml({
                    content: [
                        DivHtml({
                            className: COMP_CLS.subtabs,
                            style: 'margin-bottom:4px',
                            content: rightTabButtonsHtml(diffCount),
                        }),
                        DivHtml({ id: 'uil-right-body' }),
                    ],
                }),
            ],
        }),
    });

    root.querySelector('#uil-focus').addEventListener('click', () =>
    {
        ToggleSystemsFocus();
        RenderUiLayoutStudio();
    });
    root.querySelector('#uil-screen').addEventListener('change', event =>
    {
        uilState.screenId = event.target.value;
        const firstRegion = exported.screens?.[uilState.screenId]?.regions?.[SYS_NUMS.zero];
        uilState.selectedComponentId = firstRegion?.component || null;
        RenderUiLayoutStudio();
    });
    root.querySelector('#uil-bp').addEventListener('change', event =>
    {
        uilState.breakpoint = event.target.value;
        RenderUiLayoutStudio();
    });
    root.querySelector('#uil-snap').addEventListener('change', event =>
    {
        uilState.snapGrid = event.target.checked;
    });
    root.querySelector('#uil-safe').addEventListener('change', event =>
    {
        uilState.showSafeArea = event.target.checked;
        RenderUiLayoutStudio();
    });
    root.querySelector('#uil-underlay').addEventListener('change', event =>
    {
        uilState.showLiveUnderlay = event.target.checked;
        RenderUiLayoutStudio();
    });
    root.querySelector('#uil-overlays').addEventListener('change', event =>
    {
        uilState.showOverlays = event.target.checked;
        RenderUiLayoutStudio();
    });
    root.querySelector('#uil-undo').addEventListener('click', () => uilState.api.undo());
    root.querySelector('#uil-redo').addEventListener('click', () => uilState.api.redo());
    root.querySelector('#uil-reset-bp').addEventListener('click', () =>
    {
        uilState.api.resetBreakpoint(uilState.breakpoint);
        Toast(
            SystemsText('uiLayout.toasts.resetBp', { breakpoint: uilState.breakpoint }),
        );
    });
    root.querySelector('#uil-reset-all').addEventListener('click', () =>
    {
        uilState.api.resetToDefault();
        Toast(SystemsText('uiLayout.toasts.resetAll'));
    });
    root.querySelector('#uil-save').addEventListener('click', saveBundle);

    for (const entry of RIGHT_TABS)
    {
        root.querySelector(entry.selector).addEventListener('click', () =>
        {
            uilState.rightTab = entry.tab;
            RenderUiLayoutStudio();
        });
    }

    renderCanvas(root.querySelector('#uil-canvas-host'));
    const rightBody = root.querySelector('#uil-right-body');
    if (uilState.rightTab === RIGHT_TAB_IDS.inspector)
    {
        renderInspectorRight(rightBody);
    }
    else if (uilState.rightTab === RIGHT_TAB_IDS.hudTokens)
    {
        renderHudTokensRight(rightBody);
    }
    else if (uilState.rightTab === RIGHT_TAB_IDS.json)
    {
        renderJsonRight(rightBody);
    }
    else if (uilState.rightTab === RIGHT_TAB_IDS.api)
    {
        renderApiRight(rightBody);
    }
    else
    {
        renderDiffRight(rightBody);
    }
}

export function Wire()
{
    BindSystemsUndoShortcuts(
        UIL_PANEL.panelId,
        {
            onUndo: () => uilState.api?.undo?.() || SYS_FLAGS.no,
            onRedo: () => uilState.api?.redo?.() || SYS_FLAGS.no,
        },
    );
    document.getElementById(UIL_PANEL.quickButtonId)?.addEventListener(
        'click',
        () =>
        {
            document.querySelector(UIL_PANEL.tabSelector)?.click();
        },
    );
}
