// Tabs: one builder for every tab kind (label, pin, close, color, right-click menu, middle-click
// close) and the tab bar of a tab group. Drags and double-clicks are added by the drag hooks.
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { MakeComponent, ResolveComponent } from '../kit/components.js';
import { El } from '../kit/el.js';
import { IsClickSuppressed } from '../kit/kitHost.js';
import { ShowMenu } from '../kit/menu.js';
import { ClosePane } from './panelsActions.js';
import { ActiveTabOf, IsNeverRendered, TitleOf } from './panelsContext.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';
import { PanelTabMenu } from './panelsTabMenus.js';
import { TabColorOf } from './panelsTabState.js';
import { SelectGroupTab, ToggleGroupPin } from './panelsWellActions.js';
import { GetGroupPinned, GetPanels } from './panelsStore.js';
import { MembersOf } from './panelsQueries.js';

const TIP_PREFIX = 'workspacePanels.tips.';
const {
    classes,
    components,
    attributes,
    dataKeys,
    events } = render;

function tip(key, params)
{
    return StudioText(`${TIP_PREFIX}${key}`, params);
}

function paintColor(tab, key)
{
    const color = TabColorOf(key);
    tab.classList.toggle(classes.colored, Boolean(color));
    if (color)
    {
        tab.style.setProperty(render.cssVars.tabColor, color.hex);
    }
}

function tabClasses(flags, spec)
{
    return [
        ...flags.classes,
        spec.active
            ? classes.active
            : '',
        spec.pinned
            ? classes.pinned
            : '',
    ].filter(Boolean).join(' ');
}

function appendPin(tab, spec)
{
    const pin = MakeComponent(components.pin, spec.pinned);
    pin.title = spec.pinned
        ? tip('unpinTab')
        : tip('pinTab');
    pin.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        spec.onPin();
    });
    tab.append(pin);
}

function appendClose(tab, spec)
{
    const close = El(DomTag.Button, classes.tabClose, render.glyphs.close);
    close.title = tip('closeTab');
    close.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        spec.onClose();
    });
    tab.append(close);
}

function bindTabEvents(tab, spec)
{
    tab.addEventListener(DomEvent.Click, () =>
    {
        if (IsClickSuppressed() || !spec.onSelect)
        {
            return;
        }
        spec.onSelect();
    });
    tab.addEventListener(events.auxClick, (event) =>
    {
        if (event.button !== render.mouseMiddle || !spec.onClose)
        {
            return;
        }
        event.preventDefault();
        spec.onClose();
    });
    tab.addEventListener(DomEvent.ContextMenu, (event) =>
    {
        if (!spec.menu)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        ShowMenu(tab, spec.menu(), false);
    });
}

/**
 * A tab of a kit component (tab.well, tab.group, tab.edge). The spec gives label, title, active,
 * pinned, data, colorKey and the actions onSelect, onPin, onClose, menu and extra.
 */
export function MakeTab(name, spec)
{
    const flags = ResolveComponent(name).html;
    const tab = El(flags.tag || DomTag.Div, tabClasses(flags, spec));
    tab.setAttribute(DomAttr.role, attributes.tabRole);
    Object.entries(spec.data || {}).forEach(([key, value]) =>
    {
        tab.dataset[key] = value;
    });
    tab.title = spec.title || spec.label;
    tab.append(El(DomTag.Span, classes.tabLabel, spec.label));
    if (flags.pin && spec.onPin)
    {
        appendPin(tab, spec);
    }
    if (flags.close && spec.onClose)
    {
        appendClose(tab, spec);
    }
    if (spec.colorKey)
    {
        paintColor(tab, spec.colorKey);
    }
    bindTabEvents(tab, spec);
    spec.extra?.(tab);
    return tab;
}

function pinnedFirst(members, pinned)
{
    const rank = (id) => Number(pinned.includes(id));
    return [...members].sort((first, second) => rank(second) - rank(first));
}

function groupTabSpec(group, id, pinned)
{
    const panels = GetPanels();
    const title = TitleOf(panels, id);
    return {
        label: title,
        title: tip('groupTab', { title }),
        active: id === ActiveTabOf(panels, group),
        pinned,
        data: { [dataKeys.tab]: id },
        colorKey: `${render.tabColorKeys.panel}${id}`,
        onSelect: () =>
        {
            if (id !== ActiveTabOf(GetPanels(), group))
            {
                SelectGroupTab(group, id);
            }
        },
        onPin: () => ToggleGroupPin(id),
        onClose: () => ClosePane(id),
        menu: () => PanelTabMenu(id, {
            pin: () => ToggleGroupPin(id),
            pinned,
        }),
    };
}

/** The tab bar of a tab group: one tab per member, pinned ones first. */
export function DocTabs(group)
{
    const bar = El(DomTag.Div, classes.docTabs);
    const pinned = GetGroupPinned();
    const members = pinnedFirst(MembersOf(GetPanels(), group), pinned)
        .filter((id) => !IsNeverRendered(id));
    members.forEach((id) =>
    {
        const tab = MakeTab(components.groupTab, groupTabSpec(group, id, pinned.includes(id)));
        RunPanelsHook(PanelsHooks.tabDrawn, tab, id, group);
        bar.append(tab);
    });
    return bar;
}
