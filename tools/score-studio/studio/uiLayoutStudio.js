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
        return '';
    }
    const title = EscapeHtml(SystemsText('uiLayout.liveUnderlayTitle'));
    const src = EscapeHtml(liveUnderlayUrl(uilState.screenId));
    const style = [
        `width:${bp.width}px`,
        `height:${bp.height}px`,
        `transform:scale(${scale})`,
        'transform-origin:top left',
    ].join(';');
    return [
        `<iframe class="uil-underlay-frame" title="${title}"`,
        ` src="${src}" style="${style}"></iframe>`,
    ].join('');
}

function compChipHtml(item)
{
    const activeClass = item.componentId === uilState.selectedComponentId
        ? UIL_CLASSES.active
        : '';
    const overlayClass = isOverlayPlacement(item)
        ? UIL_CLASSES.overlay
        : '';
    const label = EscapeHtml(SystemsComponentLabel(item.componentId));
    const safeId = EscapeHtml(item.componentId);
    const safeSlot = EscapeHtml(item.slot);
    return [
        `<button type="button" class="uil-comp-chip${activeClass}${overlayClass}"`,
        ` data-uil-pick="${safeId}" title="${safeSlot}">${label}</button>`,
    ].join('');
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
        ? '<div class="uil-safe-area"></div>'
        : '';
    const compStripHtml = placements
        .map(compChipHtml)
        .join('');
    const zoomKey = uilState.zoomMode === ZOOM_MODES.fit
        ? 'uiLayout.toolbar.zoomFit'
        : 'uiLayout.toolbar.zoomStd';
    const zoomLabel = EscapeHtml(SystemsText(zoomKey));
    const canvasStyle = `width:${viewW}px;height:${viewH}px`;
    host.innerHTML = `
        <div class="uil-canvas-frame">
            <div class="uil-canvas" style="${canvasStyle}" data-scale="${scale}">
                ${underlayFrameHtml(bp, scale)}
                ${safeAreaHtml}
                <div class="uil-guide-v" id="uil-guide-v"></div>
                <div class="uil-guide-h" id="uil-guide-h"></div>
            </div>
            <div class="uil-comp-strip">
                ${compStripHtml}
            </div>
        </div>
        <div class="uil-zoom-bar">
            <span>${zoomPct}%</span>
            <button id="uil-zoom-toggle" class="uil-zoom-btn" type="button">
                ${zoomLabel}
            </button>
        </div>
    `;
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
            ? `<span class="uil-box-slot">${EscapeHtml(item.slot)}</span>`
            : '';
        const mockText = EscapeHtml(MOCK_PREVIEW[item.componentId] || dims);
        const mockHtml = showMock
            ? `<div class="uil-box-preview">${mockText}</div>`
            : '';
        const resizeTip = EscapeHtml(SystemsText('uiLayout.toolbar.resizeTip'));
        box.innerHTML = `
            <div class="uil-box-head">
                <span class="uil-box-name">${EscapeHtml(compLabel)}</span>
                ${slotHtml}
            </div>
            ${mockHtml}
            <div class="uil-resize-handle" title="${resizeTip}"></div>
        `;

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
        const emptyText = EscapeHtml(SystemsText('uiLayout.inspector.emptyState'));
        host.innerHTML = `<p class="studio-muted">${emptyText}</p>`;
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
    const compDisplay = EscapeHtml(SystemsComponentLabel(item.componentId));
    const badgeClass = item.hasOverride
        ? SYS_CHROME.badgeWarnClass
        : SYS_CHROME.badgeOkClass;
    const badgeText = item.hasOverride
        ? SystemsText('uiLayout.inspector.overrideBadge', { breakpoint: bp.id })
        : SystemsText('uiLayout.inspector.defaultBadge');
    const anchorOptionsHtml = UI_ANCHORS
        .map(anchor => SystemsOptionHtml(anchor, anchor, anchor === item.anchor))
        .join('');
    const visChecked = item.visible
        ? SYS_CHROME.attrChecked
        : '';
    const alignLeft = EscapeHtml(SystemsText('uiLayout.inspector.alignLeft'));
    const centerXLabel = EscapeHtml(SystemsText('uiLayout.inspector.centerX'));
    const alignRight = EscapeHtml(SystemsText('uiLayout.inspector.alignRight'));
    const zUpLabel = EscapeHtml(
        SystemsText('uiLayout.inspector.zUp', { step: CANVAS_CFG.zStep }),
    );
    const zDownLabel = EscapeHtml(
        SystemsText('uiLayout.inspector.zDown', { step: CANVAS_CFG.zStep }),
    );
    const slotLabel = EscapeHtml(SystemsText('uiLayout.inspector.slotLabel'));
    const anchorLabel = EscapeHtml(SystemsText('uiLayout.inspector.anchorLabel'));
    const xLabel = EscapeHtml(SystemsText('uiLayout.inspector.xLabel'));
    const yLabel = EscapeHtml(SystemsText('uiLayout.inspector.yLabel'));
    const widthLabel = EscapeHtml(SystemsText('uiLayout.inspector.widthLabel'));
    const heightLabel = EscapeHtml(SystemsText('uiLayout.inspector.heightLabel'));
    const zIndexLabel = EscapeHtml(SystemsText('uiLayout.inspector.zIndexLabel'));
    const paddingLabel = EscapeHtml(SystemsText('uiLayout.inspector.paddingLabel'));
    const visibleOn = EscapeHtml(
        SystemsText('uiLayout.inspector.visibleOn', { label: bp.label }),
    );
    const whenLabel = EscapeHtml(SystemsText('uiLayout.inspector.whenLabel'));
    const whenPh = EscapeHtml(SystemsText('uiLayout.inspector.whenPlaceholder'));
    const visContractLabel = EscapeHtml(SystemsText('uiLayout.inspector.visibilityContract'));
    const cmdEventsLabel = EscapeHtml(SystemsText('uiLayout.inspector.commandEvents'));

    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${compDisplay} (${EscapeHtml(bp.label)})</h3>
            <span class="sys-badge ${badgeClass}">${EscapeHtml(badgeText)}</span>
        </div>
        <div class="sys-toolbar-group" style="margin-bottom:6px">
            <button id="uil-al-left" class="s-btn s-btn-sm" type="button">${alignLeft}</button>
            <button id="uil-al-cx" class="s-btn s-btn-sm" type="button">${centerXLabel}</button>
            <button id="uil-al-right" class="s-btn s-btn-sm" type="button">${alignRight}</button>
            <button id="uil-z-up" class="s-btn s-btn-sm" type="button">${zUpLabel}</button>
            <button id="uil-z-down" class="s-btn s-btn-sm" type="button">${zDownLabel}</button>
        </div>
        <div class="sys-form-grid">
            <div class="sys-field">
                <label>${slotLabel}</label>
                <input id="uil-f-slot" type="text" value="${EscapeHtml(item.slot)}" />
            </div>
            <div class="sys-field">
                <label>${anchorLabel}</label>
                <select id="uil-f-anchor">${anchorOptionsHtml}</select>
            </div>
            <div class="sys-field">
                <label>${xLabel}</label>
                <input id="uil-f-x" type="number" value="${item.x}" />
            </div>
            <div class="sys-field">
                <label>${yLabel}</label>
                <input id="uil-f-y" type="number" value="${item.y}" />
            </div>
            <div class="sys-field">
                <label>${widthLabel}</label>
                <input
                    id="uil-f-w"
                    type="number"
                    min="${CANVAS_CFG.minWidthPx}"
                    value="${item.width}"
                />
            </div>
            <div class="sys-field">
                <label>${heightLabel}</label>
                <input
                    id="uil-f-h"
                    type="number"
                    min="${CANVAS_CFG.minHeightPx}"
                    value="${item.height}"
                />
            </div>
            <div class="sys-field">
                <label>${zIndexLabel}</label>
                <input id="uil-f-z" type="number" value="${item.zIndex}" />
            </div>
            <div class="sys-field">
                <label>${paddingLabel}</label>
                <input
                    id="uil-f-pad"
                    type="number"
                    min="${CANVAS_CFG.minZIndex}"
                    value="${item.padding}"
                />
            </div>
            <div class="sys-field is-wide">
                <label class="studio-check">
                    <input id="uil-f-vis" type="checkbox"${visChecked} /> ${visibleOn}
                </label>
            </div>
            <div class="sys-field is-wide">
                <label>${whenLabel}</label>
                <input
                    id="uil-f-when"
                    type="text"
                    value="${EscapeHtml(item.when || SYS_TOKENS.empty)}"
                    placeholder="${whenPh}"
                />
            </div>
        </div>
        <div style="font-size:0.76rem;margin-top:8px" class="studio-muted">
            <div><strong>${visContractLabel}</strong> ${EscapeHtml(visRule)}</div>
            <div><strong>${cmdEventsLabel}</strong> ${EscapeHtml(eventsText)}</div>
        </div>
    `;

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
    const safeName = EscapeHtml(def.name);
    if (def.type === uiLayoutConfig.keywordTokenType && Array.isArray(def.values))
    {
        const defaultOpt = EscapeHtml(
            SystemsText('uiLayout.hudTokens.defaultOption', { value: def.default }),
        );
        const optionsHtml = def.values
            .map(opt => SystemsOptionHtml(opt, opt, value === opt))
            .join('');
        return [
            `<select class="uil-tok-input" data-token="${safeName}">`,
            `<option value="">${defaultOpt}</option>`,
            optionsHtml,
            '</select>',
        ].join('');
    }
    const placeholder = EscapeHtml(
        SystemsText('uiLayout.hudTokens.defaultPlaceholder', { value: def.default }),
    );
    return [
        `<input class="uil-tok-input" type="text" data-token="${safeName}"`,
        ` value="${EscapeHtml(value)}" placeholder="${placeholder}" />`,
    ].join('');
}

function hudTokenRowHtml(def, value)
{
    const safeName = EscapeHtml(def.name);
    const disabledAttr = value
        ? ''
        : SYS_CHROME.attrDisabled;
    const clearTip = EscapeHtml(SystemsText('uiLayout.hudTokens.clearTip'));
    const clearGlyph = EscapeHtml(SystemsText('uiLayout.hudTokens.clearGlyph'));
    return `
        <div class="uil-token-row">
            <div class="uil-token-meta">
                <code>${safeName}</code>
                <span class="studio-muted">${EscapeHtml(def.type)}</span>
            </div>
            <div class="uil-token-ctrl">
                ${hudTokenInputHtml(def, value)}
                <button
                    class="s-btn s-btn-sm uil-tok-clear"
                    type="button"
                    data-token="${safeName}"
                    title="${clearTip}"${disabledAttr}
                >${clearGlyph}</button>
            </div>
        </div>
    `;
}

function renderHudTokensRight(host)
{
    const exported = uilState.api.exportState();
    const bp = UI_BREAKPOINTS[uilState.breakpoint];
    const defs = exported.hudTokenDefs || [];
    const tokens = uilState.api.getHudTokens(uilState.breakpoint);
    const overrideCount = Object.keys(tokens).length;
    const heading = EscapeHtml(
        SystemsText('uiLayout.hudTokens.heading', { label: bp.label }),
    );
    const badgeText = EscapeHtml(
        SystemsText('uiLayout.hudTokens.overrideCount', { count: overrideCount }),
    );
    const resetLabel = EscapeHtml(
        SystemsText('uiLayout.hudTokens.resetButton', { breakpoint: bp.id }),
    );
    const descHtml = SystemsText(
        'uiLayout.hudTokens.description',
        { breakpoint: EscapeHtml(bp.id) },
    );
    const emptyText = EscapeHtml(SystemsText('uiLayout.hudTokens.unavailable'));
    const listHtml = defs.length
        ? defs.map(def => hudTokenRowHtml(def, tokens[def.name] ?? '')).join('')
        : `<p class="studio-muted">${emptyText}</p>`;

    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${heading}</h3>
            <div class="sys-toolbar-group">
                <span class="sys-badge is-ok">${badgeText}</span>
                <button id="uil-hud-reset" class="s-btn s-btn-sm" type="button">
                    ${resetLabel}
                </button>
            </div>
        </div>
        <p class="studio-muted" style="font-size:0.75rem;margin:0 0 8px">
            ${descHtml}
        </p>
        <div class="uil-token-list">
            ${listHtml}
        </div>
    `;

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

    const jsonHeading = EscapeHtml(SystemsText('uiLayout.json.heading'));
    const applyLabel = EscapeHtml(SystemsText('uiLayout.json.applyButton'));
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
    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${jsonHeading}</h3>
            <select id="uil-json-scope" class="rb-inline-input">
                ${jsonScopeOptionsHtml()}
            </select>
        </div>
        <textarea id="uil-json-text" rows="${CANVAS_CFG.jsonEditorRows}"
            style="${codeBoxStyle}">${EscapeHtml(text)}</textarea>
        <div class="sys-toolbar-group" style="margin-top:6px">
            <button id="uil-json-apply" class="s-btn s-btn-sm s-btn-primary" type="button">
                ${applyLabel}
            </button>
        </div>
        <div id="uil-json-err" class="studio-muted" style="color:#f5a3a3;font-size:0.78rem"></div>
    `;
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
    const apiHeading = EscapeHtml(SystemsText('uiLayout.api.heading'));
    const methodsHint = SystemsText('uiLayout.api.methodsHint');
    const runLabel = EscapeHtml(SystemsText('uiLayout.api.runButton'));
    const sampleLabel = EscapeHtml(SystemsText('uiLayout.api.samplePatchButton'));
    const outputText = EscapeHtml(
        uilState.apiOutput || SystemsText('uiLayout.api.emptyOutput'),
    );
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
    host.innerHTML = `
        <div class="sys-pane-head"><h3>${apiHeading}</h3></div>
        <p class="studio-muted" style="font-size:0.78rem;margin:0">${methodsHint}</p>
        <textarea id="uil-api-script" rows="${CANVAS_CFG.apiScriptRows}"
            style="${scriptStyle}">${EscapeHtml(uilState.apiScript)}</textarea>
        <div class="sys-toolbar-group">
            <button id="uil-api-run" class="s-btn s-btn-sm s-btn-primary" type="button">
                ${runLabel}
            </button>
            <button id="uil-api-patch" class="s-btn s-btn-sm" type="button">
                ${sampleLabel}
            </button>
        </div>
        <pre style="${preStyle}">${outputText}</pre>
    `;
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
    const diffHeading = EscapeHtml(SystemsText('uiLayout.diff.heading'));
    const badgeClass = validation.ok
        ? SYS_CHROME.badgeOkClass
        : SYS_CHROME.badgeErrClass;
    const badgeLabel = validation.ok
        ? SystemsText('uiLayout.diff.validBadge')
        : SystemsText('uiLayout.diff.errorCountBadge', { count: validation.errors.length });
    const zeroErrors = EscapeHtml(SystemsText('uiLayout.diff.zeroErrorsHint'));
    const noDiffs = EscapeHtml(SystemsText('uiLayout.diff.noDiffs'));
    const errorItemsHtml = validation.errors
        .map(err => `<li>${EscapeHtml(err)}</li>`)
        .join('');
    const errorsHtml = validation.errors.length
        ? `<ul style="color:#f5a3a3;font-size:0.78rem">${errorItemsHtml}</ul>`
        : `<p class="studio-muted" style="font-size:0.78rem;margin:0">${zeroErrors}</p>`;
    const diffListHtml = diffs.length
        ? diffs
            .map(item =>
            {
                const label = EscapeHtml(item.label);
                const snippet = EscapeHtml(
                    item.after.slice(SYS_NUMS.zero, uiLayoutConfig.defaults.diffSnippetChars),
                );
                return [
                    '<div class="sys-diff-file">',
                    `<strong>${label}</strong>`,
                    `<div class="sys-diff-entry">${snippet}</div>`,
                    '</div>',
                ].join('');
            })
            .join('')
        : `<span class="studio-muted">${noDiffs}</span>`;
    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${diffHeading}</h3>
            <span class="sys-badge ${badgeClass}">${EscapeHtml(badgeLabel)}</span>
        </div>
        ${errorsHtml}
        <div class="sys-diff-list" style="margin-top:8px">
            ${diffListHtml}
        </div>
    `;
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
    const resetAllDisabled = diffCount
        ? ''
        : SYS_CHROME.attrDisabled;
    const saveDisabled = uilState.writable && validation.ok
        ? ''
        : SYS_CHROME.attrDisabled;
    const resetBpLabel = EscapeHtml(SystemsText('uiLayout.toolbar.resetBp'));
    const resetBpTip = EscapeHtml(SystemsText('uiLayout.toolbar.resetBpTip'));
    const resetAllLabel = EscapeHtml(SystemsText('uiLayout.toolbar.resetAll'));
    const resetAllTip = EscapeHtml(SystemsText('uiLayout.toolbar.resetAllTip'));
    const saveLabel = EscapeHtml(SystemsText('uiLayout.toolbar.saveValidate'));

    root.innerHTML = `
        <div class="sys-studio">
            <div class="sys-toolbar">
                <div class="sys-toolbar-group">
                    <select id="uil-screen" class="rb-inline-input">
                        ${screenOptionsHtml}
                    </select>
                    <select id="uil-bp" class="rb-inline-input">
                        ${bpOptionsHtml}
                    </select>
                    ${snapHtml}
                    ${safeHtml}
                    ${underlayCheckboxHtml()}
                    ${overlaysHtml}
                    <span class="sys-badge ${validClass}">${EscapeHtml(validText)}</span>
                </div>
                <div class="sys-toolbar-group">
                    ${SystemsFocusButtonHtml('uil-focus')}
                    ${historyHtml}
                    <button
                        id="uil-reset-bp"
                        class="s-btn s-btn-sm"
                        type="button"
                        title="${resetBpTip}"
                    >${resetBpLabel}</button>
                    <button
                        id="uil-reset-all"
                        class="s-btn s-btn-sm"
                        type="button"
                        title="${resetAllTip}"${resetAllDisabled}
                    >${resetAllLabel}</button>
                    <button
                        id="uil-save"
                        class="s-btn s-btn-sm s-btn-primary"
                        type="button"${saveDisabled}
                    >${saveLabel}</button>
                </div>
            </div>
            <div class="sys-grid-2 uil-layout-grid">
                <div class="uil-stage-wrap" id="uil-canvas-host"></div>
                <div class="sys-pane">
                    <div class="sys-subtabs" style="margin-bottom:4px">
                        ${rightTabButtonsHtml(diffCount)}
                    </div>
                    <div id="uil-right-body"></div>
                </div>
            </div>
        </div>
    `;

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
