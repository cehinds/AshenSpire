// Draws one tab group of a dock layout: its tab strip and the active pane's body. A strip shows
// when the group has several panes or a pane with no title bar of its own (a document).
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    CreateElement,
    ReconcileChildren,
} from './dockDom.js';

const DOM = workspace.dom;
const { classes: CLASSES, attributes: ATTRIBUTES, tags: TAGS, events: EVENTS } = DOM;
const STRIP_FROM_PANES = 1;

function buildGroup(id)
{
    const element = CreateElement(TAGS.block, CLASSES.group);
    element.setAttribute(ATTRIBUTES.node, id);
    const strip = CreateElement(TAGS.block, CLASSES.strip);
    const body = CreateElement(TAGS.block, CLASSES.groupBody);
    element.append(strip, body);
    return {
        element,
        strip,
        body,
    };
}

// A closable pane's tab shows a close mark on hover.
function createCloseMark(view, pane)
{
    const mark = CreateElement(TAGS.block, CLASSES.tabClose);
    mark.textContent = view.text(DOM.tabCloseText.glyph);
    mark.title = view.text(DOM.tabCloseText.tip);
    mark.addEventListener(EVENTS.click, (event) =>
    {
        event.stopPropagation();
        view.handlers.onClosePane?.(pane.Id);
    });
    return mark;
}

function createTab(view, pane, activeId)
{
    const tab = CreateElement(TAGS.button, CLASSES.tab);
    tab.setAttribute(ATTRIBUTES.pane, pane.Id);
    const label = CreateElement(TAGS.block, CLASSES.tabLabel);
    label.textContent = pane.Title;
    tab.append(label);
    if (pane.entry.closable)
    {
        tab.append(createCloseMark(view, pane));
    }
    tab.classList.toggle(CLASSES.active, pane.Id === activeId);
    tab.addEventListener(EVENTS.click, () => view.handlers.onActivatePane?.(pane.Id));
    return tab;
}

// The strip holds the tabs, plus the active pane's buttons when it has no title bar of its own.
function stripParts(view, panes, activeId)
{
    const tabs = panes.map((pane) => createTab(view, pane, activeId));
    const active = panes.find((pane) => pane.Id === activeId);
    return active?.entry.ownHeader
        ? [...tabs, active.Buttons]
        : tabs;
}

/** Draws the group `id` and returns its element; `placed` collects the pane ids it shows. */
export function RenderGroup(view, id, placed)
{
    const group = view.layout.nodes[id];
    const record = view.Record(id, () => buildGroup(id));
    const panes = group.children.map((paneId) => view.panes.get(paneId)).filter(Boolean);
    const hasStrip = panes.length > STRIP_FROM_PANES || panes.some((pane) => !pane.HasTitleBar);
    record.element.classList.toggle(CLASSES.groupWithStrip, hasStrip);
    record.strip.classList.toggle(CLASSES.hidden, !hasStrip);
    record.strip.replaceChildren(...stripParts(view, panes, group.active));
    const isPinned = !view.layout.autoHide[view.layout.ZoneOf(id)];
    ReconcileChildren(record.body, panes.map((pane) => pane.Element));
    for (const pane of panes)
    {
        placed.add(pane.Id);
        pane.SetShown(true);
        pane.SetActive(pane.Id === group.active);
        pane.SetPinned(isPinned);
    }
    return record.element;
}
