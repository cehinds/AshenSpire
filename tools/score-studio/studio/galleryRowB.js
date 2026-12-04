// Row B (the mockup's area B). With the dock on, the quickbar's buttons and the front gallery's
// toolbar share one full-width row under the topbar.
// The dock off puts everything back where it was.
import rowConfig from './galleryRowB.json' with { type: 'json' };
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { GalleryToolbarRows } from './galleryToolbar.js';
import { ChooseFrontGallery } from './galleryRowFront.js';
import {
    IsDockOn,
    OnDockModeChange,
    OnDockPanesChanged,
} from './dock/dockWorkspace.js';

const {
    classes,
    dom,
    quick,
} = rowConfig;
const { rowOrder } = toolbarConfig;

const moved = {
    host: null,
    quickGroup: null,
    quickButtons: [],
    rows: [],
    observer: null,
    frontKey: null,
    lastFocusedKey: null,
    pending: false,
};

function classList(names)
{
    return names.split(dom.classSeparator);
}

function orderOf(partId)
{
    return rowOrder.indexOf(partId) * rowConfig.orderStep;
}

function buildHost()
{
    const host = document.createElement(dom.div);
    host.id = rowConfig.hostId;
    host.classList.add(...classList(rowConfig.hostClass));
    document.querySelector(rowConfig.insertAfterSelector).after(host);
    return host;
}

function showAsIcon(button, spec)
{
    if (!spec.textKey)
    {
        return;
    }
    button.dataset[dom.textAttribute] = spec.textKey;
    button.textContent = StudioText(spec.textKey);
    button.setAttribute(dom.ariaLabel, button.title);
}

function restoreText(button, textKey)
{
    if (!textKey)
    {
        return;
    }
    button.dataset[dom.textAttribute] = textKey;
    button.textContent = StudioText(textKey);
    button.removeAttribute(dom.ariaLabel);
}

function moveQuickbar(host)
{
    const group = document.createElement(dom.span);
    group.classList.add(...classList(quick.groupClass));
    group.style.order = orderOf(quick.after) + rowConfig.orderStep / 2;
    for (const spec of quick.buttons)
    {
        const button = document.getElementById(spec.id);
        if (!button)
        {
            continue;
        }
        moved.quickButtons.push({
            button,
            className: button.className,
            textKey: button.dataset[dom.textAttribute],
        });
        button.className = spec.className;
        showAsIcon(button, spec);
        group.append(button);
    }
    host.append(group);
    moved.quickGroup = group;
}

function moveRow(host, spec)
{
    const placeholder = document.createComment(spec.galleryKey);
    spec.row.before(placeholder);
    host.append(spec.row);
    spec.row.classList.add(classes.row);
    for (const part of spec.row.children)
    {
        const partId = part.dataset[dom.partAttribute];
        if (partId)
        {
            part.style.order = orderOf(partId);
        }
    }
    moved.rows.push({
        ...spec,
        placeholder,
    });
}

function isShown(element)
{
    return Boolean(element) && element.getClientRects().length > 0;
}

function galleryKeys()
{
    return Object.keys(rowConfig.frontPanels);
}

function activeTabKey()
{
    const tab = document.querySelector(rowConfig.activeTabSelector);
    return tab?.dataset[rowConfig.tabDatasetName] ?? null;
}

function frontGallery()
{
    const shownKeys = galleryKeys().filter(key =>
        isShown(document.querySelector(rowConfig.frontPanels[key]))
    );
    return ChooseFrontGallery({
        keys: galleryKeys(),
        shownKeys,
        activeTabKey: activeTabKey(),
        lastFocusedKey: moved.lastFocusedKey,
    });
}

function rememberFocus(event)
{
    const key = galleryKeys().find(candidate =>
        event.target.closest?.(rowConfig.frontPanels[candidate])
    );
    if (key && key !== moved.lastFocusedKey)
    {
        moved.lastFocusedKey = key;
        scheduleSync();
    }
}

function syncFront()
{
    moved.pending = false;
    if (!moved.host)
    {
        return;
    }
    const front = frontGallery();
    moved.frontKey = front ?? moved.frontKey ?? moved.rows[0]?.galleryKey;
    for (const spec of moved.rows)
    {
        spec.row.classList.toggle(classes.rowInactive, spec.galleryKey !== moved.frontKey);
    }
    moved.host.classList.toggle(classes.idle, front === null);
    moved.host.classList.toggle(
        classes.idleHide,
        front === null && rowConfig.idleMode === rowConfig.hideMode,
    );
}

function scheduleSync()
{
    if (moved.pending)
    {
        return;
    }
    moved.pending = true;
    requestAnimationFrame(syncFront);
}

function attach()
{
    if (moved.host)
    {
        return;
    }
    moved.host = buildHost();
    moveQuickbar(moved.host);
    GalleryToolbarRows().forEach(spec => moveRow(moved.host, spec));
    document.body.classList.add(rowConfig.bodyClass);
    rowConfig.focusEvents.forEach(name => document.addEventListener(name, rememberFocus, true));
    moved.observer = new MutationObserver(scheduleSync);
    moved.observer.observe(
        document.querySelector(rowConfig.mainSelector),
        {
            subtree: true,
            attributes: true,
            attributeFilter: rowConfig.observe.attributes,
        },
    );
    syncFront();
}

function detach()
{
    if (!moved.host)
    {
        return;
    }
    moved.observer.disconnect();
    rowConfig.focusEvents.forEach(name => document.removeEventListener(name, rememberFocus, true));
    const quickbar = document.getElementById(rowConfig.quickbarId);
    for (const { button, className, textKey } of moved.quickButtons)
    {
        button.className = className;
        restoreText(button, textKey);
        quickbar.append(button);
    }
    for (const spec of moved.rows)
    {
        spec.row.classList.remove(classes.row, classes.rowInactive);
        spec.row.querySelectorAll(`[data-${dom.partAttribute}]`).forEach((part) =>
        {
            part.style.order = '';
        });
        spec.placeholder.replaceWith(spec.row);
    }
    moved.host.remove();
    document.body.classList.remove(rowConfig.bodyClass);
    Object.assign(
        moved,
        {
            host: null,
            quickGroup: null,
            quickButtons: [],
            rows: [],
            observer: null,
        },
    );
}

/** Follows the dock: row B exists while it is on. */
export function Wire()
{
    const follow = isOn => (isOn
        ? attach()
        : detach());
    OnDockModeChange(follow);
    OnDockPanesChanged(scheduleSync);
    if (IsDockOn())
    {
        attach();
    }
}
