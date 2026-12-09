// Interactive live card preview canvas for the Art Customization Studio:
// zoomable 35%-250% + Fit, Base/Upgraded toggle, Before/After default art comparison,
// guides & snap lines, solo/hover isolation, direct drag/scale/rotate handles, and asset dropzone.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { reviewedCardArtCatalog } from '../../../../../src/content/reviewedCardArt.generated.js';
import { StudioText } from '../../../studioText.js';
import { MatchingCustomLayers } from '../../artLayers.js';
import { BuildCardFace } from '../../cardFaceBuild.js';
import { LiveCardIdFor } from '../../cardModel.js';
import { SafeNum } from '../../studioCore.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { OverlayIndexOf } from './designOverlayModel.js';

const { studioSections } = inspector;
const { art } = studioSections;
const {
    canvas: cfg,
    classes,
    cssParts,
    defaults,
    events,
    glyphs,
    textKeys: Keys,
    units,
} = artStudio;

const RAD_TO_DEG = cfg.degreesInHalfTurn / Math.PI;
const HALF = cfg.halfDivisor;
const FIRST_INDEX = cfg.zero;
const LAST_OFFSET = cfg.stepPositive;

function clamp(value, min, max)
{
    return Math.max(min, Math.min(max, value));
}

function snapValue(value, enabled)
{
    if (!enabled)
    {
        return {
            value: Math.round(value),
            snappedCenter: false,
        };
    }
    if (Math.abs(value) <= cfg.snapThresholdPct)
    {
        return {
            value: defaults.x,
            snappedCenter: true,
        };
    }
    const nearest = Math.round(value / cfg.snapGridPct) * cfg.snapGridPct;
    if (Math.abs(value - nearest) <= cfg.snapThresholdPct / HALF)
    {
        return {
            value: nearest,
            snappedCenter: nearest === defaults.x,
        };
    }
    return {
        value: Math.round(value),
        snappedCenter: false,
    };
}

function cardWithTemporaryPreview(card, tempPreview)
{
    if (!tempPreview)
    {
        return card;
    }
    const cloned = structuredClone(card);
    cloned.art ||= {};
    if (tempPreview.layerId?.startsWith(cfg.componentIdPrefix))
    {
        const compId = tempPreview.layerId.slice(cfg.componentIdPrefix.length);
        cloned.art.components ||= {};
        if (tempPreview.blendMode !== undefined)
        {
            cloned.art.components[compId] = {
                ...(cloned.art.components[compId] || {}),
                blendMode: tempPreview.blendMode,
            };
        }
        if (tempPreview.transform)
        {
            cloned.art.components[compId] = {
                ...(cloned.art.components[compId] || {}),
                ...tempPreview.transform,
            };
        }
        return cloned;
    }
    cloned.art.layers ||= {};
    if (tempPreview.assetId !== undefined)
    {
        cloned.art.layers.assets ||= {};
        if (tempPreview.assetId)
        {
            cloned.art.layers.assets[tempPreview.layerId] = tempPreview.assetId;
        }
        else
        {
            delete cloned.art.layers.assets[tempPreview.layerId];
        }
    }
    if (tempPreview.blendMode !== undefined)
    {
        cloned.art.layers.transforms ||= {};
        cloned.art.layers.transforms[tempPreview.layerId] = {
            ...(cloned.art.layers.transforms[tempPreview.layerId] || {}),
            blendMode: tempPreview.blendMode,
        };
    }
    if (tempPreview.transform)
    {
        cloned.art.layers.transforms ||= {};
        cloned.art.layers.transforms[tempPreview.layerId] = {
            ...(cloned.art.layers.transforms[tempPreview.layerId] || {}),
            ...tempPreview.transform,
        };
    }
    return cloned;
}

function applySoloDimming(faceHost, soloLayerId)
{
    if (!soloLayerId)
    {
        return;
    }
    const layers = faceHost.querySelectorAll(cfg.layerAttributeSelector);
    for (const node of layers)
    {
        const id = node.getAttribute(cfg.layerAttribute);
        if (id && id !== soloLayerId)
        {
            node.style.opacity = cfg.soloDimOpacity;
        }
    }
}

function positionBoxNode(node, row, boxOverride = null)
{
    const box = boxOverride || row.box || {
        leftPct: cfg.centerPct,
        topPct: cfg.centerPct,
        widthPct: defaults.percentScale,
        heightPct: defaults.percentScale,
    };
    const transform = row.transform || defaults;
    const scaleX = transform.scaleX ?? transform.scale ?? defaults.scale;
    const scaleY = transform.scaleY ?? transform.scale ?? defaults.scale;
    const width = box.widthPct * Math.abs(scaleX);
    const height = box.heightPct * Math.abs(scaleY);
    const totalRotation = (box.baseRotationDeg || cfg.zero) + (transform.rotation || cfg.zero);
    node.style.left = box.leftPct + units.percent;
    node.style.top = box.topPct + units.percent;
    node.style.width = width + units.percent;
    node.style.height = height + units.percent;
    node.style.transform = cssParts.translateCenter
        + totalRotation
        + cssParts.degEnd;
}

function toggleChip(label, active, onClick)
{
    const button = El(DomTag.Button, inspector.classes.toolButton, label);
    button.type = InputType.button;
    button.classList.toggle(classes.chipActive, active);
    button.addEventListener(DomEvent.Click, onClick);
    return button;
}

