// Contextual shortcuts use the same live commands as the workspace finder.
// At narrow widths excess commands move into the menu instead of clipping labels.
import config from './desk.json' with { type: 'json' };
import { ToolbarSettingsRow } from '../toolbars/toolbarsMenu.js';
import {
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { LayoutRows } from '../menus/windowLayouts.js';
import { RevealPane } from '../hosted/revealPane.js';
import { GalleryGroupId } from '../panels/panelsModelWell.js';
import { GetPanels } from '../panels/panelsStore.js';
import { SelectWellTab } from '../panels/panelsWellActions.js';

const { shell, attrs } = config;
const {
    classes,
    words,
    selectors,
} = shell;
const { phone } = shell;

function button(
    name,
    style,
    click,
)
{
    const node = El(
        DomTag.Button,
        style,
        name,
    );
    node.onclick = click;
    return node;
}

function navigateTabs(event)
{
    const tabs = [...event.currentTarget.children];
    const at = tabs.indexOf(event.target);
    if (at < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    {
        return;
    }
    const target = {
        [KeyName.ArrowLeft]: tabs.at(at - 1),
        [KeyName.ArrowRight]: tabs[at + 1] ?? tabs[0],
        [KeyName.Home]: tabs[0],
        [KeyName.End]: tabs.at(-1),
    }[event.key];
    if (target)
    {
        event.preventDefault();
        event.stopPropagation();
        target.click();
    }
}

/**
 * One-click workspaces share the compact workspace selector's persisted mode.
 * @param {HTMLSelectElement} mode The narrow-screen mode selector.
 * @param {object[]} sets Available modes, including pinned shortcuts.
 * @returns {HTMLElement} Workspace buttons.
 */
export function WorkspaceTabs(mode, sets)
{
    const tabs = El(DomTag.Div, classes.tabs);
    tabs.setAttribute(shell.role, words.role);
    tabs.addEventListener(DomEvent.KeyDown, navigateTabs);
    tabs.setAttribute(attrs.label, words.tabGroup);
    for (const set of sets)
    {
        const tab = button(
            set.label,
            classes.tab,
            () =>
            {
                mode.value = set.id;
                mode.onchange();
            },
        );
        tab.title = [set.label, words.tabTip].join(config.join);
        tab.tabIndex = set.id === mode.value ? 0 : -1;
        tab.setAttribute(attrs.pressed, String(set.id === mode.value));
        tabs.append(tab);
    }
    return tabs;
}

/**
 * Opens the normal layout library including personal layouts, save and reset.
 * @returns {HTMLButtonElement} Layout menu trigger.
 */
export function LayoutMenu()
{
    const layouts = El(
        DomTag.Button,
        classes.layouts,
        words.layouts,
    );
    layouts.title = words.layoutTip;
    BindMenu(layouts, () => [ToolbarSettingsRow(), ...LayoutRows()]);
    return layouts;
}

function shortcutEntry(item)
{
    return {
        label: item.textContent,
        tip: item.title,
        run: () => item.click(),
    };
}

function shortcutGroup(item, mode)
{
    const id = item.dataset.tool;
    if (!id)
    {
        return words.layoutGroup;
    }
    if (mode === config.pinned)
    {
        return config.words.pins;
    }
    const section = shell.groups.find(group => group.keys.some(prefix => id.startsWith(prefix)));
    return section?.label ?? config.words.tools;
}

function groupedCommands(commands, mode)
{
    const groups = new Map();
    for (const item of commands)
    {
        const label = shortcutGroup(item, mode);
        if (!groups.has(label))
        {
            groups.set(label, []);
        }
        groups.get(label).push(shortcutEntry(item));
    }
    return [...groups].flatMap(([head, rows]) => [{ head }, ...rows]);
}

function fit(links, items)
{
    let available = links.clientWidth;
    if (!available)
    {
        items.forEach(item =>
        {
            item.hidden = true;
        });
        return;
    }
    for (const item of items)
    {
        item.hidden = false;
    }
    const widths = items.map(item => item.offsetWidth);
    items.forEach((item, index) =>
    {
        available -= widths[index];
        item.hidden = available < 0;
        available -= shell.gap;
    });
}

/**
 * Keep every tool reachable even when the available space changes.
 * @param {HTMLElement} links Shortcut strip.
 * @param {object} value Task workspace and shortcut visibility.
 * @param {object} host Owns resize callbacks until the next redraw.
 * @returns {HTMLButtonElement} Overflow menu.
 */
export function ShortcutMenu(
    links,
    value,
    host,
)
{
    const { mode, hidden } = value;
    host.resize?.disconnect();
    const more = El(
        DomTag.Button,
        classes.menu,
        words.more,
    );
    more.title = words.moreTip;
    const items = [...links.children];
    const menu = () =>
    {
        const phoneWidth = matchMedia(phone).matches;
        const commands = items.filter(item => phoneWidth || item.hidden);
        const rows = groupedCommands(commands, mode);
        if (phoneWidth)
        {
            rows.unshift(ToolbarSettingsRow());
            const browse = host.bar.querySelector(selectors.browse);
            if (browse && !browse.offsetWidth)
            {
                rows.unshift(shortcutEntry(browse));
            }
        }
        return rows;
    };
    BindMenu(more, menu);
    const resize = () =>
    {
        if (hidden || !links.isConnected)
        {
            return;
        }
        more.hidden = false;
        fit(links, items);
        more.hidden = !matchMedia(phone).matches && !items.some(item => item.hidden);
    };
    host.resize = new ResizeObserver(resize);
    host.resize.observe(host.bar);
    host.resize.observe(host.navigation);
    more.hidden = hidden;
    requestAnimationFrame(resize);
    return more;
}

function focusArea(selector)
{
    requestAnimationFrame(() =>
    {
        const area = document.querySelector(selector);
        if (area)
        {
            area.tabIndex = -1;
            area.focus({ preventScroll: true });
            area.scrollIntoView(config.phoneScroll);
        }
    });
}

function gallery()
{
    SelectWellTab(GalleryGroupId(GetPanels()), shell.gallery);
    focusArea(selectors.gallery);
}

function inspector()
{
    RevealPane(shell.inspector);
    focusArea(
        document.querySelector(selectors.parent)?.contains(
                document.querySelector(selectors.inspector),
            )
            ? selectors.parent
            : selectors.inspector,
    );
}

function toggleToolbar(frame)
{
    const tools = frame.querySelector(selectors.toolbar);
    const toggle = button(
        words.expand,
        classes.button,
        () =>
        {
            const active = tools.classList.toggle(classes.toolbar);
            toggle.setAttribute(shell.expanded, String(active));
            toggle.textContent = active
                ? words.collapse
                : words.expand;
            tools.scrollIntoView(config.phoneScroll);
        },
    );
    toggle.setAttribute(shell.expanded, String(tools.classList.contains(classes.toolbar)));
    return toggle;
}

function showIssues(event)
{
    if (matchMedia(phone).matches && event.target.closest?.(selectors.issues))
    {
        focusArea(selectors.terminal);
    }
}

/**
 * Jump between mounted panes on phones, preserving drafts and the current selection.
 * @param {HTMLElement} frame Current workspace frame.
 * @param {Function} run Dispatch a live workspace action.
 * @returns {Function} Release jumps and navigation on workspace teardown.
 */
export function PhoneNavigation(frame, run)
{
    const nav = El(DomTag.Div, classes.phone);
    nav.setAttribute(shell.role, words.role);
    nav.setAttribute(attrs.label, words.phoneLabel);
    nav.append(
        button(
            words.gallery,
            classes.button,
            gallery,
        ),
        button(
            words.inspector,
            classes.button,
            inspector,
        ),
        button(
            words.newItem,
            classes.button,
            () => run(shell.create),
        ),
        button(
            words.phoneTools,
            classes.button,
            () => run(config.healthKey),
        ),
        toggleToolbar(frame),
    );
    frame.append(nav);
    frame.addEventListener(DomEvent.Click, showIssues);
    return () =>
    {
        frame.removeEventListener(DomEvent.Click, showIssues);
        nav.remove();
    };
}
