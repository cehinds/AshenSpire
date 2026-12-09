// The floating popup Peek and Find references draw in the workspace frame: a title, a close
// button, a body and a foot. One at a time; Escape or the close button closes it.
import nav from '../config/nav.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { IsModalOpen } from '../kit/modal.js';
import { KitFrame, KitZoom } from '../kit/kitHost.js';
import { MenuPosition } from '../kit/menuPlace.js';

const { popup } = nav;
const { classes } = popup;
const TEXT_ROOT = `${nav.textRoot}.peek`;
const state = {
    node: null,
    onClose: null,
};

function closeWords()
{
    return StudioText(`${TEXT_ROOT}.close`);
}

/** True while a popup is open. */
export function IsNavPopupOpen()
{
    return state.node !== null;
}

/** Closes the open popup (the one that asked for it hears of it); safe when none is open. */
export function CloseNavPopup()
{
    const { node, onClose } = state;
    if (!node)
    {
        return;
    }
    state.node = null;
    state.onClose = null;
    document.removeEventListener(DomEvent.KeyDown, onKeyDown, true);
    node.remove();
    onClose?.();
}

/** True when a key press should close the popup: Escape, with no dialog above it open. */
export function ClosesPopup(event, popupOpen, modalOpen)
{
    return event.key === KeyName.Escape && popupOpen && !modalOpen;
}

function onKeyDown(event)
{
    if (!ClosesPopup(event, state.node !== null, IsModalOpen()))
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    CloseNavPopup();
}

function buildHead(title)
{
    const head = El(DomTag.Div, classes.head);
    const close = El(DomTag.Button, classes.close, popup.closeGlyph);
    close.type = DomTag.Button;
    close.title = closeWords();
    close.setAttribute(kit.menu.ariaLabelAttribute, closeWords());
    close.addEventListener(DomEvent.Click, CloseNavPopup);
    head.append(El(DomTag.Span, classes.title, title), close);
    return head;
}

function place(node, anchor)
{
    const frame = KitFrame();
    frame.append(node);
    const hostBox = frame.getBoundingClientRect();
    const position = MenuPosition({
        anchorBox: anchor.getBoundingClientRect(),
        hostBox,
        zoom: KitZoom(),
        menuSize: {
            width: node.offsetWidth,
            height: node.offsetHeight,
        },
    });
    node.style.top = Pixels(position.top);
    node.style.left = Pixels(position.left);
    node.style.maxHeight = Pixels(position.maxHeight);
}

/**
 * Opens a popup under the anchor. body and foot are nodes; a foot (or null) becomes the popup's.
 * onClose runs once when the popup closes. Any popup already open closes first.
 */
export function OpenNavPopup({
    title,
    anchor,
    body,
    foot,
    onClose,
})
{
    CloseNavPopup();
    const node = El(DomTag.Div, classes.popup);
    node.id = popup.id;
    node.setAttribute(kit.menu.roleAttribute, popup.role);
    node.setAttribute(kit.menu.ariaLabelAttribute, title);
    node.style.width = Pixels(popup.widthPx);
    const bodyBox = El(DomTag.Div, classes.body);
    bodyBox.append(body);
    node.append(buildHead(title), bodyBox);
    if (foot)
    {
        foot.classList.add(classes.foot);
        node.append(foot);
    }
    state.node = node;
    state.onClose = onClose ?? null;
    place(node, anchor);
    document.addEventListener(DomEvent.KeyDown, onKeyDown, true);
    return node;
}
