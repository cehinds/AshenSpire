// A pane's node: its head (grip, title, tools), its body, and the nodes that hold other panes:
// stacks, splits and tab groups. Draws from the panels; never changes them.
import { AttachHeaderFit, MarkPart, PaneHeaderId, TitlePart } from '../kit/headerCollapse.js';
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { ToggleNodeFold } from './panelsActions.js';
import { BindHeadFold } from './panelsHeadFold.js';
import {
    ActiveTabOf,
    IsNeverRendered,
    IsNodeFolded,
    TitleOf,
} from './panelsContext.js';
import { FillPaneBody } from './panelsContent.js';
import { OpenDockMenu } from './panelsDockMenu.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';
import { InWell } from './panelsModelWell.js';
import { PanePin } from './panelsPins.js';
import {
    AncestorsOf,
    DockZoneOf,
    FlexOf,
    GroupOf,
    HiddenEntryOf,
    IsSplit,
    IsTabGroup,
    MembersOf,
    SplitAxis,
} from './panelsQueries.js';
import { CardSections, KindOfSection, PaneConfig } from './panelsShared.js';
import { GetPanels } from './panelsStore.js';
import { DocTabs } from './panelsTabs.js';
import { ShowsPaneTitle } from './panelsTitleRule.js';

const {
    classes,
    dataKeys,
    selectors,
    ids } = render;
const FIXED_HEIGHT = new Set(PaneConfig.fixedHeight);
const SCROLL_AS_ONE = new Set(PaneConfig.scrollAsOneStacks);
const HEADLESS = new Set(render.headless);
const EMPTY_COUNT = '0';
const EMPTY_DROP_KEY = 'workspacePanels.empty.dropPanels';

function tip(key)
{
    return StudioText(`workspacePanels.tips.${key}`);
}

// Splits and tab groups draw no head of their own, so their panes keep the pin.
function holdsHead(panels, key)
{
    return !IsSplit(key) && !IsTabGroup(panels, key);
}

/**
 * True when the pane head shows the pin. Per panes.json pinShows: only undocked panes (a floating
 * window, or a pane in a flyout), a dock's outermost heads too, or every pane.
 */
export function PaneOwnsPin(panels, id, mode = PaneConfig.pinShows)
{
    const modes = PaneConfig.pinModes;
    if (mode === modes.all || HiddenEntryOf(panels, id))
    {
        return true;
    }
    if (mode === modes.undocked)
    {
        return Boolean(panels.floats[id]);
    }
    const holders = AncestorsOf(panels, id).filter((key) => holdsHead(panels, key));
    return holders.length === 0;
}

/** Pane titles of every kind get the same behaviour: a pin, and the dock menu on right-click. */
export function BindPaneTitle(title, id)
{
    const panels = GetPanels();
    const pinned = DockZoneOf(panels, id) && PaneOwnsPin(panels, id);
    if (pinned && !title.querySelector(selectors.ownPin))
    {
        title.append(PanePin(id));
    }
    title.addEventListener(DomEvent.ContextMenu, (event) =>
    {
        if (event.target.closest(selectors.editable))
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        OpenDockMenu(event, id);
    });
}

// A pane in a tab group or the document well has a tab labelled with its title.
function showsTitle(panels, id)
{
    const hasTab = GroupOf(panels, id) !== undefined || InWell(panels, id);
    return ShowsPaneTitle({
        title: TitleOf(panels, id),
        tabLabel: hasTab
            ? TitleOf(panels, id)
            : null,
    });
}

// A well pane's tab already names, drags and folds it; a head with nothing else to show hides.
function isBareHead(panels, id, custom)
{
    return InWell(panels, id)
        && !showsTitle(panels, id)
        && custom.childElementCount === 0;
}

function nodeHeadParts(panels, id)
{
    const lead = El(DomTag.Span, classes.group);
    const title = MarkPart(
        El(DomTag.Span, classes.nodeTitle, TitleOf(panels, id)),
        TitlePart,
    );
    // The whole head drags the pane, so it carries no separate grip glyph
    lead.append(title);
    if (id === render.propsId || !showsTitle(panels, id))
    {
        title.hidden = true;
    }
    const custom = El(DomTag.Div, classes.custom);
    if (KindOfSection(id))
    {
        custom.append(El(DomTag.Span, classes.countMuted, EMPTY_COUNT));
    }
    return { lead, custom };
}

