// Reusable Color Swatch Picker + Interactive HSV Color Wheel for Art Layers and Design Studio.
// Supports smooth pointer-captured wheel & brightness dragging, curated swatches, and hex input.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { KitFrame, KitZoom } from '../kit/kitHost.js';
import { CloseMenu } from '../kit/menu.js';

const { studioSections } = inspector;
const { art } = studioSections;

const {
    colorPicker: cfg,
    events: artEvents,
    glyphs,
    textKeys: Keys,
    units,
} = artStudio;
const Cls = cfg.classes;
const MathCfg = cfg.math;
const HEX_PATTERN = new RegExp(cfg.hexRegex, cfg.hexFlags);
const RGB_MAX = MathCfg.rgbMax;
const SECTORS = MathCfg.six;
const SECTOR_DEG = cfg.fullCircleDeg / SECTORS;
const TWO_PI = Math.PI * MathCfg.two;
const HALF = MathCfg.two;
const PIXEL_CENTER = MathCfg.half;
const ZERO = MathCfg.zero;
const ONE = MathCfg.one;
const TWO = MathCfg.two;
const THREE = MathCfg.three;
const FOUR = MathCfg.four;
const FIVE = MathCfg.five;
const SHORT_HEX_LEN = MathCfg.three;
const FULL_HEX_LEN = MathCfg.six;
const CHANNEL_SHIFT = MathCfg.two;
const BLUE_OFFSET = MathCfg.four;

let activePopover = null;

function clampUnit(value)
{
    return Math.max(ZERO, Math.min(ONE, value));
}

function toHexByte(unit)
{
    const clamped = Math.round(clampUnit(unit) * RGB_MAX);
    return clamped.toString(cfg.hexRadix).padStart(cfg.hexPadLength, cfg.hexPadChar);
}

/** Normalizes a 3- or 6-digit hex color string to lowercase #rrggbb, or returns null. */
export function NormalizeHex(raw)
{
    if (typeof raw !== art.stringType)
    {
        return null;
    }
    const trimmed = raw.trim();
    if (!HEX_PATTERN.test(trimmed))
    {
        return null;
    }
    const bare = trimmed.startsWith(cfg.hexPrefix)
        ? trimmed.slice(ONE)
        : trimmed;
    const expanded = bare.length === SHORT_HEX_LEN
        ? bare.split('').map((ch) => ch + ch).join('')
        : bare;
    return `${cfg.hexPrefix}${expanded.toLowerCase()}`;
}

/** Converts HSV (h in 0..360, s in 0..1, v in 0..1) into a lowercase #rrggbb hex string. */
export function HsvToHex(hue, saturation, value)
{
    const wrappedHue = ((hue % cfg.fullCircleDeg) + cfg.fullCircleDeg) % cfg.fullCircleDeg;
    const sat = clampUnit(saturation);
    const val = clampUnit(value);
    const chroma = val * sat;
    const sector = wrappedHue / SECTOR_DEG;
    const second = chroma * (ONE - Math.abs((sector % HALF) - ONE));
    const match = val - chroma;
    let red = ZERO;
    let green = ZERO;
    let blue = ZERO;
    if (sector < ONE)
    {
        red = chroma;
        green = second;
    }
    else if (sector < TWO)
    {
        red = second;
        green = chroma;
    }
    else if (sector < THREE)
    {
        green = chroma;
        blue = second;
    }
    else if (sector < FOUR)
    {
        green = second;
        blue = chroma;
    }
    else if (sector < FIVE)
    {
        red = second;
        blue = chroma;
    }
    else
    {
        red = chroma;
        blue = second;
    }
    return `${cfg.hexPrefix}${toHexByte(red + match)}${toHexByte(green + match)}${toHexByte(blue + match)}`;
}

