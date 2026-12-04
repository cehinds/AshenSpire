// A control with no Studio behaviour yet is never a silent dead button: it stays focusable with
// aria-disabled, looks disabled, keeps its tip and a click says in a toast that it is not there.
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { KitFrame } from './kitHost.js';
import { WorkspaceToast } from './toast.js';

const { notWired, menu, textKeys } = kit;
const FIRST_PART = 0;
const ELEMENT_NODE = 1;
const ATTRIBUTES_RECORD = 'attributes';

function nameOf(node)
{
    const label = node.getAttribute(notWired.ariaLabelAttribute);
    if (label)
    {
        return label;
    }
    const tip = node.title.split(notWired.titleSeparator)[FIRST_PART];
    const isOnlyTheNotice = tip.includes(StudioText(textKeys.notWired));
    return isOnlyTheNotice
        ? node.textContent.trim()
        : tip;
}

// A control that carries its own reason says that; the others say they are not there yet.
function toastWords(node, name)
{
    const reason = node.dataset[notWired.reasonDataKey];
    return reason
        ? StudioText(textKeys.notWiredReasonToast, { name, reason })
        : StudioText(textKeys.notWiredToast, { name });
}

/** Makes the control look disabled yet stay clickable; the click shows the not-available toast. */
export function MarkNotWired(node)
{
    if (node.dataset[notWired.flag])
    {
        return;
    }
    const name = nameOf(node);
    node.dataset[notWired.flag] = menu.disabledValue;
    node.disabled = false;
    node.setAttribute(menu.disabledAttribute, menu.disabledValue);
    node.classList.add(notWired.class);
    Object.assign(node.style, menu.disabledStyle);
    node.addEventListener(DomEvent.Click, (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
        WorkspaceToast(toastWords(node, name), null);
    });
}

function isNotWired(node)
{
    return node.title.includes(StudioText(textKeys.notWired));
}

/** Converts every disabled button under the root whose tip says it is not wired. */
export function ConvertNotWired(root)
{
    const candidates = root.matches?.(notWired.selector)
        ? [root]
        : [];
    candidates.push(...root.querySelectorAll(notWired.selector));
    candidates.filter(isNotWired).forEach(MarkNotWired);
}

function nodesOfRecord(record)
{
    if (record.type === ATTRIBUTES_RECORD)
    {
        return [record.target];
    }
    return [...record.addedNodes].filter((node) => node.nodeType === ELEMENT_NODE);
}

/** Converts the buttons now and every one the workspace draws later. */
export function InstallNotWiredFeedback()
{
    const frame = KitFrame();
    if (!frame)
    {
        return;
    }
    ConvertNotWired(frame);
    const observer = new MutationObserver((records) =>
    {
        records.flatMap(nodesOfRecord).forEach(ConvertNotWired);
    });
    observer.observe(frame, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: notWired.observed,
    });
}
