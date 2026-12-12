// The Order list of the Flow group: the text lines of the rules text box in flow order. SortableJS
// does the dragging; its end event writes the new slot as one labelled undo step.
import config from './flowOrderList.json' with { type: 'json' };
import { FlowOrdered, RulesInForce } from '../engineAdapter.js';
import { FlowReorder } from './partFrameApi.js';
import { BeginContentGesture, EndContentGesture } from './contentUndo.js';

const { words, tokens, classes, attributes, sortable, tags, place } = config;

function element(tag, className, text)
{
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text ?? config.blank;

    return node;
}

function flowLines()
{
    const rules = RulesInForce();
    const lines = rules.sections.filter((section) => section[config.scalesSizeKey]);
    const order = rules[config.flowKey]?.[config.orderKey] ?? [];

    return FlowOrdered(lines.map((line) => line.id), order)
        .map((id) => lines.find((line) => line.id === id));
}

function rowNode(line)
{
    const row = element(tags.div, classes.row);
    row.setAttribute(attributes.part, line.id);
    row.append(element(tags.span, classes.name, line.label));

    return row;
}

async function writeOrder(line, index, onDone)
{
    BeginContentGesture(words.undo.replace(tokens.line, line.label));
    try
    {
        await FlowReorder(line.id, index);
    }
    finally
    {
        EndContentGesture();
    }
    onDone();
}

function bindDrag(list, lines, onDone)
{
    const Sortable = globalThis[sortable.global];
    if (!Sortable)
    {
        return;
    }
    Sortable.create(list, {
        animation: sortable.animationMs,
        draggable: sortable.draggable,
        ghostClass: classes.dragging,
        onEnd: (event) =>
        {
            const partId = event.item.getAttribute(attributes.part);
            const line = lines.find((entry) => entry.id === partId);
            if (line && event.newIndex !== event.oldIndex)
            {
                writeOrder(line, event.newIndex, onDone);
            }
        },
    });
}

/**
 * The Order block: a title, a hint and the draggable list of text lines.
 * @param {() => void} onDone Called after an order is written, to redraw the panel.
 * @returns {HTMLElement} The block.
 */
export function FlowOrderBlock(onDone)
{
    const lines = flowLines();
    const block = element(tags.div, classes.block);
    const list = element(tags.div, classes.list);
    list.append(...lines.map(rowNode));
    block.append(
        element(tags.div, classes.title, words.title),
        element(tags.div, classes.hint, words.hint),
        list,
    );
    bindDrag(list, lines, onDone);

    return block;
}

/**
 * Puts the Order block after the last Flow field in the form body, replacing an earlier one.
 * @param {HTMLElement} body The form body of the text box section.
 * @param {() => void} onDone Called after an order is written, to redraw the panel.
 */
export function PlaceFlowOrder(body, onDone)
{
    body.querySelector(place.blockSelector)?.remove();
    const anchor = body.querySelector(place.anchorSelector);
    anchor?.after(FlowOrderBlock(onDone));
}