/** Converts a hex string (#rgb or #rrggbb) into { h: 0..360, s: 0..1, v: 0..1 }. */
export function HexToHsv(raw)
{
    const hex = NormalizeHex(raw);
    if (!hex)
    {
        return {
            h: cfg.fallbackHue,
            s: cfg.fallbackSaturation,
            v: cfg.fallbackValue,
        };
    }
    const bare = hex.slice(ONE);
    const red = parseInt(bare.slice(ZERO, CHANNEL_SHIFT), cfg.hexRadix) / RGB_MAX;
    const green = parseInt(bare.slice(CHANNEL_SHIFT, BLUE_OFFSET), cfg.hexRadix) / RGB_MAX;
    const blue = parseInt(bare.slice(BLUE_OFFSET, FULL_HEX_LEN), cfg.hexRadix) / RGB_MAX;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const delta = max - min;
    let hue = ZERO;
    if (delta > ZERO)
    {
        if (max === red)
        {
            hue = SECTOR_DEG * (((green - blue) / delta) % SECTORS);
        }
        else if (max === green)
        {
            hue = SECTOR_DEG * (((blue - red) / delta) + HALF);
        }
        else
        {
            hue = SECTOR_DEG * (((red - green) / delta) + BLUE_OFFSET);
        }
        if (hue < ZERO)
        {
            hue += cfg.fullCircleDeg;
        }
    }
    return {
        h: hue,
        s: max > ZERO
            ? delta / max
            : ZERO,
        v: max,
    };
}

function drawWheelCanvas(canvas, brightness)
{
    const size = cfg.wheelSizePx;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext(cfg.context2d);
    if (!ctx)
    {
        return;
    }
    const radius = size / HALF;
    const image = ctx.createImageData(size, size);
    const data = image.data;
    const val = clampUnit(brightness);
    for (let row = ZERO; row < size; row += ONE)
    {
        const dy = row + PIXEL_CENTER - radius;
        for (let col = ZERO; col < size; col += ONE)
        {
            const dx = col + PIXEL_CENTER - radius;
            const dist = Math.hypot(dx, dy);
            const idx = (row * size + col) * BLUE_OFFSET;
            if (dist > radius)
            {
                data[idx + THREE] = ZERO;
                continue;
            }
            const sat = Math.min(ONE, dist / radius);
            const angle = Math.atan2(dy, dx);
            const hue = ((angle * cfg.halfCircleDeg) / Math.PI + cfg.fullCircleDeg)
                % cfg.fullCircleDeg;
            const hex = HsvToHex(hue, sat, val);
            data[idx] = parseInt(hex.slice(ONE, ONE + CHANNEL_SHIFT), cfg.hexRadix);
            data[idx + ONE] = parseInt(hex.slice(ONE + CHANNEL_SHIFT, ONE + BLUE_OFFSET), cfg.hexRadix);
            data[idx + CHANNEL_SHIFT] = parseInt(hex.slice(ONE + BLUE_OFFSET), cfg.hexRadix);
            const edgeAlpha = dist > radius - ONE
                ? clampUnit(radius - dist)
                : ONE;
            data[idx + THREE] = Math.round(edgeAlpha * RGB_MAX);
        }
    }
    ctx.putImageData(image, ZERO, ZERO);
}

/** Closes any currently open Art Color Swatch & Wheel popover. */
export function CloseArtColorPopover()
{
    if (!activePopover)
    {
        return;
    }
    const { popover, cleanup } = activePopover;
    activePopover = null;
    cleanup();
    popover.remove();
}

function positionPopover(popover, anchor)
{
    const zoom = KitZoom() || ONE;
    const anchorBox = anchor.getBoundingClientRect();
    const popBox = popover.getBoundingClientRect();
    const viewW = window.innerWidth / zoom;
    const viewH = window.innerHeight / zoom;
    const anchorLeft = anchorBox.left / zoom;
    const anchorRight = anchorBox.right / zoom;
    const anchorTop = anchorBox.top / zoom;
    const anchorBottom = anchorBox.bottom / zoom;
    const popW = (popBox.width / zoom) || cfg.popoverWidthPx;
    const popH = popBox.height / zoom;
    const margin = cfg.viewportMarginPx;
    let left = anchorRight - popW;
    if (left < margin)
    {
        left = anchorLeft;
    }
    left = Math.max(margin, Math.min(left, viewW - popW - margin));
    let top = anchorBottom + cfg.popoverGapPx;
    if (top + popH > viewH - margin)
    {
        top = Math.max(margin, anchorTop - popH - cfg.popoverGapPx);
    }
    popover.style.left = Pixels(Math.round(left));
    popover.style.top = Pixels(Math.round(top));
}

