// Tune in place: while Studio's toggle is on, the hovered, selected or pinned hand card shows two
// handles. Dragging the top handle sets the lift; dragging the corner or turning the wheel sets
// the scale. Every change is written to balance.handFeel and sent to Studio, which writes the
// same section, so the settings stay the one authority.
import { balance } from '../../content/balance.js';
import { studioDebugProtocol as protocol } from '../../content/generated/studioDebugProtocol.js';

const CARD_SELECTOR = '.hand .card';
const SELECTED_SELECTOR = '.hand .card.selected, .hand .card.inspection-selected';
const HOVERED_SELECTOR = '.hand .card:hover';
const PIN_SELECTED_SELECTOR = '.hand .card[data-hand-pin="selected"]';
const SELECTED_GROUP = `${SELECTED_SELECTOR}, ${PIN_SELECTED_SELECTOR}`;
const OVERLAY_TAG = 'div';
const POINTER_DOWN = 'pointerdown';
const POINTER_MOVE = 'pointermove';
const POINTER_UP = 'pointerup';
const WHEEL = 'wheel';
const PIXELS = 'px';
const SELECTED_SCALE = 'selectedScale';
const HOVER_SCALE = 'hoverScale';
const LIFT_FIELD = 'extraLiftCardHeights';
const CLASS_DOT = '.';
const DECIMAL_BASE = 10;
const NEUTRAL = 1;
const NONE = 0;
const LAST = -1;

let enabled = false;
let send = () => null;
let overlay = null;
let frameId = NONE;
let target = null;
let drag = null;
let pending = new Map();

function tune()
{
    return balance.handFeel.tune;
}

function isSelected(card)
{
    return card.matches(SELECTED_GROUP);
}

function currentTarget()
{
    const pinned = `${CARD_SELECTOR}[${balance.handFeel.pin.attribute}]`;
    const found = document.querySelector(SELECTED_SELECTOR)
        ?? document.querySelector(PIN_SELECTED_SELECTOR)
        ?? document.querySelector(HOVERED_SELECTOR)
        ?? document.querySelector(pinned);
    return found ?? (drag
        ? target
        : null);
}

function fieldOf(card)
{
    return isSelected(card)
        ? SELECTED_SCALE
        : HOVER_SCALE;
}

function round(value)
{
    const factor = DECIMAL_BASE ** tune().decimals;
    return Math.round(value * factor) / factor;
}

function clamp(value, low, high)
{
    return Math.min(high, Math.max(low, value));
}

// One edit per frame goes to Studio, however many pointer events came in.
function flush()
{
    pending.forEach((value, field) => send({
        key: tune().settingsKey,
        path: [field],
        value,
    }));
    pending = new Map();
}

function commit(field, value)
{
    balance.handFeel[field] = value;
    globalThis.dispatchEvent(new globalThis.CustomEvent(protocol.liveConfig.refreshEvent));
    pending.set(field, value);
    globalThis.requestAnimationFrame(flush);
}

function setScale(card, value)
{
    const { minScale, maxScale } = tune();
    commit(fieldOf(card), round(clamp(value, minScale, maxScale)));
}

function setLift(value)
{
    const { minLift, maxLift } = tune();
    commit(LIFT_FIELD, round(clamp(value, minLift, maxLift)));
}

function scaleOf(card)
{
    return balance.handFeel[fieldOf(card)] ?? NEUTRAL;
}

function restHeight(card)
{
    return card.getBoundingClientRect().height / scaleOf(card);
}

function startDrag(event, kind)
{
    const card = target;
    if (!card)
    {
        return;
    }
    const rect = card.getBoundingClientRect();
    drag = {
        kind,
        card,
        x: event.clientX,
        y: event.clientY,
        scale: scaleOf(card),
        lift: balance.handFeel[LIFT_FIELD],
        width: rect.width,
        height: restHeight(card),
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
}

function onMove(event)
{
    if (!drag)
    {
        return;
    }
    if (drag.kind === tune().liftClass)
    {
        setLift(drag.lift + (drag.y - event.clientY) / drag.height);
        return;
    }
    const grown = drag.width + event.clientX - drag.x;
    setScale(drag.card, drag.scale * grown / drag.width);
}

function isOverTarget(event, card)
{
    const overCard = event.target.closest?.(CARD_SELECTOR) === card;
    const overHandles = event.target.closest?.(CLASS_DOT + tune().overlayClass);
    return Boolean(card) && (overCard || Boolean(overHandles));
}

function onWheel(event)
{
    const card = currentTarget();
    if (!enabled || !isOverTarget(event, card))
    {
        return;
    }
    event.preventDefault();
    const direction = event.deltaY < NONE
        ? NEUTRAL
        : LAST;
    setScale(card, scaleOf(card) + direction * tune().wheelStep);
}

function makeHandle(className, spec)
{
    const handle = document.createElement(OVERLAY_TAG);
    handle.className = className;
    Object.assign(handle.style, tune().handleStyle, spec.style, { cursor: spec.cursor });
    handle.addEventListener(POINTER_DOWN, (event) => startDrag(event, className));
    return handle;
}

function buildOverlay()
{
    const box = document.createElement(OVERLAY_TAG);
    box.className = tune().overlayClass;
    Object.assign(box.style, tune().overlayStyle);
    box.append(
        makeHandle(tune().liftClass, tune().liftHandle),
        makeHandle(tune().scaleClass, tune().scaleHandle),
    );
    document.documentElement.append(box);
    return box;
}

function place()
{
    target = currentTarget();
    if (!target)
    {
        overlay.style.display = tune().hidden;
        return;
    }
    const rect = target.getBoundingClientRect();
    Object.assign(overlay.style, {
        display: tune().shown,
        left: rect.left + PIXELS,
        top: rect.top + PIXELS,
        width: rect.width + PIXELS,
        height: rect.height + PIXELS,
    });
    overlay.querySelector(CLASS_DOT + tune().liftClass).style.display = isSelected(target)
        ? tune().shown
        : tune().hidden;
}

function loop()
{
    if (!enabled)
    {
        return;
    }
    place();
    frameId = globalThis.requestAnimationFrame(loop);
}

function release()
{
    drag = null;
}

function start()
{
    overlay = overlay ?? buildOverlay();
    globalThis.addEventListener(POINTER_MOVE, onMove);
    globalThis.addEventListener(POINTER_UP, release);
    globalThis.addEventListener(WHEEL, onWheel, { passive: false });
    loop();
}

function stop()
{
    globalThis.removeEventListener(POINTER_MOVE, onMove);
    globalThis.removeEventListener(POINTER_UP, release);
    globalThis.removeEventListener(WHEEL, onWheel);
    globalThis.cancelAnimationFrame(frameId);
    overlay?.remove();
    overlay = null;
    drag = null;
}

/** Studio's Tune in place toggle; `sender` takes the edit { key, path, value } for Studio. */
export function SetHandTune(on, sender = send)
{
    send = sender;
    if (on === enabled)
    {
        return;
    }
    enabled = on;
    if (on)
    {
        start();
        return;
    }
    stop();
}