function renderNodeHead(panels, id)
{
    const head = El(DomTag.Div, classes.nodeHead);
    head.title = tip('nodeHead');
    const { lead, custom } = nodeHeadParts(panels, id);
    head.append(lead, custom);
    head.classList.toggle(classes.bareHead, isBareHead(panels, id, custom));
    const headerId = PaneHeaderId(id);
    if (headerId)
    {
        AttachHeaderFit(custom, headerId);
    }
    BindHeadFold(
        head,
        selectors.headControls,
        () => ToggleNodeFold(id),
    );
    BindPaneTitle(head, id);
    return head;
}

/** Draws each child in order into the container; a pane that is never drawn leaves no gap. */
export function AppendNodes(container, childIds)
{
    childIds.forEach((childId) =>
    {
        const node = RenderNode(childId);
        if (node)
        {
            container.append(node);
        }
    });
}

function stackBody(panels, body, id)
{
    const children = panels.tree[id];
    body.classList.add(classes.stack);
    body.dataset[dataKeys.stack] = id;
    if (id === render.propsId)
    {
        body.classList.add(classes.props);
        body.id = ids.props;
    }
    if (SCROLL_AS_ONE.has(id))
    {
        body.classList.add(classes.scrollsAsOne);
        body.classList.toggle(classes.stickyHeads, PaneConfig.stickyHeads);
    }
    AppendNodes(body, children);
    if (!children.length)
    {
        body.append(El(DomTag.Div, classes.emptyDrop, StudioText(EMPTY_DROP_KEY)));
    }
}

function paneBody(panels, id, folded)
{
    const body = El(DomTag.Div, classes.nodeBody);
    body.hidden = folded;
    if (panels.tree[id])
    {
        stackBody(panels, body, id);
        return body;
    }
    FillPaneBody(panels, body, id);
    return body;
}

function flexStyle(panels, id, folded)
{
    return folded || FIXED_HEIGHT.has(id)
        ? render.flexFixed
        : `${FlexOf(panels, id)}${render.flexShareSuffix}`;
}

function renderPaneNode(panels, id)
{
    const node = El(DomTag.Section, classes.node);
    node.dataset[dataKeys.node] = id;
    const folded = IsNodeFolded(id);
    const head = HEADLESS.has(id)
        ? null
        : renderNodeHead(panels, id);
    if (head)
    {
        node.append(head);
    }
    node.append(paneBody(panels, id, folded));
    node.style.flex = flexStyle(panels, id, folded);
    RunPanelsHook(PanelsHooks.nodeDrawn, node, id, head);
    return node;
}

function renderSplit(panels, id)
{
    const axis = SplitAxis(panels, id);
    const splitClasses = [classes.node, classes.splitNode, `${classes.axisPrefix}${axis}`];
    const node = El(DomTag.Section, splitClasses.join(' '));
    node.dataset[dataKeys.node] = id;
    AppendNodes(node, MembersOf(panels, id));
    node.style.flex = `${FlexOf(panels, id)}${render.flexShareSuffix}`;
    RunPanelsHook(PanelsHooks.nodeDrawn, node, id, null);
    return node;
}

function renderTabGroup(panels, group)
{
    const node = El(DomTag.Section, `${classes.node} ${classes.tabGroupNode}`);
    node.dataset[dataKeys.node] = group;
    const inner = RenderNode(ActiveTabOf(panels, group));
    if (inner)
    {
        inner.style.flex = render.flexFill;
        node.append(inner);
    }
    node.append(DocTabs(group));
    node.style.flex = `${FlexOf(panels, group)}${render.flexShareSuffix}`;
    RunPanelsHook(PanelsHooks.nodeDrawn, node, group, null);
    return node;
}

function renderCardSection(panels, id)
{
    const node = El(DomTag.Section, `${classes.node} ${classes.eSection}`);
    node.dataset[dataKeys.node] = id;
    const rows = El(DomTag.Div, classes.sectionRows);
    const label = El(DomTag.Div, classes.sectionLabel);
    label.append(El(DomTag.Span, '', TitleOf(panels, id)));
    label.title = tip('sectionLabel');
    BindPaneTitle(label, id);
    rows.append(label);
    node.append(rows);
    RunPanelsHook(PanelsHooks.nodeDrawn, node, id, label);
    return node;
}

/** Draws the node of any id: a stack, split, tab group, card section or plain pane. */
export function RenderNode(id)
{
    const panels = GetPanels();
    if (IsNeverRendered(id))
    {
        return null;
    }
    if (IsSplit(id))
    {
        return renderSplit(panels, id);
    }
    if (IsTabGroup(panels, id))
    {
        return renderTabGroup(panels, id);
    }
    if (CardSections.includes(id))
    {
        return renderCardSection(panels, id);
    }
    return renderPaneNode(panels, id);
}