function mergedSwatches(swatches)
{
    const seen = new Set();
    const result = [];
    for (const entry of swatches || [])
    {
        const norm = NormalizeHex(entry?.value || entry?.color);
        if (!norm || seen.has(norm))
        {
            continue;
        }
        seen.add(norm);
        result.push({
            value: norm,
            label: entry.label || norm.toUpperCase(),
        });
    }
    for (const raw of cfg.neutralSwatches)
    {
        const norm = NormalizeHex(raw);
        if (!norm || seen.has(norm))
        {
            continue;
        }
        seen.add(norm);
        result.push({
            value: norm,
            label: norm.toUpperCase(),
        });
    }
    return result;
}

function displayLabelFor(value, defaultLabel, extraOptions, swatches)
{
    const special = (extraOptions || []).find((opt) => opt.value === value);
    if (special)
    {
        return special.label;
    }
    const norm = NormalizeHex(value);
    if (!norm)
    {
        return defaultLabel;
    }
    const preset = swatches.find((entry) => entry.value === norm);
    if (preset && preset.label !== norm.toUpperCase())
    {
        return preset.label.split(art.tintLabelSeparator)[ZERO];
    }
    return norm.toUpperCase();
}

function paintSwatchDot(dot, value, displayColor, extraOptions)
{
    const special = (extraOptions || []).find((opt) => opt.value === value);
    const isNone = Boolean(special?.isNone);
    const isDefault = !NormalizeHex(value) && !special?.swatch && !isNone;
    dot.classList.toggle(Cls.swatchNone, isNone);
    dot.classList.toggle(Cls.swatchDefault, isDefault);
    if (isNone)
    {
        dot.style.background = '';
        return;
    }
    const fill = NormalizeHex(value) || NormalizeHex(special?.swatch) || NormalizeHex(displayColor);
    dot.style.background = fill || '';
}

