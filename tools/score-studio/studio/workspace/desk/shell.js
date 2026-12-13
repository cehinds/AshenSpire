// Contextual shortcuts use the same live commands as the workspace finder.
// At narrow widths excess commands move into the menu instead of clipping labels.
import config from './desk.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../kit/dom.js';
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
    BindMenu(layouts, LayoutRows);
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

function fit(links, items)
{
    if (!links.clientWidth)
    {
        return;
    }
    let available = links.clientWidth;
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
 * @param {boolean} hidden Whether shortcuts are folded.
 * @param {object} host Owns resize callbacks until the next redraw.
 * @returns {HTMLButtonElement} Overflow menu.
 */
export function ShortcutMenu(
    links,
    hidden,
    host,
)
{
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
        return commands.map(shortcutEntry);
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
        more.hidden = !menu().length;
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
