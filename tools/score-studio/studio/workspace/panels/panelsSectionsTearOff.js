// A section or a part of a split pane tears off into a pane of its own: by the menu on its
// label, or by dragging it out of its pane. The pane that shows it is filled from an off-screen
// render of the first pane, and closing it returns the section home.
import sections from '../config/sections.json' with { type: 'json' };
import partitions from '../config/partitions.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { ShowMenu } from '../kit/menu.js';
import { GroupOfLabel, NameOf } from './panelsSectionsDom.js';
import { RenderHost, StartPaneDrag, ViewOf } from './panelsSectionsHost.js';
import {
    EnsurePartPane,
    EnsureSectionPane,
    TearOffSection,
} from './panelsSectionsModel.js';
import { PartOf, PartitionOf } from './panelsPartitionsModel.js';
import { MutatePanels, GetPanels } from './panelsStore.js';
import { PaneTitle } from './panelsTitles.js';
import { DomTag } from '../../kit/dom.js';

const { selectors, classes, tearOff, textPrefix, textKeys } = sections;
const DOM_DRAG_BUTTON = tearOff.mouseButton;
const CLASS_SEPARATOR = ' ';

function text(key, tokens)
{
    return StudioText(textPrefix + key, tokens);
}

/** The title of a pane, or the words for "this pane" when it has none. */
export function HostTitle(host)
{
    return PaneTitle(GetPanels(), host) || text(textKeys.fallbackPane);
}

/** The menu entries that tear a section (or a part) off: beside, in C, floating. */
export function TearOffItems(record)
{
    const pane = HostTitle(record.host);
    return tearOff.targets.map((target) => ({
        icon: target.icon,
        label: text(target.labelKey, { pane }),
        tip: text(target.tipKey),
        run: () => TearOffNow(record, target.id),
    }));
}

/** Gives the section or part a pane of its own, placed where the choice says. */
export function TearOffNow(record, choice)
{
    const view = ViewOf(record.host);
    return MutatePanels((panels) => TearOffSection(panels, record, choice, view));
}

/** Opens the tear-off menu on a label, headed by the section's name. */
export function ShowTearOffMenu(anchor, record, name)
{
    ShowMenu(anchor, [{ head: name }, ...TearOffItems(record)]);
}

function dragStartEvent(target, startX, startY)
{
    return {
        target,
        button: DOM_DRAG_BUTTON,
        clientX: startX,
        clientY: startY,
        currentTarget: target,
    };
}

/** Turns a drag that left its pane into a drag of the section's own pane. */
export function StartTearOffDrag(handle, record, startX, startY)
{
    const view = ViewOf(record.host);
    const id = MutatePanels((panels) => record.part
        ? EnsurePartPane(panels, record.host, record.part, view)
        : EnsureSectionPane(panels, record.host, record.name, view));
    StartPaneDrag(id, dragStartEvent(handle, startX, startY), handle);
}

function emptyNote(body, record, label)
{
    const message = text(
        textKeys.notShowing,
        {
            name: label,
            pane: HostTitle(record.host),
        },
    );
    body.append(El(DomTag.Div, classes.empty, message));
}

function fillPart(body, record, hostNode)
{
    const part = PartOf(record.host, record.part);
    const partBody = hostNode.querySelector(PartitionOf(record.host).body);
    const node = partBody && partBody.querySelector(part.selector);
    if (!node)
    {
        emptyNote(body, record, record.name);
        return;
    }
    body.classList.add(...partitions.classes.paneBody);
    body.append(node);
}

function fillSection(body, record, hostNode)
{
    const labels = [...hostNode.querySelectorAll(selectors.label)];
    const label = labels.find((item) => NameOf(item) === record.name);
    if (!label)
    {
        emptyNote(body, record, record.name);
        return;
    }
    const group = GroupOfLabel(label);
    const hostBody = hostNode.querySelector(selectors.bodyChild) || hostNode;
    hostBody.className.split(CLASS_SEPARATOR)
        .filter((name) => name && name !== classes.nodeBody)
        .forEach((name) => body.classList.add(name));
    body.classList.add(classes.paneBody);
    const wrap = El(DomTag.Div, label.parentElement.className);
    wrap.append(label, ...(group ? group.items : []));
    body.append(wrap);
}

/** Fills a torn-off pane's body from the first pane's off-screen render. */
export function FillSectionPane(body, paneId)
{
    const record = GetPanels().sectionPanes[paneId];
    if (!record)
    {
        return;
    }
    const hostNode = RenderHost(record.host, record.view || {});
    if (!hostNode)
    {
        emptyNote(body, record, record.name);
        return;
    }
    if (record.part)
    {
        fillPart(body, record, hostNode);
        return;
    }
    fillSection(body, record, hostNode);
}