function openColorPopover({
    anchor,
    getState,
    defaultLabel,
    resetValue,
    extraOptions,
    swatches,
    onApplyLive,
    onApplyCommit,
    onHover,
})
{
    if (activePopover?.anchor === anchor)
    {
        CloseArtColorPopover();
        return;
    }
    CloseMenu();
    CloseArtColorPopover();

    const host = KitFrame() || document.body;
    const popover = El(DomTag.Div, Cls.popover);
    popover.addEventListener(DomEvent.PointerDown, (event) => event.stopPropagation());

    const initial = getState();
    const initialHex = NormalizeHex(initial.value)
        || NormalizeHex(initial.displayColor)
        || cfg.defaultHex;
    const hsv = HexToHsv(initialHex);

    const wheelWrap = El(DomTag.Div, Cls.wheelWrap);
    wheelWrap.title = StudioText(Keys.colorWheelTip);
    const wheelCanvas = El(cfg.canvasTag, Cls.wheelCanvas);
    const wheelKnob = El(DomTag.Span, Cls.wheelKnob);
    wheelWrap.append(wheelCanvas, wheelKnob);

    const valueBar = El(DomTag.Div, Cls.valueBar);
    valueBar.title = StudioText(Keys.colorBrightnessTip);
    const valueKnob = El(DomTag.Span, Cls.valueKnob);
    valueBar.append(valueKnob);

    const hexRow = El(DomTag.Div, Cls.hexRow);
    const previewDot = El(DomTag.Span, Cls.previewDot);
    const hexInput = El(DomTag.Input, Cls.hexInput);
    hexInput.type = InputType.text;
    hexInput.maxLength = cfg.maxHexLength;
    hexInput.title = StudioText(Keys.colorHexTip);
    hexInput.setAttribute(kit.menu.ariaLabelAttribute, StudioText(Keys.color));
    const resetBtn = El(DomTag.Button, Cls.resetBtn, defaultLabel);
    resetBtn.type = InputType.button;
    resetBtn.title = StudioText(Keys.colorResetTip);
    hexRow.append(previewDot, hexInput, resetBtn);

    const swatchesHead = El(DomTag.Div, Cls.swatchesHead, StudioText(Keys.colorSwatchesHead));
    const swatchGrid = El(DomTag.Div, Cls.swatchGrid);
    const swatchNodes = [];

    function syncVisuals(selectedValue)
    {
        const currentHex = HsvToHex(hsv.h, hsv.s, hsv.v);
        drawWheelCanvas(wheelCanvas, hsv.v);
        const radius = cfg.wheelSizePx / HALF;
        const rad = (hsv.h / cfg.fullCircleDeg) * TWO_PI;
        const knobX = radius + Math.cos(rad) * hsv.s * radius;
        const knobY = radius + Math.sin(rad) * hsv.s * radius;
        wheelKnob.style.left = Pixels(Math.round(knobX));
        wheelKnob.style.top = Pixels(Math.round(knobY));
        wheelKnob.style.background = currentHex;

        const fullBright = HsvToHex(hsv.h, hsv.s, ONE);
        valueBar.style.background = `${cfg.gradientPrefix}${cfg.blackHex}${cfg.gradientComma}${fullBright}${cfg.gradientSuffix}`;
        valueKnob.style.left = `${Math.round(hsv.v * art.percentScale)}${units.percent}`;
        valueKnob.style.background = currentHex;

        previewDot.style.background = currentHex;
        if (document.activeElement !== hexInput)
        {
            hexInput.value = currentHex.toUpperCase();
        }
        const normSelected = NormalizeHex(selectedValue);
        for (const entry of swatchNodes)
        {
            const active = entry.isHex
                ? normSelected === entry.value
                : selectedValue === entry.value;
            entry.node.classList.toggle(Cls.selected, active);
        }
    }

    function applyWheelPointer(event)
    {
        const rect = wheelCanvas.getBoundingClientRect();
        if (!rect.width || !rect.height)
        {
            return null;
        }
        const cx = rect.left + rect.width / HALF;
        const cy = rect.top + rect.height / HALF;
        const dx = event.clientX - cx;
        const dy = event.clientY - cy;
        const radius = Math.min(rect.width, rect.height) / HALF;
        hsv.h = ((Math.atan2(dy, dx) * cfg.halfCircleDeg) / Math.PI + cfg.fullCircleDeg)
            % cfg.fullCircleDeg;
        hsv.s = clampUnit(Math.hypot(dx, dy) / radius);
        const hex = HsvToHex(hsv.h, hsv.s, hsv.v);
        syncVisuals(hex);
        return hex;
    }

    wheelWrap.addEventListener(DomEvent.PointerDown, (event) =>
    {
        if (event.button !== ZERO)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        wheelWrap.setPointerCapture?.(event.pointerId);
        let latest = applyWheelPointer(event);
        if (latest)
        {
            onApplyLive(latest);
        }
        const onMove = (moveEvent) =>
        {
            const next = applyWheelPointer(moveEvent);
            if (next)
            {
                latest = next;
                onApplyLive(next);
            }
        };
        const onUp = () =>
        {
            wheelWrap.removeEventListener(DomEvent.PointerMove, onMove);
            wheelWrap.removeEventListener(DomEvent.PointerUp, onUp);
            wheelWrap.removeEventListener(artEvents.pointerCancel, onUp);
            if (latest)
            {
                onApplyCommit(latest);
            }
        };
        wheelWrap.addEventListener(DomEvent.PointerMove, onMove);
        wheelWrap.addEventListener(DomEvent.PointerUp, onUp);
        wheelWrap.addEventListener(artEvents.pointerCancel, onUp);
    });

    function applyValuePointer(event)
    {
        const rect = valueBar.getBoundingClientRect();
        if (!rect.width)
        {
            return null;
        }
        hsv.v = clampUnit((event.clientX - rect.left) / rect.width);
        const hex = HsvToHex(hsv.h, hsv.s, hsv.v);
        syncVisuals(hex);
        return hex;
    }

    valueBar.addEventListener(DomEvent.PointerDown, (event) =>
    {
        if (event.button !== ZERO)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        valueBar.setPointerCapture?.(event.pointerId);
        let latest = applyValuePointer(event);
        if (latest)
        {
            onApplyLive(latest);
        }
        const onMove = (moveEvent) =>
        {
            const next = applyValuePointer(moveEvent);
            if (next)
            {
                latest = next;
                onApplyLive(next);
            }
        };
        const onUp = () =>
        {
            valueBar.removeEventListener(DomEvent.PointerMove, onMove);
            valueBar.removeEventListener(DomEvent.PointerUp, onUp);
            valueBar.removeEventListener(artEvents.pointerCancel, onUp);
            if (latest)
            {
                onApplyCommit(latest);
            }
        };
        valueBar.addEventListener(DomEvent.PointerMove, onMove);
        valueBar.addEventListener(DomEvent.PointerUp, onUp);
        valueBar.addEventListener(artEvents.pointerCancel, onUp);
    });

    // The field shows a fallback hex for default colours; commit it only once the user typed.
    let hexEdited = false;
    hexInput.addEventListener(DomEvent.Input, () =>
    {
        hexEdited = true;
        const parsed = NormalizeHex(hexInput.value);
        if (!parsed)
        {
            return;
        }
        Object.assign(hsv, HexToHsv(parsed));
        syncVisuals(parsed);
        onApplyLive(parsed);
    });
    hexInput.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            event.stopPropagation();
            const parsed = NormalizeHex(hexInput.value);
            if (parsed)
            {
                Object.assign(hsv, HexToHsv(parsed));
                syncVisuals(parsed);
                onApplyCommit(parsed);
            }
            hexEdited = false;
            hexInput.blur();
        }
        else if (event.key === KeyName.Escape)
        {
            event.preventDefault();
            event.stopPropagation();
            CloseArtColorPopover();
        }
    });
    hexInput.addEventListener(DomEvent.Blur, () =>
    {
        const parsed = NormalizeHex(hexInput.value);
        const wasEdited = hexEdited;
        hexEdited = false;
        if (parsed && wasEdited)
        {
            Object.assign(hsv, HexToHsv(parsed));
            syncVisuals(parsed);
            onApplyCommit(parsed);
        }
        else
        {
            hexInput.value = HsvToHex(hsv.h, hsv.s, hsv.v).toUpperCase();
        }
    });

    resetBtn.addEventListener(DomEvent.Click, () =>
    {
        onApplyCommit(resetValue);
        syncVisuals(resetValue);
    });

    for (const option of extraOptions || [])
    {
        const btn = El(DomTag.Button, Cls.swatchSpecial);
        btn.type = InputType.button;
        btn.title = option.tip || option.label;
        const dot = El(DomTag.Span, Cls.swatch);
        paintSwatchDot(dot, option.value, option.swatch, extraOptions);
        btn.append(dot, El(DomTag.Span, '', option.label));
        btn.addEventListener(DomEvent.Click, () =>
        {
            onApplyCommit(option.value);
            syncVisuals(option.value);
        });
        if (onHover)
        {
            btn.addEventListener(kit.events.pointerEnter, () => onHover(option.value));
            btn.addEventListener(kit.events.pointerLeave, () => onHover(null));
        }
        swatchGrid.append(btn);
        swatchNodes.push({
            node: btn,
            value: option.value,
            isHex: false,
        });
    }

    for (const swatch of swatches)
    {
        const btn = El(DomTag.Button, Cls.swatchItem);
        btn.type = InputType.button;
        btn.title = `${swatch.label}${cfg.tipOpenParen}${swatch.value.toUpperCase()}${cfg.tipCloseParen}`;
        btn.setAttribute(kit.menu.ariaLabelAttribute, swatch.label);
        btn.style.background = swatch.value;
        btn.addEventListener(DomEvent.Click, () =>
        {
            Object.assign(hsv, HexToHsv(swatch.value));
            syncVisuals(swatch.value);
            onApplyLive(swatch.value);
            onApplyCommit(swatch.value);
        });
        if (onHover)
        {
            btn.addEventListener(kit.events.pointerEnter, () => onHover(swatch.value));
            btn.addEventListener(kit.events.pointerLeave, () => onHover(null));
        }
        swatchGrid.append(btn);
        swatchNodes.push({
            node: btn,
            value: swatch.value,
            isHex: true,
        });
    }

    popover.append(wheelWrap, valueBar, hexRow, swatchesHead, swatchGrid);
    host.append(popover);
    syncVisuals(initial.value);
    positionPopover(popover, anchor);

    const onOutside = (event) =>
    {
        if (popover.contains(event.target) || anchor.contains(event.target))
        {
            return;
        }
        CloseArtColorPopover();
    };
    const onKey = (event) =>
    {
        if (event.key === KeyName.Escape)
        {
            event.preventDefault();
            event.stopPropagation();
            CloseArtColorPopover();
        }
    };
    const onScroll = () =>
    {
        if (!anchor.isConnected)
        {
            CloseArtColorPopover();
            return;
        }
        positionPopover(popover, anchor);
    };
    document.addEventListener(DomEvent.PointerDown, onOutside, true);
    document.addEventListener(DomEvent.KeyDown, onKey, true);
    window.addEventListener(kit.events.resize, onScroll);

    activePopover = {
        anchor,
        popover,
        cleanup: () =>
        {
            onHover?.(null);
            document.removeEventListener(DomEvent.PointerDown, onOutside, true);
            document.removeEventListener(DomEvent.KeyDown, onKey, true);
            window.removeEventListener(kit.events.resize, onScroll);
        },
    };
}

