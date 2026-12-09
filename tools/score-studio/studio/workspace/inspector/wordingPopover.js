// The small popover that edits one Wording row (Short, Full, Tip) beside the card text term
// that linked to it. Each keystroke writes through the Game rules store; Escape or a click
// outside closes it and puts the focus back on the term.
import cardTextLinks from '../config/cardTextLinks.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { LinkWords } from './cardTextLinkWords.js';
import { EditWording, OpenWordingRow } from './wordingAccess.js';
import { WORDING_FORMS } from './wordingEdit.js';

const {
    classes: CLASSES,
    popover: POPOVER,
    textKeys: KEYS,
} = cardTextLinks;
let shown = null;

function rowsFor(form)
{
    return POPOVER.rowsForForm[form.column] ?? POPOVER.defaultRows;
}

function buildInput(form, text)
{
    const rows = rowsFor(form);
    const isBox = rows > POPOVER.defaultRows;
    const input = isBox
        ? El(DomTag.TextArea, CLASSES.popoverInput)
        : El(DomTag.Input, CLASSES.popoverInput);
    if (isBox)
    {
        input.rows = rows;
    }
    input.value = text;
    input.title = form.hint;
    input.setAttribute(DomAttr.ariaLabel, form.label);
    return input;
}

function buildField(form, context)
{
    const { loaded, rowId, onEdit } = context;
    const field = El(DomTag.Label, CLASSES.popoverField);
    const input = buildInput(form, loaded.table.Cell(rowId, form.column));
    input.addEventListener(DomEvent.Input, () =>
    {
        EditWording({
            id: rowId,
            form: form.column,
            text: input.value,
        });
        onEdit();
    });
    const label = El(
        DomTag.Span,
        CLASSES.popoverLabel,
        form.label,
    );
    field.append(label, input);
    return field;
}

function buildHead(rowId)
{
    return El(
        DomTag.Div,
        CLASSES.popoverHead,
        LinkWords(KEYS.popoverTitle, { id: rowId }),
    );
}

function buildFooter(rowId)
{
    const foot = El(DomTag.Div, CLASSES.popoverFoot);
    const link = El(
        DomTag.Button,
        CLASSES.footLink,
        LinkWords(KEYS.openInRules),
    );
    link.type = POPOVER.buttonType;
    link.addEventListener(DomEvent.Click, () =>
    {
        ClosePopover();
        OpenWordingRow(rowId);
    });
    foot.append(link);
    return foot;
}

function place(node, anchor)
{
    const anchorBox = anchor.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const view = document.documentElement;
    const maxLeft = view.clientWidth - box.width - POPOVER.marginPx;
    const left = Math.max(POPOVER.marginPx, Math.min(anchorBox.left, maxLeft));
    const below = anchorBox.bottom + POPOVER.gapPx;
    const fitsBelow = below + box.height <= view.clientHeight - POPOVER.marginPx;
    const above = Math.max(POPOVER.marginPx, anchorBox.top - POPOVER.gapPx - box.height);
    node.style.left = Pixels(left);
    node.style.top = Pixels(fitsBelow
        ? below
        : above);
}

function onOutsidePointer(event)
{
    const inside = shown.node.contains(event.target) || shown.anchor.contains(event.target);
    if (!inside)
    {
        ClosePopover({ restoreFocus: false });
    }
}

function onKeyDown(event)
{
    if (event.key !== KeyName.Escape)
    {
        return;
    }
    event.stopPropagation();
    ClosePopover();
}

/** Closes the open popover, and puts the focus back on its term unless asked not to. */
export function ClosePopover({ restoreFocus = true } = {})
{
    if (!shown)
    {
        return;
    }
    const { node, anchor } = shown;
    document.removeEventListener(DomEvent.PointerDown, onOutsidePointer, true);
    document.removeEventListener(DomEvent.KeyDown, onKeyDown, true);
    node.remove();
    shown = null;
    if (restoreFocus && anchor.isConnected)
    {
        anchor.focus();
    }
}

/** Opens the edit popover for a wording row beside its term; onEdit runs after each change. */
export function OpenWordingPopover(anchor, rowId, context)
{
    ClosePopover({ restoreFocus: false });
    const node = El(DomTag.Div, CLASSES.popover);
    const fieldContext = {
        ...context,
        rowId,
    };
    node.setAttribute(DomAttr.role, POPOVER.role);
    node.style.width = Pixels(POPOVER.widthPx);
    node.append(
        buildHead(rowId),
        ...WORDING_FORMS.map((form) => buildField(form, fieldContext)),
        buildFooter(rowId),
    );
    document.body.append(node);
    place(node, anchor);
    shown = {
        node,
        anchor,
    };
    document.addEventListener(DomEvent.PointerDown, onOutsidePointer, true);
    document.addEventListener(DomEvent.KeyDown, onKeyDown, true);
    node.querySelector(POPOVER.firstInputSelector)?.focus();
}
