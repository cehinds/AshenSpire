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

function createTab(view, pane, activeId)
{
    const tab = CreateElement(TAGS.button, CLASSES.tab);
    tab.setAttribute(ATTRIBUTES.pane, pane.Id);
    tab.textContent = pane.Title;
    tab.classList.toggle(CLASSES.active, pane.Id === activeId);
    tab.addEventListener(EVENTS.click, () => view.handlers.onActivatePane?.(pane.Id));
    return tab;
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
    record.strip.replaceChildren(...panes.map((pane) => createTab(view, pane, group.active)));
    ReconcileChildren(record.body, panes.map((pane) => pane.Element));
    for (const pane of panes)
    {
        placed.add(pane.Id);
        pane.SetShown(true);
        pane.SetActive(pane.Id === group.active);
    }
    return record.element;
}
