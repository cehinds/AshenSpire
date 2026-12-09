// What a toolbar drag shows: a ghost with the toolbar's name that follows the pointer, and the
// one drop mark. Only DOM here; the mark's box comes from the pure ToolbarDropMark.
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowBConfig.js';
import { El, Pixels } from '../kit/el.js';
import { DomTag } from '../../kit/dom.js';

const { drag } = rowB.toolbars;
const { classes, markKinds } = drag;
const MARK_CLASS = {
    [markKinds.insert]: classes.markInsert,
    [markKinds.line]: classes.markLine,
    [markKinds.pane]: classes.markPane,
    [markKinds.float]: classes.markFloat,
};

/** Adds the ghost and the mark to the page; returns them for the drag to move. */
export function ShowDragView(name)
{
    const ghost = El(DomTag.Div, classes.ghost, name);
    const mark = El(DomTag.Div, classes.mark);
    mark.hidden = true;
    document.body.append(ghost, mark);
    document.body.classList.add(classes.active);
    return { ghost, mark };
}

/** Moves the ghost beside the pointer. */
export function PlaceGhost(view, event)
{
    view.ghost.style.left = Pixels(event.clientX + drag.ghostOffsetPx);
    view.ghost.style.top = Pixels(event.clientY + drag.ghostOffsetPx);
}

/** Puts the mark at a box from ToolbarDropMark. */
export function PlaceMark(view, box)
{
    view.mark.hidden = false;
    view.mark.className = `${classes.mark} ${MARK_CLASS[box.kind]}`;
    view.mark.style.left = Pixels(box.left);
    view.mark.style.top = Pixels(box.top);
    view.mark.style.width = Pixels(box.width);
    view.mark.style.height = Pixels(box.height);
}

/** Takes the ghost and the mark off the page. */
export function HideDragView(view)
{
    view.ghost.remove();
    view.mark.remove();
    document.body.classList.remove(classes.active);
}