/**
 * Builds an inline Color swatch button paired with a floating Swatch + HSV Color Wheel popover.
 * Returns { rowEl, setValue } for live two-way sync.
 */
export function BuildArtColorControl({
    label,
    value,
    displayColor = null,
    defaultLabel = StudioText(Keys.colorDefault),
    resetValue = null,
    extraOptions = null,
    swatches = [],
    onLive,
    onCommit,
    onHover,
})
{
    const palette = mergedSwatches(swatches);
    const options = extraOptions || [
        {
            value: resetValue,
            label: defaultLabel,
            isDefault: true,
        },
    ];
    let currentValue = value;

    const rowEl = El(DomTag.Div, Cls.row);
    const labelEl = El(DomTag.Span, art.tuneSliderLabelClass, label);
    const controls = El(DomTag.Div, Cls.controls);
    const trigger = El(DomTag.Button, Cls.trigger);
    trigger.type = InputType.button;
    trigger.title = StudioText(Keys.colorTip);
    const swatchDot = El(DomTag.Span, Cls.swatch);
    const textSpan = El(DomTag.Span, Cls.label);
    const caret = El(DomTag.Span, inspector.classes.caret, glyphs.dropdown);
    trigger.append(swatchDot, textSpan, caret);

    const clearBtn = El(DomTag.Button, Cls.clearBtn, glyphs.delete);
    clearBtn.type = InputType.button;
    clearBtn.title = StudioText(Keys.colorResetTip);

    function syncButton(next)
    {
        currentValue = next;
        paintSwatchDot(swatchDot, currentValue, displayColor, options);
        textSpan.textContent = displayLabelFor(currentValue, defaultLabel, options, palette);
        clearBtn.hidden = currentValue === resetValue
            || (resetValue === null && (currentValue === null || currentValue === undefined));
    }

    syncButton(currentValue);

    trigger.addEventListener(DomEvent.PointerDown, (event) => event.stopPropagation());
    trigger.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        openColorPopover({
            anchor: trigger,
            getState: () => ({
                value: currentValue,
                displayColor,
            }),
            defaultLabel,
            resetValue,
            extraOptions: options,
            swatches: palette,
            onApplyLive: (next) =>
            {
                syncButton(next);
                onLive?.(next);
            },
            onApplyCommit: (next) =>
            {
                syncButton(next);
                onCommit?.(next);
            },
            onHover,
        });
    });

    clearBtn.addEventListener(DomEvent.PointerDown, (event) => event.stopPropagation());
    clearBtn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        syncButton(resetValue);
        onLive?.(resetValue);
        onCommit?.(resetValue);
    });

    controls.append(trigger, clearBtn);
    rowEl.append(labelEl, controls);
    return {
        rowEl,
        setValue: syncButton,
    };
}