/** Creates the interactive live card preview canvas with direct-manipulation handles & toolbar. */
export function CreateArtCanvas(callbacks)
{
    const wrap = El(DomTag.Div, classes.canvasWrap);
    const toolbar = El(DomTag.Div, classes.canvasBar);
    const viewport = El(DomTag.Div, classes.canvasViewport);
    const scaler = El(DomTag.Div, classes.canvasScaler);
    const faceHost = El(DomTag.Div, art.modal.previewFaceClass);
    const overlay = El(DomTag.Div, classes.canvasOverlay);
    const frameOverlay = El(DomTag.Div, classes.frameOverlay);
    const guidesLayer = El(DomTag.Div, classes.canvasGuides);
    const snapXLine = El(DomTag.Div, classes.canvasSnapX);
    const snapYLine = El(DomTag.Div, classes.canvasSnapY);
    const compareBadge = El(DomTag.Div, classes.compareBadge, StudioText(Keys.beforeAfterActive));
    const activeBadge = El(DomTag.Div, classes.activeCanvasBadge);
    const frameFlash = El(DomTag.Div, classes.frameFlash);
    const frameFlashTag = El(DomTag.Span, classes.frameFlashTag);
    frameFlash.append(frameFlashTag);
    frameFlash.hidden = true;
    compareBadge.hidden = true;
    activeBadge.hidden = true;
    snapXLine.hidden = true;
    snapYLine.hidden = true;

    scaler.append(faceHost, overlay, frameOverlay, frameFlash);
    viewport.append(scaler, compareBadge, activeBadge);
    wrap.append(toolbar, viewport);

    const viewState = {
        zoom: cfg.defaultZoom,
        userZoomed: false,
        upgraded: false,
        showDefault: false,
        showGuides: false,
        snap: true,
        hoveredLayerId: null,
        soloLayerId: null,
        tempPreview: null,
        artVersion: cfg.zero,
        lastCard: null,
        lastItem: null,
        lastRows: [],
        lastSelectedId: null,
        lastSelectedIds: [],
    };

    let resizeFrame = cfg.zero;
    let lastViewportW = cfg.zero;
    let lastViewportH = cfg.zero;
    let previousSelectedId = null;
    let frameFlashTimer = cfg.zero;

    function syncOverlayBounds()
    {
        const artWindow = faceHost.querySelector(cfg.artWindowSelector);
        if (!artWindow)
        {
            overlay.style.inset = cfg.fullInset;
            return;
        }
        const hostBox = faceHost.getBoundingClientRect();
        const winBox = artWindow.getBoundingClientRect();
        if (!hostBox.width || !hostBox.height)
        {
            return;
        }
        overlay.style.left = (((winBox.left - hostBox.left) / hostBox.width)
            * defaults.percentScale) + units.percent;
        overlay.style.top = (((winBox.top - hostBox.top) / hostBox.height)
            * defaults.percentScale) + units.percent;
        overlay.style.width = ((winBox.width / hostBox.width)
            * defaults.percentScale) + units.percent;
        overlay.style.height = ((winBox.height / hostBox.height)
            * defaults.percentScale) + units.percent;
    }

    function applyFaceSize()
    {
        const widthPx = Math.round(cfg.baseWidthPx * viewState.zoom);
        const heightPx = Math.round(widthPx * cfg.cardAspectRatio);
        faceHost.style.width = Pixels(widthPx);
        faceHost.style.height = Pixels(heightPx);
        faceHost.style.maxWidth = cfg.maxWidthNone;
        viewport.classList.toggle(classes.canvasZoomed, viewState.userZoomed);
    }

    function setZoom(next, force = false)
    {
        const min = cfg.zoomSteps[FIRST_INDEX];
        const max = cfg.zoomSteps[cfg.zoomSteps.length - LAST_OFFSET];
        const clamped = clamp(next, min, max);
        viewport.classList.toggle(classes.canvasZoomed, viewState.userZoomed);
        if (!force && Math.abs(clamped - viewState.zoom) < cfg.zoomEpsilon)
        {
            return;
        }
        viewState.zoom = clamped;
        applyFaceSize();
        renderToolbar();
        requestAnimationFrame(syncOverlayBounds);
    }

    function fitZoom(capMax = null)
    {
        const rect = viewport.getBoundingClientRect();
        if (!rect.width || !rect.height)
        {
            setZoom(cfg.defaultZoom);
            return;
        }
        const availW = Math.max(cfg.fitMinWidthPx, rect.width - cfg.fitPaddingPx);
        const availH = Math.max(cfg.fitMinHeightPx, rect.height - cfg.fitPaddingPx);
        const maxWidth = availW / cfg.baseWidthPx;
        const maxHeight = availH / (cfg.baseWidthPx * cfg.cardAspectRatio);
        const fitted = Math.min(maxWidth, maxHeight);
        setZoom(capMax !== null
            ? Math.min(fitted, capMax)
            : fitted);
    }

    function renderToolbar()
    {
        toolbar.replaceChildren();
        const zoomOut = El(DomTag.Button, inspector.classes.toolButton, glyphs.zoomOut);
        zoomOut.type = InputType.button;
        zoomOut.addEventListener(DomEvent.Click, () =>
        {
            viewState.userZoomed = true;
            const lower = [...cfg.zoomSteps]
                .reverse()
                .find((step) => step < viewState.zoom - cfg.zoomEpsilon);
            setZoom(lower ?? cfg.zoomSteps[FIRST_INDEX]);
        });
        const zoomText = El(
            DomTag.Span,
            inspector.classes.muted,
            Math.round(viewState.zoom * defaults.percentScale) + units.percent,
        );
        const zoomIn = El(DomTag.Button, inspector.classes.toolButton, glyphs.zoomIn);
        zoomIn.type = InputType.button;
        zoomIn.addEventListener(DomEvent.Click, () =>
        {
            viewState.userZoomed = true;
            const higher = cfg.zoomSteps.find((step) => step > viewState.zoom + cfg.zoomEpsilon);
            setZoom(higher ?? cfg.zoomSteps[cfg.zoomSteps.length - LAST_OFFSET]);
        });
        const fitBtn = toggleChip(StudioText(Keys.fit), false, () =>
        {
            viewState.userZoomed = false;
            fitZoom();
        });
        const upgradeBtn = toggleChip(
            viewState.upgraded
                ? StudioText(Keys.upgraded)
                : StudioText(Keys.base),
            viewState.upgraded,
            () =>
            {
                viewState.upgraded = !viewState.upgraded;
                redraw();
            },
        );
        const compareBtn = toggleChip(
            StudioText(Keys.beforeAfter),
            viewState.showDefault,
            () =>
            {
                viewState.showDefault = !viewState.showDefault;
                redraw();
            },
        );
        const guidesBtn = toggleChip(
            StudioText(Keys.guides),
            viewState.showGuides,
            () =>
            {
                viewState.showGuides = !viewState.showGuides;
                redrawOverlay();
                renderToolbar();
            },
        );
        const snapBtn = toggleChip(
            StudioText(Keys.snap),
            viewState.snap,
            () =>
            {
                viewState.snap = !viewState.snap;
                renderToolbar();
            },
        );
        const reloadBtn = El(DomTag.Button, inspector.classes.toolButton, glyphs.reload);
        reloadBtn.type = InputType.button;
        reloadBtn.title = StudioText(Keys.reloadArtTip);
        reloadBtn.setAttribute(kit.menu.ariaLabelAttribute, StudioText(Keys.reloadArt));
        reloadBtn.addEventListener(DomEvent.Click, () => callbacks.onReloadArt?.());
        toolbar.append(
            zoomOut,
            zoomText,
            zoomIn,
            fitBtn,
            upgradeBtn,
            compareBtn,
            guidesBtn,
            snapBtn,
            reloadBtn,
        );
    }

    function componentBoxFor(row)
    {
        if (!row?.isComponent)
        {
            return row?.box || null;
        }
        if (row.isSubComponent)
        {
            const subSel = cfg.subComponentSelectorPrefix
                + row.componentId
                + cfg.subComponentSelectorSuffix;
            const subNode = faceHost.querySelector(subSel);
            const hostRect = faceHost.getBoundingClientRect();
            if (!subNode || !hostRect.width || !hostRect.height)
            {
                return null;
            }
            const rect = subNode.getBoundingClientRect();
            const scaleX = Math.abs(row.transform.scaleX ?? row.transform.scale ?? defaults.scale);
            const scaleY = Math.abs(row.transform.scaleY ?? row.transform.scale ?? defaults.scale);
            const rawW = (rect.width / hostRect.width) * defaults.percentScale;
            const rawH = (rect.height / hostRect.height) * defaults.percentScale;
            const widthPct = scaleX > cfg.zero ? rawW / scaleX : rawW;
            const heightPct = scaleY > cfg.zero ? rawH / scaleY : rawH;
            const centerX = (((rect.left + rect.width / HALF) - hostRect.left) / hostRect.width)
                * defaults.percentScale;
            const centerY = (((rect.top + rect.height / HALF) - hostRect.top) / hostRect.height)
                * defaults.percentScale;
            return {
                leftPct: centerX,
                topPct: centerY,
                widthPct,
                heightPct,
            };
        }
        const selector = cfg.componentSelectorPrefix
            + row.componentId
            + cfg.componentSelectorSuffix;
        const node = faceHost.querySelector(selector);
        if (!node)
        {
            return null;
        }
        const left = Number.parseFloat(node.style.left);
        const top = Number.parseFloat(node.style.top);
        const width = Number.parseFloat(node.style.width);
        const height = Number.parseFloat(node.style.height);
        if (
            !Number.isFinite(left)
            || !Number.isFinite(top)
            || !Number.isFinite(width)
            || !Number.isFinite(height)
        )
        {
            return null;
        }
        return {
            leftPct: left + (width / HALF),
            topPct: top + (height / HALF),
            widthPct: width,
            heightPct: height,
        };
    }

    function hitFrameComponentsAt(clientX, clientY)
    {
        const subNodes = [...faceHost.querySelectorAll(cfg.subComponentSelector)]
            .map((node) => ({
                id: node.getAttribute(cfg.subComponentAttribute),
                rect: node.getBoundingClientRect(),
            }));
        const compNodes = [...faceHost.querySelectorAll(cfg.componentSelector)]
            .map((node) => ({
                id: node.getAttribute(cfg.componentAttribute),
                rect: node.getBoundingClientRect(),
            }));
        const candidates = [...subNodes, ...compNodes]
            .filter(({ id, rect }) =>
                id
                && !cfg.ignoredFrameComponents.includes(id)
                && rect.width > cfg.zero
                && rect.height > cfg.zero
                && clientX >= rect.left
                && clientX <= rect.right
                && clientY >= rect.top
                && clientY <= rect.bottom)
            .sort((a, b) => (a.rect.width * a.rect.height) - (b.rect.width * b.rect.height));
        const rows = [];
        const seen = new Set();
        for (const candidate of candidates)
        {
            const mappedId = cfg.frameComponentSelectMap[candidate.id];
            if (!mappedId || seen.has(mappedId))
            {
                continue;
            }
            const row = viewState.lastRows.find((entry) =>
                entry.isComponent && entry.value && entry.componentId === mappedId);
            if (row)
            {
                seen.add(mappedId);
                rows.push(row);
            }
        }
        return { candidates, rows };
    }

    function selectFromHits(hits, shiftKey = false)
    {
        if (!hits.length)
        {
            return false;
        }
        if (shiftKey)
        {
            callbacks.onSelectLayer(hits[FIRST_INDEX].layerId, { shiftKey: true });
            return true;
        }
        const currentIdx = hits.findIndex((row) => row.layerId === viewState.lastSelectedId);
        const nextHit = currentIdx >= cfg.zero && hits.length > cfg.stepPositive
            ? hits[(currentIdx + cfg.stepPositive) % hits.length]
            : hits[FIRST_INDEX];
        if (nextHit && nextHit.layerId !== viewState.lastSelectedId)
        {
            callbacks.onSelectLayer(nextHit.layerId, { shiftKey: false });
        }
        return true;
    }

    function pickLayerAt(clientX, clientY, shiftKey = false)
    {
        const frameHit = hitFrameComponentsAt(clientX, clientY);
        if (frameHit.rows.length)
        {
            selectFromHits(frameHit.rows, shiftKey);
            return;
        }
        const faceRect = frameOverlay.getBoundingClientRect();
        if (faceRect.width && faceRect.height)
        {
            const fx = ((clientX - faceRect.left) / faceRect.width) * defaults.percentScale;
            const fy = ((clientY - faceRect.top) / faceRect.height) * defaults.percentScale;
            const overlayHits = viewState.lastRows.filter((row) =>
            {
                if (!row.isOverlay || !row.value || !row.matchesActive || !row.box)
                {
                    return false;
                }
                const halfW = (row.box.widthPct * Math.abs(row.transform.scale)) / HALF;
                const halfH = (row.box.heightPct * Math.abs(row.transform.scale)) / HALF;
                return Math.abs(fx - row.box.leftPct) <= halfW
                    && Math.abs(fy - row.box.topPct) <= halfH;
            });
            if (selectFromHits(overlayHits, shiftKey))
            {
                return;
            }
        }
        const rect = overlay.getBoundingClientRect();
        if (!rect.width || !rect.height)
        {
            return;
        }
        const clickX = ((clientX - rect.left) / rect.width) * defaults.percentScale;
        const clickY = ((clientY - rect.top) / rect.height) * defaults.percentScale;
        const hits = viewState.lastRows.filter((row) =>
        {
            if (!row.value || row.isBackground || row.isComponent || row.isOverlay || !row.box)
            {
                return false;
            }
            const halfW = (row.box.widthPct
                * Math.abs(row.transform.scaleX ?? row.transform.scale)) / HALF;
            const halfH = (row.box.heightPct
                * Math.abs(row.transform.scaleY ?? row.transform.scale)) / HALF;
            return Math.abs(clickX - row.box.leftPct) <= halfW
                && Math.abs(clickY - row.box.topPct) <= halfH;
        });
        if (selectFromHits(hits, shiftKey))
        {
            return;
        }
        const bgRow = viewState.lastRows.find((row) => row.isBackground && row.value);
        if (bgRow && bgRow.layerId !== viewState.lastSelectedId)
        {
            callbacks.onSelectLayer(bgRow.layerId, { shiftKey });
        }
    }

    function wireMoveDrag(boxNode, row, boundsHost)
    {
        boxNode.addEventListener(DomEvent.PointerDown, (event) =>
        {
            if (event.target !== boxNode)
            {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const startX = event.clientX;
            const startY = event.clientY;
            const baseX = row.transform.x ?? defaults.x;
            const baseY = row.transform.y ?? defaults.y;
            const hostBox = boundsHost.getBoundingClientRect();
            let dragged = false;
            boxNode.setPointerCapture?.(event.pointerId);

            function onMove(moveEvent)
            {
                if (row.isLocked || !hostBox.width || !hostBox.height)
                {
                    return;
                }
                const pixelDist = Math.hypot(
                    moveEvent.clientX - startX,
                    moveEvent.clientY - startY,
                );
                if (!dragged && pixelDist <= cfg.clickTolerancePx)
                {
                    return;
                }
                dragged = true;
                let dxPct = ((moveEvent.clientX - startX) / hostBox.width)
                    * defaults.percentScale;
                let dyPct = ((moveEvent.clientY - startY) / hostBox.height)
                    * defaults.percentScale;
                if (moveEvent.shiftKey)
                {
                    if (Math.abs(dxPct) >= Math.abs(dyPct))
                    {
                        dyPct = defaults.y;
                    }
                    else
                    {
                        dxPct = defaults.x;
                    }
                }
                const nextX = snapValue(baseX + dxPct, viewState.snap);
                const nextY = snapValue(baseY + dyPct, viewState.snap);
                snapXLine.hidden = !nextX.snappedCenter;
                snapYLine.hidden = !nextY.snappedCenter;
                callbacks.onLiveTransform(row.layerId, {
                    x: nextX.value,
                    y: nextY.value,
                });
            }

            function onUp(upEvent)
            {
                snapXLine.hidden = true;
                snapYLine.hidden = true;
                window.removeEventListener(DomEvent.PointerMove, onMove);
                window.removeEventListener(DomEvent.PointerUp, onUp);
                if (dragged)
                {
                    callbacks.onCommitTransform();
                }
                else
                {
                    pickLayerAt(upEvent.clientX, upEvent.clientY, Boolean(upEvent.shiftKey));
                }
            }

            window.addEventListener(DomEvent.PointerMove, onMove);
            window.addEventListener(DomEvent.PointerUp, onUp);
        });
    }

    function wireScaleHandle(handle, row, boundsHost, box)
    {
        handle.addEventListener(DomEvent.PointerDown, (event) =>
        {
            if (row.isLocked || !box)
            {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const hostBox = boundsHost.getBoundingClientRect();
            const centerX = hostBox.left
                + (box.leftPct / defaults.percentScale) * hostBox.width;
            const centerY = hostBox.top
                + (box.topPct / defaults.percentScale) * hostBox.height;
            const startDist = Math.max(
                cfg.minDragDistancePx,
                Math.hypot(event.clientX - centerX, event.clientY - centerY),
            );
            const startScaleX = row.transform.scaleX ?? row.transform.scale ?? defaults.scale;
            const startScaleY = row.transform.scaleY ?? row.transform.scale ?? defaults.scale;

            function onMove(moveEvent)
            {
                const dist = Math.max(
                    cfg.minDragDistancePx,
                    Math.hypot(moveEvent.clientX - centerX, moveEvent.clientY - centerY),
                );
                const ratio = dist / startDist;
                const nextScale = clamp(startScaleX * ratio, cfg.minScale, cfg.maxScale);
                const denomX = Math.max(cfg.minDragDistancePx, Math.abs(event.clientX - centerX));
                const denomY = Math.max(cfg.minDragDistancePx, Math.abs(event.clientY - centerY));
                const patch = moveEvent.shiftKey
                    ? {
                        scaleX: clamp(
                            startScaleX * Math.abs((moveEvent.clientX - centerX) / denomX),
                            cfg.minScale,
                            cfg.maxScale,
                        ),
                        scaleY: clamp(
                            startScaleY * Math.abs((moveEvent.clientY - centerY) / denomY),
                            cfg.minScale,
                            cfg.maxScale,
                        ),
                    }
                    : {
                        scale: nextScale,
                        scaleX: defaults.scale,
                        scaleY: defaults.scale,
                    };
                callbacks.onLiveTransform(row.layerId, patch);
            }

            function onUp()
            {
                window.removeEventListener(DomEvent.PointerMove, onMove);
                window.removeEventListener(DomEvent.PointerUp, onUp);
                callbacks.onCommitTransform();
            }

            window.addEventListener(DomEvent.PointerMove, onMove);
            window.addEventListener(DomEvent.PointerUp, onUp);
        });
    }

    function wireRotateHandle(handle, row, boundsHost, box)
    {
        handle.addEventListener(DomEvent.PointerDown, (event) =>
        {
            if (row.isLocked || !box)
            {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const hostBox = boundsHost.getBoundingClientRect();
            const centerX = hostBox.left
                + (box.leftPct / defaults.percentScale) * hostBox.width;
            const centerY = hostBox.top
                + (box.topPct / defaults.percentScale) * hostBox.height;

            function onMove(moveEvent)
            {
                const angle = Math.atan2(moveEvent.clientY - centerY, moveEvent.clientX - centerX)
                    * RAD_TO_DEG + cfg.defaultRotationOffsetDeg;
                let normalized = ((angle + cfg.degreesInHalfTurn) % (cfg.degreesInHalfTurn * HALF))
                    - cfg.degreesInHalfTurn;
                if (moveEvent.shiftKey)
                {
                    normalized = Math.round(normalized / cfg.rotateSnapDeg) * cfg.rotateSnapDeg;
                }
                callbacks.onLiveTransform(row.layerId, { rotation: Math.round(normalized) });
            }

            function onUp()
            {
                window.removeEventListener(DomEvent.PointerMove, onMove);
                window.removeEventListener(DomEvent.PointerUp, onUp);
                callbacks.onCommitTransform();
            }

            window.addEventListener(DomEvent.PointerMove, onMove);
            window.addEventListener(DomEvent.PointerUp, onUp);
        });
    }

    function redrawOverlay()
    {
        overlay.replaceChildren();
        frameOverlay.replaceChildren();
        guidesLayer.hidden = !viewState.showGuides;
        overlay.append(guidesLayer, snapXLine, snapYLine);
        if (viewState.showDefault)
        {
            return;
        }
        const hovered = viewState.lastRows.find((row) =>
            row.layerId === viewState.hoveredLayerId && row.layerId !== viewState.lastSelectedId);
        if (hovered && hovered.value)
        {
            const hoverBox = componentBoxFor(hovered);
            if (hoverBox)
            {
                const hoverNode = El(DomTag.Div, classes.canvasHoverBox);
                positionBoxNode(hoverNode, hovered, hoverBox);
                const hoverText = hovered.isOverlay
                    ? `${designCfg.glyphs.global}${designCfg.punctuation.space}${hovered.label}`
                    : hovered.label;
                hoverNode.append(El(DomTag.Span, classes.hoverLabel, hoverText));
                (hovered.isComponent || hovered.isOverlay ? frameOverlay : overlay).append(hoverNode);
            }
        }
        for (const extraId of viewState.lastSelectedIds)
        {
            if (extraId === viewState.lastSelectedId)
            {
                continue;
            }
            const extraRow = viewState.lastRows.find((entry) => entry.layerId === extraId);
            const extraBox = extraRow && componentBoxFor(extraRow);
            if (extraBox)
            {
                const multiNode = El(DomTag.Div, classes.multiBox);
                positionBoxNode(multiNode, extraRow, extraBox);
                (extraRow.isComponent || extraRow.isOverlay ? frameOverlay : overlay).append(multiNode);
            }
        }
        const selected = viewState.lastRows.find((row) => row.layerId === viewState.lastSelectedId);
        if (!selected || (selected.isOverlay && !selected.matchesActive))
        {
            return;
        }
        const selectedBox = componentBoxFor(selected);
        if (!selectedBox)
        {
            return;
        }
        const targetHost = selected.isComponent || selected.isOverlay ? frameOverlay : overlay;
        const selectBox = El(DomTag.Div, classes.canvasBox);
        selectBox.classList.toggle(classes.canvasLocked, Boolean(selected.isLocked));
        selectBox.classList.toggle(classes.selectHidden, !selected.value);
        if (selected.isOverlay)
        {
            selectBox.classList.add(designCfg.classes.overlayRuleRow);
        }
        if (previousSelectedId !== null && previousSelectedId !== selected.layerId)
        {
            selectBox.classList.add(classes.selectSwitched);
        }
        previousSelectedId = selected.layerId;
        positionBoxNode(selectBox, selected, selectedBox);
        wireMoveDrag(selectBox, selected, targetHost);
        const baseLabel = selected.isOverlay
            ? `${designCfg.glyphs.global}${designCfg.punctuation.space}${selected.label}`
            : selected.label;
        const labelText = selected.value
            ? baseLabel
            : baseLabel + cssParts.openParen + StudioText(Keys.hidden) + cssParts.closeParen;
        const selectLabel = El(DomTag.Span, classes.selectLabel, labelText);
        selectBox.append(selectLabel);
        if (!selected.isLocked && selected.value)
        {
            for (const corner of cfg.handles)
            {
                const handleClass = [
                    classes.canvasHandle,
                    cfg.statePrefix + corner,
                ].join(kit.classSeparator);
                const handle = El(DomTag.Div, handleClass);
                wireScaleHandle(handle, selected, targetHost, selectedBox);
                selectBox.append(handle);
            }
            if (!selected.isOverlay)
            {
                const stem = El(DomTag.Div, classes.canvasRotateStem);
                const knob = El(DomTag.Div, classes.canvasRotateHandle);
                wireRotateHandle(knob, selected, targetHost, selectedBox);
                selectBox.append(stem, knob);
            }
        }
        targetHost.append(selectBox);
    }

    function applyCacheBust(root)
    {
        if (!viewState.artVersion)
        {
            return;
        }
        const images = root.querySelectorAll(DomTag.Image);
        for (const img of images)
        {
            const src = img.getAttribute(kit.picker.srcAttribute);
            if (src)
            {
                const joiner = src.includes(cfg.queryPrefix)
                    ? cfg.cacheBustJoin
                    : cfg.cacheBustQuery;
                img.setAttribute(kit.picker.srcAttribute, src + joiner + viewState.artVersion);
            }
        }
    }

    function updateActiveBadge()
    {
        for (const extraId of viewState.lastSelectedIds)
        {
            if (extraId === viewState.lastSelectedId)
            {
                continue;
            }
            const extraRow = viewState.lastRows.find((entry) => entry.layerId === extraId);
            const extraBox = extraRow && componentBoxFor(extraRow);
            if (extraBox)
            {
                const multiNode = El(DomTag.Div, classes.multiBox);
                positionBoxNode(multiNode, extraRow, extraBox);
                (extraRow.isComponent ? frameOverlay : overlay).append(multiNode);
            }
        }
        const selected = viewState.lastRows.find((row) => row.layerId === viewState.lastSelectedId);
        if (!selected || viewState.showDefault)
        {
            activeBadge.hidden = true;
            return;
        }
        activeBadge.hidden = false;
        activeBadge.textContent = StudioText(Keys.activeBadge, {
            layer: selected.label,
            asset: selected.asset?.name || StudioText(Keys.none),
        });
    }

    function appendGlobalOverlayPreview(card)
    {
        if (viewState.showDefault)
        {
            return;
        }
        const matching = MatchingCustomLayers(card);
        const tempOverlayIdx = OverlayIndexOf(viewState.tempPreview?.layerId);
        const previewRows = matching.map((layer) => ({ ...layer }));
        if (tempOverlayIdx !== null)
        {
            const row = viewState.lastRows.find((entry) => entry.overlayIndex === tempOverlayIdx);
            if (row?.rule)
            {
                const target = previewRows.find((entry) => entry.id === row.rule.id);
                const patch = viewState.tempPreview;
                if (target)
                {
                    if (patch.assetId !== undefined)
                    {
                        target.assetId = patch.assetId;
                    }
                    if (patch.blendMode !== undefined)
                    {
                        target.blendMode = patch.blendMode;
                    }
                    if (patch.transform?.opacity !== undefined)
                    {
                        target.opacity = Math.round(patch.transform.opacity * defaults.percentScale);
                    }
                    if (patch.transform?.scale !== undefined)
                    {
                        target.scale = Math.round(patch.transform.scale * defaults.percentScale);
                    }
                    if (patch.transform?.x !== undefined)
                    {
                        target.x = designCfg.defaults.overlayX + patch.transform.x;
                    }
                    if (patch.transform?.y !== undefined)
                    {
                        target.y = designCfg.defaults.overlayY + patch.transform.y;
                    }
                }
            }
        }
        if (!previewRows.length)
        {
            return;
        }
        const layerWrap = El(DomTag.Div, designCfg.dom.overlayContainerClass);
        for (const layer of previewRows)
        {
            const asset = reviewedCardArtCatalog.assets?.[layer.assetId];
            if (!asset?.path)
            {
                continue;
            }
            const img = El(DomTag.Image);
            const size = `${SafeNum(layer.scale, designCfg.defaults.overlayScale)}${units.percent}`;
            img.src = asset.path;
            img.alt = '';
            const opacityLimit = designCfg.defaults.maxOpacity;
            const opacityValue = Math.max(
                designCfg.defaults.minOpacity,
                Math.min(opacityLimit, SafeNum(layer.opacity, opacityLimit)),
            ) / opacityLimit;
            Object.assign(img.style, {
                position: designCfg.cssValues.absolute,
                left: `${SafeNum(layer.x, designCfg.defaults.overlayX)}${units.percent}`,
                top: `${SafeNum(layer.y, designCfg.defaults.overlayY)}${units.percent}`,
                width: size,
                height: size,
                objectFit: designCfg.cssValues.contain,
                transform: designCfg.cssValues.centerTranslate,
                opacity: String(opacityValue),
                mixBlendMode: layer.blendMode || defaults.blendMode,
                zIndex: String(Math.round(SafeNum(layer.zIndex, designCfg.defaults.overlayZIndex))),
                pointerEvents: designCfg.cssValues.none,
            });
            layerWrap.append(img);
        }
        applyCacheBust(layerWrap);
        faceHost.append(layerWrap);
    }

    function redraw()
    {
        if (viewState.lastItem && callbacks.renderItemPreview)
        {
            renderToolbar();
            compareBadge.hidden = true;
            updateActiveBadge();
            faceHost.replaceChildren();
            const itemWrap = El(DomTag.Div, designCfg.dom.canvasItemHostClass);
            callbacks.renderItemPreview(viewState.lastItem, itemWrap);
            faceHost.append(itemWrap);
            applyFaceSize();
            syncOverlayBounds();
            redrawOverlay();
            return;
        }
        if (!viewState.lastCard)
        {
            return;
        }
        renderToolbar();
        compareBadge.hidden = !viewState.showDefault;
        updateActiveBadge();
        const rawCard = viewState.showDefault
            ? { ...viewState.lastCard, art: undefined }
            : cardWithTemporaryPreview(viewState.lastCard, viewState.tempPreview);
        faceHost.replaceChildren();
        try
        {
            const face = BuildCardFace(rawCard, LiveCardIdFor(rawCard), viewState.upgraded);
            if (face)
            {
                applyCacheBust(face);
                faceHost.append(face);
                appendGlobalOverlayPreview(rawCard);
                applySoloDimming(faceHost, viewState.soloLayerId);
            }
        }
        catch
        {
            faceHost.textContent = StudioText(Keys.none);
        }
        applyFaceSize();
        syncOverlayBounds();
        redrawOverlay();
    }

    const resizeObserver = globalThis.ResizeObserver
        ? new globalThis.ResizeObserver(() =>
        {
            const nextW = Math.round(viewport.clientWidth);
            const nextH = Math.round(viewport.clientHeight);
            if (nextW === lastViewportW && nextH === lastViewportH)
            {
                return;
            }
            lastViewportW = nextW;
            lastViewportH = nextH;
            if (resizeFrame)
            {
                cancelAnimationFrame(resizeFrame);
            }
            resizeFrame = requestAnimationFrame(() =>
            {
                resizeFrame = cfg.zero;
                if (!viewState.userZoomed)
                {
                    fitZoom(cfg.maxAutoFitZoom);
                }
                else
                {
                    syncOverlayBounds();
                }
            });
        })
        : null;
    resizeObserver?.observe(viewport);

    // Wheel over the preview viewport zooms smoothly in or out.
    viewport.addEventListener(events.wheel, (event) =>
    {
        event.preventDefault();
        viewState.userZoomed = true;
        const direction = event.deltaY < cfg.zero
            ? cfg.stepPositive
            : cfg.stepNegative;
        setZoom(viewState.zoom + direction * cfg.wheelZoomFactor);
    }, { passive: false });
    viewport.title = StudioText(Keys.wheelZoomTip);

    // Click on overlay outside active box picks the topmost visible layer (or background).
    overlay.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.target !== overlay)
        {
            return;
        }
        pickLayerAt(event.clientX, event.clientY, Boolean(event.shiftKey));
    });

    function frameComponentLabel(componentId)
    {
        const mapped = cfg.frameComponentMap[componentId];
        return StudioText(
            mapped
                ? cfg.frameComponentTextPrefix + mapped
                : cfg.frameComponentFallbackKey,
        );
    }

    function flashFrameComponent(rect, label)
    {
        const scalerBox = scaler.getBoundingClientRect();
        if (!scalerBox.width || !scalerBox.height)
        {
            return;
        }
        frameFlash.style.left = Pixels(Math.round(rect.left - scalerBox.left));
        frameFlash.style.top = Pixels(Math.round(rect.top - scalerBox.top));
        frameFlash.style.width = Pixels(Math.round(rect.width));
        frameFlash.style.height = Pixels(Math.round(rect.height));
        frameFlashTag.textContent = label;
        frameFlash.hidden = false;
        if (frameFlashTimer)
        {
            clearTimeout(frameFlashTimer);
        }
        frameFlashTimer = setTimeout(() =>
        {
            frameFlash.hidden = true;
            frameFlashTimer = cfg.zero;
        }, cfg.frameFlashMs);
    }

    // Click on card components outside the art window selects them directly; icon rail symbols jump straight to Icon Rail.
    faceHost.addEventListener(DomEvent.Click, (event) =>
    {
        const iconSymbol = event.target?.closest?.(designCfg.dom.iconRailSelector);
        if (iconSymbol && callbacks.onClickIconRail)
        {
            event.stopPropagation();
            const iconId = iconSymbol.getAttribute(designCfg.dom.iconIdAttr) || null;
            callbacks.onClickIconRail(iconId);
            return;
        }
        const { candidates, rows } = hitFrameComponentsAt(event.clientX, event.clientY);
        if (selectFromHits(rows, Boolean(event.shiftKey)))
        {
            return;
        }
        const match = candidates[FIRST_INDEX];
        if (!match)
        {
            return;
        }
        const label = frameComponentLabel(match.id);
        flashFrameComponent(match.rect, label);
        callbacks.onClickFrameComponent?.(label);
    });

    function hoveredLayerAt(clientX, clientY)
    {
        const frameHit = hitFrameComponentsAt(clientX, clientY);
        if (frameHit.rows.length)
        {
            return frameHit.rows[FIRST_INDEX].layerId;
        }
        const rect = overlay.getBoundingClientRect();
        if (
            !rect.width
            || !rect.height
            || clientX < rect.left
            || clientX > rect.right
            || clientY < rect.top
            || clientY > rect.bottom
        )
        {
            return null;
        }
        const cx = ((clientX - rect.left) / rect.width) * defaults.percentScale;
        const cy = ((clientY - rect.top) / rect.height) * defaults.percentScale;
        const artHit = viewState.lastRows.find((row) =>
        {
            if (!row.value || row.isBackground || row.isComponent || row.isOverlay || !row.box)
            {
                return false;
            }
            const halfW = (row.box.widthPct
                * Math.abs(row.transform.scaleX ?? row.transform.scale)) / HALF;
            const halfH = (row.box.heightPct
                * Math.abs(row.transform.scaleY ?? row.transform.scale)) / HALF;
            return Math.abs(cx - row.box.leftPct) <= halfW
                && Math.abs(cy - row.box.topPct) <= halfH;
        });
        return artHit?.layerId ?? null;
    }

    scaler.addEventListener(DomEvent.PointerMove, (event) =>
    {
        if (event.buttons || viewState.showDefault)
        {
            return;
        }
        const nextHover = hoveredLayerAt(event.clientX, event.clientY);
        if (nextHover !== viewState.hoveredLayerId)
        {
            viewState.hoveredLayerId = nextHover;
            redrawOverlay();
        }
    });
    scaler.addEventListener(kit.events.pointerLeave, () =>
    {
        if (viewState.hoveredLayerId !== null)
        {
            viewState.hoveredLayerId = null;
            redrawOverlay();
        }
    });

    // Drag-and-drop an asset thumbnail directly onto the card canvas to add a custom layer at drop point.
    overlay.addEventListener(events.dragOver, (event) =>
    {
        event.preventDefault();
        overlay.classList.add(classes.canvasDropActive);
    });
    overlay.addEventListener(events.dragLeave, () =>
    {
        overlay.classList.remove(classes.canvasDropActive);
    });
    overlay.addEventListener(events.drop, (event) =>
    {
        event.preventDefault();
        overlay.classList.remove(classes.canvasDropActive);
        const rect = overlay.getBoundingClientRect();
        const dropX = rect.width
            ? Math.round((((event.clientX - rect.left) / rect.width)
                * defaults.percentScale) - cfg.centerPct)
            : defaults.x;
        const dropY = rect.height
            ? Math.round((((event.clientY - rect.top) / rect.height)
                * defaults.percentScale) - cfg.centerPct)
            : defaults.y;
        const files = [...(event.dataTransfer?.files || [])];
        const imageFile = files.find((file) => file.type?.startsWith(cfg.imageMimePrefix));
        if (imageFile && callbacks.onDropFile)
        {
            callbacks.onDropFile(imageFile, { x: dropX, y: dropY });
            return;
        }
        const assetId = event.dataTransfer?.getData(cfg.dragAssetMime)
            || event.dataTransfer?.getData(cfg.dragTextMime);
        if (!assetId)
        {
            return;
        }
        callbacks.onDropAsset(assetId, { x: dropX, y: dropY });
    });

    return {
        node: wrap,
        fit: (capMax = cfg.maxAutoFitZoom) =>
        {
            viewState.userZoomed = false;
            fitZoom(capMax);
        },
        destroy: () =>
        {
            if (resizeFrame)
            {
                cancelAnimationFrame(resizeFrame);
                resizeFrame = cfg.zero;
            }
            if (frameFlashTimer)
            {
                clearTimeout(frameFlashTimer);
                frameFlashTimer = cfg.zero;
            }
            resizeObserver?.disconnect();
        },
        update: (card, rows, selectedId, artVersion = cfg.zero, selectedIds = []) =>
        {
            viewState.lastItem = null;
            viewState.lastCard = card;
            viewState.lastRows = rows;
            viewState.lastSelectedId = selectedId;
            viewState.artVersion = artVersion;
            viewState.lastSelectedIds = selectedIds;
            redraw();
        },
        updateItem: (item, rows, selectedId, artVersion = cfg.zero) =>
        {
            viewState.lastCard = null;
            viewState.lastItem = item;
            viewState.lastRows = rows;
            viewState.lastSelectedId = selectedId;
            viewState.artVersion = artVersion;
            viewState.lastSelectedIds = selectedId ? [selectedId] : [];
            redraw();
        },
        measureBox: (row) => componentBoxFor(row),
        setHoveredLayer: (layerId) =>
        {
            viewState.hoveredLayerId = layerId;
            redrawOverlay();
        },
        setSoloLayer: (layerId) =>
        {
            viewState.soloLayerId = layerId;
            redraw();
        },
        setTempPreview: (preview) =>
        {
            viewState.tempPreview = preview;
            redraw();
        },
    };
}
