// The elements a panel drag puts on the page: guides, the compass, the ghost that previews a drop
// and the chip that follows the pointer. They carry the mockup's classes so its CSS styles them.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { El, Pixels } from '../kit/el.js';
import { PointInBox } from './panelsDragTargets.js';
import { DomTag } from '../../kit/dom.js';

const { classes, guides } = dragConfig;

/** A guide button at its place; data becomes its data-* attributes. Not yet on the page. */
export function MakeGuide(guide)
{
    const node = El(DomTag.Div, classes.guide, guide.glyph);
    node.style.left = Pixels(guide.left);
    node.style.top = Pixels(guide.top);
    Object.assign(node.dataset, guide.data);
    return node;
}

/** Guides built and added to the page; returns their elements. */
export function AddGuides(guideList)
{
    const nodes = guideList.map(MakeGuide);
    document.body.append(...nodes);
    return nodes;
}

/** The compass over a hovered pane: a wrapper holding its guide buttons, on the page. */
export function AddCompass(guideList)
{
    const wrapper = El(DomTag.Div);
    wrapper.append(...guideList.map(MakeGuide));
    document.body.append(wrapper);
    return wrapper;
}

/** The chip that carries the dragged pane's title; the ghost that previews the drop. */
export function AddChipAndGhost(title)
{
    const chip = El(DomTag.Div, classes.chip, title);
    const ghost = El(DomTag.Div, classes.ghost);
    document.body.append(chip, ghost);
    return { chip, ghost };
}

/** Moves the chip beside the pointer. */
export function PlaceChip(chip, x, y)
{
    chip.style.left = Pixels(x + guides.chipOffsetX);
    chip.style.top = Pixels(y + guides.chipOffsetY);
}

/** Shows the ghost over a screen box, or hides it when there is none. */
export function ShowPreview(ghost, box)
{
    ghost.hidden = !box;
    if (!box)
    {
        return;
    }
    ghost.style.left = Pixels(box.left);
    ghost.style.top = Pixels(box.top);
    ghost.style.width = Pixels(box.width);
    ghost.style.height = Pixels(box.height);
}

/** True when the pointer is over the guide. */
export function PointerOver(node, x, y)
{
    return PointInBox(node.getBoundingClientRect(), x, y);
}

/** Lights the guide under the pointer and dims the rest; returns the lit one. */
export function LightGuideUnder(nodes, x, y)
{
    const lit = nodes.find((node) => PointerOver(node, x, y));
    nodes.forEach((node) => node.classList.toggle(classes.guideOn, node === lit));
    return lit;
}
