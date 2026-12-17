// Inspect, wired to the game window: while the game is paused, Studio's Inspect is on or Alt is
// held, it reports the object under the pointer to Studio, which draws the outline and the tip.
// A right-click on an object asks Studio for its menu instead of the game's own.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import { studioDebugTargets as config } from '../content/generated/studioDebugTargets.js';
import { DescribeTarget, FindTarget } from './studioDebugInspect.js';

const { toGame, toStudio } = protocol.inspectMessages;
const actKinds = new Set(protocol.act.rightClickKinds);
const POINTER_MOVE = 'pointermove';
const POINTER_OUT = 'pointerout';
const CONTEXT_MENU = 'contextmenu';
const SECONDARY_PRESSES = ['pointerdown', 'pointerup', 'mousedown', 'mouseup'];
const SECONDARY_BUTTON = 2;
const KEY_DOWN = 'keydown';
const KEY_UP = 'keyup';
const BLUR = 'blur';
const CAPTURE = true;
const NO_FRAME = 0;
const NUMBER_TYPE = 'number';

function viewportOf(win)
{
    return {
        width: win.innerWidth,
        height: win.innerHeight,
    };
}

function rectOf(element)
{
    const { left, top, width, height } = element.getBoundingClientRect();
    return {
        left,
        top,
        width,
        height,
    };
}

/** Sets inspect up on `win`. `combat()` is the fight now, `paused()` the debugger's pause. */
export function CreateInspector({
    win,
    post,
    combat,
    paused,
})
{
    const state = {
        on: false,
        altHeld: false,
        point: null,
        sent: null,
        frame: NO_FRAME,
    };
    const active = () => state.on || state.altHeld || paused();
    // An object Studio can act on opens its menu on a right-click even while the game plays.
    const actsOn = (element) => actKinds.has(FindTarget(element)?.kind);

    function describe(element)
    {
        const target = FindTarget(element);
        return target
            ? {
                ...DescribeTarget(combat(), target),
                element: target.element,
            }
            : null;
    }

    function clear()
    {
        if (state.sent === null)
        {
            return;
        }
        state.sent = null;
        post(toStudio.hover, { hit: null });
    }

    function report()
    {
        state.frame = NO_FRAME;
        const point = state.point;
        const element = point && active()
            ? win.document.elementFromPoint(point.x, point.y)
            : null;
        const found = element && describe(element);
        if (!found)
        {
            clear();
            return;
        }
        const message = {
            hit: found.hit,
            rows: found.rows,
            rect: rectOf(found.element),
            point,
            viewport: viewportOf(win),
        };
        const key = JSON.stringify(message);
        if (key !== state.sent)
        {
            state.sent = key;
            post(toStudio.hover, message);
        }
    }

    function schedule()
    {
        if (state.point && state.frame === NO_FRAME)
        {
            state.frame = win.requestAnimationFrame(report);
        }
    }

    function holdKeyChanged(event, held)
    {
        if (event.key === config.holdKey.name)
        {
            state.altHeld = held;
            schedule();
        }
    }

    win.addEventListener(POINTER_MOVE, (event) =>
    {
        if (typeof event.clientX !== NUMBER_TYPE)
        {
            return;
        }
        state.altHeld = event.altKey;
        state.point = {
            x: event.clientX,
            y: event.clientY,
        };
        schedule();
    }, CAPTURE);
    win.addEventListener(POINTER_OUT, (event) =>
    {
        if (!event.relatedTarget)
        {
            state.point = null;
            clear();
        }
    }, CAPTURE);
    win.addEventListener(KEY_DOWN, (event) => holdKeyChanged(event, true), CAPTURE);
    win.addEventListener(KEY_UP, (event) => holdKeyChanged(event, false), CAPTURE);
    win.addEventListener(BLUR, () =>
    {
        state.altHeld = false;
        clear();
    });
    // A right press while inspecting belongs to the menu, never to the game's own gestures.
    SECONDARY_PRESSES.forEach((name) => win.addEventListener(name, (event) =>
    {
        const wanted = state.on || event.altKey || paused() || actsOn(event.target);
        if (event.button === SECONDARY_BUTTON && wanted)
        {
            event.stopPropagation();
        }
    }, CAPTURE));
    win.addEventListener(CONTEXT_MENU, (event) =>
    {
        const found = (active() || actsOn(event.target)) && describe(event.target);
        if (!found)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        post(toStudio.menu, {
            hit: found.hit,
            rows: found.rows,
            point: {
                x: event.clientX,
                y: event.clientY,
            },
            viewport: viewportOf(win),
        });
    }, CAPTURE);

    return {
        handlers: {
            [toGame.inspect]: (payload) =>
            {
                state.on = Boolean(payload?.on);
                schedule();
            },
        },
        // The fight changed under a pointer that has not moved: read the object again.
        Refresh: schedule,
    };
}
