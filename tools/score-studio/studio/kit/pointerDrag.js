// One pointer drag for the dock kit's splitters and title drag: a start threshold, move, drop,
// and Escape or a cancelled pointer to put everything back. The listeners last for one drag.
import dockConfig from './dockablePane.json' with { type: 'json' };
import { On } from './dom.js';

const { events: PointerEvents, keys: Keys } = dockConfig;

function pointOf(event)
{
    return {
        x: event.clientX,
        y: event.clientY,
    };
}

function movedPast(origin, point, thresholdPx)
{
    return Math.hypot(
        point.x - origin.x,
        point.y - origin.y,
    ) >= thresholdPx;
}

/**
 * Starts tracking a drag from a pointerdown `event`. Callbacks get the pointer { x, y }:
 * onStart once the threshold is passed, onMove after it, onCommit on release, onCancel on
 * Escape or a cancelled pointer. Nothing is called for a press that never moves.
 */
export function BeginPointerDrag({
    event,
    thresholdPx = 0,
    onStart,
    onMove,
    onCommit,
    onCancel,
})
{
    const origin = pointOf(event);
    const stops = [];
    let started = false;
    const finish = callback => (ended) =>
    {
        stops.forEach(stop => stop());
        if (started)
        {
            callback(ended);
        }
    };
    const handleMove = (moved) =>
    {
        const point = pointOf(moved);
        if (!started && movedPast(origin, point, thresholdPx))
        {
            started = true;
            onStart?.(point);
        }
        if (started)
        {
            onMove(point);
        }
    };
    const handleKey = (pressed) =>
    {
        if (pressed.key === Keys.escape)
        {
            pressed.preventDefault();
            finish(onCancel)(origin);
        }
    };
    stops.push(On(window, PointerEvents.pointerMove, handleMove));
    stops.push(On(window, PointerEvents.pointerUp, ended => finish(onCommit)(pointOf(ended))));
    stops.push(On(window, PointerEvents.pointerCancel, () => finish(onCancel)(origin)));
    stops.push(On(document, PointerEvents.keyDown, handleKey));
}
