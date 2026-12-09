// CAU, Causes: why one event happened, as a tree from the command that started it down through
// its actions, events and trigger firings. It draws what playDebugCauses holds and sends the
// presses back; the game is asked for children only as a node is opened.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { InspectEntries } from '../../playDebug/playDebugInspectMenu.js';
import { ShowMenuAt } from '../../playDebug/playDebugPointMenu.js';
import {
    CausesModel,
    HitOfNode,
    OpenCauseRecord,
    SelectCauseNode,
    ShowMoreCauses,
    StudioRecordOfNode,
    SubscribeCauses,
    ToggleCauseNode,
} from '../../playDebug/playDebugCauses.js';
import { CauseRows, Phase } from '../../playDebug/playDebugCausesModel.js';
import { El, Pixels } from '../kit/el.js';

const { causes } = hosted;
const { classes, attributes, roles, glyphs } = causes;
const TEXT_ROOT = 'workspaceHosted.causes';
const FIRST = 0;
const NEXT = 1;
const LEVEL_OFFSET = 1;
const FOCUSABLE = 0;
const NOT_FOCUSABLE = -1;

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function button(className, glyph, tip, press)
{
    const node = El(DomTag.Button, className, glyph);
    node.title = tip;
    node.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        press();
    });
    return node;
}

function toggleNode(row)
{
    if (!row.expandable)
    {
        return El(DomTag.Span, classes.toggle);
    }
    const tip = row.open
        ? words('foldTip', { summary: row.node.summary })
        : words('unfoldTip', { summary: row.node.summary });
    const glyph = row.open
        ? glyphs.unfolded
        : glyphs.folded;
    return button(classes.toggle, glyph, tip, () => ToggleCauseNode(row.node.id));
}

function kindNode(node)
{
    return El(
        DomTag.Span,
        `${classes.kind} ${classes.kindPrefix}${node.kind}`,
        words(`kinds.${node.kind}`),
    );
}

function summaryNode(node)
{
    const summary = El(DomTag.Span, classes.summary, node.summary);
    summary.title = words('rowTip', { summary: node.summary });
    return summary;
}

function rowAttributes(element, row)
{
    element.setAttribute(DomAttr.role, roles.item);
    element.setAttribute(attributes.level, String(row.depth + LEVEL_OFFSET));
    element.setAttribute(attributes.selected, String(row.selected));
    if (row.expandable)
    {
        element.setAttribute(DomAttr.ariaExpanded, String(row.open));
    }
    element.tabIndex = row.selected
        ? FOCUSABLE
        : NOT_FOCUSABLE;
    element.style.paddingLeft = Pixels(row.depth * causes.indentPx);
}

function nodeRow(row)
{
    const { node } = row;
    const element = El(DomTag.Div, classes.row);
    element.dataset[causes.rowDataKey] = node.id;
    element.classList.toggle(classes.selected, row.selected);
    element.classList.toggle(classes.focus, row.focus);
    rowAttributes(element, row);
    element.append(toggleNode(row), kindNode(node), summaryNode(node));
    if (StudioRecordOfNode(node))
    {
        const tip = words('openTip', { name: node.target.name ?? node.target.id });
        element.append(button(classes.open, glyphs.open, tip, () => OpenCauseRecord(node)));
    }
    element.addEventListener(DomEvent.Click, () => SelectCauseNode(node.id));
    element.addEventListener(DomEvent.ContextMenu, (event) => openNodeMenu(event, node));
    return element;
}

function openNodeMenu(event, node)
{
    const hit = HitOfNode(node);
    if (!hit)
    {
        return;
    }
    event.preventDefault();
    ShowMenuAt(
        {
            x: event.clientX,
            y: event.clientY,
        },
        InspectEntries(hit),
    );
}

function moreRow(row)
{
    const element = El(DomTag.Div, classes.row);
    element.style.paddingLeft = Pixels(row.depth * causes.indentPx);
    const more = button(
        classes.more,
        words('more', { count: row.more.remaining }),
        words('moreTip'),
        () => ShowMoreCauses(row.more.parentId),
    );
    element.append(more);
    return element;
}

function noteNode(key)
{
    return El(DomTag.Div, classes.empty, words(key));
}

function phaseNote(model)
{
    const notes = {
        [Phase.idle]: 'empty',
        [Phase.loading]: 'loading',
        [Phase.empty]: 'none',
    };
    return notes[model.phase];
}

function paint(tree, head)
{
    const model = CausesModel();
    const note = phaseNote(model);
    const focused = tree.querySelector(`${causes.rowSelector}:focus`)?.dataset[causes.rowDataKey];
    if (note)
    {
        head.textContent = '';
        tree.replaceChildren(noteNode(note));
        return;
    }
    const focus = model.nodes.get(model.focusId);
    head.textContent = words('head', { summary: focus?.summary ?? '' });
    const rows = CauseRows(model).map((row) => row.more
        ? moreRow(row)
        : nodeRow(row));
    if (model.truncated)
    {
        rows.unshift(noteNode('truncated'));
    }
    tree.replaceChildren(...rows);
    if (focused)
    {
        tree.querySelector(`[${causes.rowAttribute}="${focused}"]`)?.focus();
    }
}

function moveFocus(tree, from, step)
{
    const rows = [...tree.querySelectorAll(causes.rowSelector)];
    const next = rows[rows.indexOf(from) + step];
    next?.focus();
}

function onKey(event, tree)
{
    const row = event.target.closest?.(causes.rowSelector);
    const id = Number(row?.dataset[causes.rowDataKey]);
    if (!row || Number.isNaN(id))
    {
        return;
    }
    const keys = {
        [KeyName.ArrowDown]: () => moveFocus(tree, row, NEXT),
        [KeyName.ArrowUp]: () => moveFocus(tree, row, -NEXT),
        [KeyName.ArrowRight]: () => row.getAttribute(DomAttr.ariaExpanded) === String(false)
            && ToggleCauseNode(id),
        [KeyName.ArrowLeft]: () => row.getAttribute(DomAttr.ariaExpanded) === String(true)
            && ToggleCauseNode(id),
        [KeyName.Enter]: () => SelectCauseNode(id),
        [KeyName.Space]: () => SelectCauseNode(id),
    };
    if (keys[event.key])
    {
        event.preventDefault();
        keys[event.key]();
    }
}

/** Fills CAU's body with the cause tree, kept up to date as the game's replies come in. */
export function DrawCausesBody(body)
{
    const root = El(DomTag.Div, classes.root);
    const head = El(DomTag.Div, classes.head);
    const tree = El(DomTag.Div, classes.tree);
    tree.setAttribute(DomAttr.role, roles.tree);
    tree.addEventListener(DomEvent.KeyDown, (event) => onKey(event, tree));
    root.append(head, tree);
    body.replaceChildren(root);
    const stop = SubscribeCauses(() =>
    {
        if (!root.isConnected)
        {
            stop();
            return;
        }
        paint(tree, head);
    });
    paint(tree, head);
}
