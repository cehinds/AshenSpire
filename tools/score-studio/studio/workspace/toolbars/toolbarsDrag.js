// Dragging a toolbar by its grip (or a float's title strip): a ghost follows the pointer, one
// drop mark shows where it would land, Escape cancels and releasing moves it through the panels
// store. Off on a phone, where every toolbar stays in the top tray.
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { DomEvent, KeyName } from '../../kit/dom.js';
import { DragStartPx } from '../kit/components.js';
import { ReleaseClickGuard, SuppressNextClick } from '../kit/kitHost.js';
import { MutatePanels } from '../panels/panelsStore.js';
import { PhoneMediaQuery } from '../responsive/phoneLayout.js';
import { ToolbarDropMark } from './toolbarsDropMark.js';
import { ResolveToolbarDrop } from './toolbarsDropTarget.js';
import { HideDragView, PlaceGhost, PlaceMark, ShowDragView } from './toolbarsDragView.js';
import { MeasureGeometry, RectOf } from './toolbarsMeasure.js';
import { MoveToolbar, TopEndTarget } from './toolbarsModel.js';

const { toolbars } = rowB;
const { drag, attributes } = toolbars;
const { events } = kit;
let session = null;

function isPhone()
{
    return window.matchMedia(PhoneMediaQuery()).matches;
}

function subjectOf(handle)
{
    const floatWindow = handle.closest(drag.floatSelector);
    const bar = floatWindow
        ? floatWindow.querySelector(drag.barSelector)
        : handle.closest(drag.barSelector);
    return bar && {
        id: bar.getAttribute(attributes.toolbar),
        name: bar.getAttribute(attributes.label),
        box: RectOf(floatWindow ?? bar),
    };
}

function applyDrop(id, target)
{
    MutatePanels(panels =>
    {
        panels.toolbars = MoveToolbar(panels.toolbars, id, target);
    });
}

const CANCEL_EVENTS = [
    drag.events.pointerCancel,
    drag.events.lostCapture,
];

// Ends the session whichever way it ended, so a new drag can start.
function stop()
{
    session.handle.releasePointerCapture?.(session.pointerId);
    document.removeEventListener(events.pointerMove, onMove);
    document.removeEventListener(events.pointerUp, onUp);
    document.removeEventListener(DomEvent.KeyDown, onKey);
    CANCEL_EVENTS.forEach(name => document.removeEventListener(name, cancel, true));
    window.removeEventListener(drag.events.scroll, measure, true);
    window.removeEventListener(drag.events.resize, measure);
    if (session.view)
    {
        HideDragView(session.view);
    }
    session = null;
}

function measure()
{
    if (session?.view)
    {
        session.geometry = MeasureGeometry(session.grab, session.size);
    }
}

function begin(event)
{
    session.view = ShowDragView(session.name);
    measure();
    window.addEventListener(drag.events.scroll, measure, true);
    window.addEventListener(drag.events.resize, measure);
    onMove(event);
}

function onMove(event)
{
    const travelled = Math.hypot(event.clientX - session.startX, event.clientY - session.startY);
    if (!session.view && travelled < DragStartPx())
    {
        return;
    }
    if (!session.view)
    {
        begin(event);
        return;
    }
    const point = {
        x: event.clientX,
        y: event.clientY,
    };
    session.target = ResolveToolbarDrop(point, session.geometry);
    PlaceGhost(session.view, event);
    PlaceMark(session.view, ToolbarDropMark(session.target, session.geometry));
}

function onUp()
{
    const { view, target, id } = session;
    stop();
    if (!view)
    {
        return;
    }
    SuppressNextClick();
    setTimeout(ReleaseClickGuard, 0);
    if (target)
    {
        applyDrop(id, target);
    }
}

function cancel()
{
    if (session)
    {
        stop();
    }
}

function onKey(event)
{
    if (event.key === KeyName.Escape)
    {
        cancel();
    }
}

function onPointerDown(event)
{
    const handle = event.target.closest?.(drag.handleSelector);
    const wanted = handle && event.button === kit.reorder.primaryButton && !session;
    if (!wanted || isPhone())
    {
        return;
    }
    const subject = subjectOf(handle);
    if (!subject)
    {
        return;
    }
    session = {
        ...subject,
        handle,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        grab: {
            x: event.clientX - subject.box.left,
            y: event.clientY - subject.box.top,
        },
        size: {
            width: subject.box.right - subject.box.left,
            height: subject.box.bottom - subject.box.top,
        },
    };
    handle.setPointerCapture?.(event.pointerId);
    document.addEventListener(events.pointerMove, onMove);
    document.addEventListener(events.pointerUp, onUp);
    document.addEventListener(DomEvent.KeyDown, onKey);
    CANCEL_EVENTS.forEach(name => document.addEventListener(name, cancel, true));
}

function onDoubleClick(event)
{
    const title = event.target.closest?.(drag.floatTitleSelector);
    const bar = title?.parentElement.querySelector(drag.barSelector);
    if (!bar)
    {
        return;
    }
    const id = bar.getAttribute(attributes.toolbar);
    MutatePanels(panels =>
    {
        panels.toolbars = MoveToolbar(panels.toolbars, id, TopEndTarget(panels.toolbars));
    });
}

/** Lets toolbars be dragged by their grips and float titles. */
export function InstallToolbarDrag()
{
    document.addEventListener(events.pointerDown, onPointerDown);
    document.addEventListener(DomEvent.DoubleClick, onDoubleClick);
}
