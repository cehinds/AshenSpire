// Moves a parked Studio element into a pane body and gives it back when the pane closes. One host
// per element: a second pane asking for the same element takes it, and the first one is told.
import hosted from '../config/hosted.json' with { type: 'json' };
import workspace from '../config/workspace.json' with { type: 'json' };
import { MoveInto } from './moveInto.js';
import { IsPersistent, SeatPersistent, UnseatPersistent } from './persistentLayer.js';
import { DomTag } from '../../kit/dom.js';

const {
    hostedStyle,
    important,
    selectors,
    parking } = hosted;
const NOTE_KEY = '$note';
const records = new Map();
let parkingElement = null;

function parkingSpot()
{
    if (!parkingElement?.isConnected)
    {
        parkingElement = document.createElement(DomTag.Div);
        parkingElement.id = parking.id;
        parkingElement.hidden = true;
        document.body.append(parkingElement);
    }
    return parkingElement;
}

function isParked(element)
{
    return Boolean(parkingElement) && element.parentNode === parkingElement;
}

function styleEntries()
{
    return Object.entries(hostedStyle)
        .filter(([property]) => property !== NOTE_KEY);
}

function styleHosted(element)
{
    styleEntries().forEach(([property, value]) =>
    {
        element.style.setProperty(property, value, important);
    });
}

function unstyleHosted(element)
{
    styleEntries().forEach(([property]) => element.style.removeProperty(property));
}

function rememberHome(element)
{
    const taken = [...records.values()].find((record) => record.element === element);
    if (taken)
    {
        return taken.home;
    }
    return {
        parent: element.parentNode,
        nextSibling: element.nextSibling,
    };
}

function putHome(element, home)
{
    const { parent, nextSibling } = home;
    if (!parent?.isConnected)
    {
        return;
    }
    const before = nextSibling?.parentNode === parent
        ? nextSibling
        : null;
    parent.insertBefore(element, before);
}

// An element a pane built itself (not a parked one) is disposed and removed, never put home.
function discardCreated(key)
{
    const record = records.get(key);
    if (!record?.created)
    {
        return;
    }
    records.delete(key);
    record.element.Dispose?.();
    record.element.remove();
}

/** The key of the pane that hosts the element now, or null when it sits at home. */
export function HostKeyOf(element)
{
    const found = [...records.entries()].find(([, record]) => record.element === element);
    return found?.[0] ?? null;
}

/**
 * The element the pane under this key hosts, or null. A full redraw clears the old body first, so
 * a query of the page misses an element still inside it; this finds it wherever it sits.
 */
export function HostedElementOf(key)
{
    return records.get(key)?.element ?? null;
}

/** True when the pane under this key hosts something now. */
export function IsHosting(key)
{
    return records.has(key);
}

/**
 * Puts the element into the body and marks it hosted. `styled` gives a tab panel the rules that
 * show it; `created` marks an element the pane built, which is disposed when the pane goes;
 * `start` runs once the pane is on the page (the dock draws its bodies before it attaches them);
 * `persistent` keeps the element in the page's one layer, placed over the body, so it is never
 * re-parented (a game frame reloads when moved); `onLost` runs when another pane takes the element
 * from this one.
 */
export function HostElement(key, element, body, options = {})
{
    const current = records.get(key);
    if (current?.created && options.created && current.element === element)
    {
        current.body = body;
        if (current.persistent)
        {
            SeatPersistent(element, body);
        }
        else
        {
            body.append(element);
        }
        return;
    }
    discardCreated(key);
    const home = rememberHome(element);
    const previous = [...records.entries()]
        .find(([otherKey, record]) => record.element === element && otherKey !== key);
    if (previous)
    {
        records.delete(previous[0]);
        previous[1].onLost?.();
    }
    const persistent = Boolean(options.persistent) || IsPersistent(element);
    const parked = isParked(element);
    records.set(key, {
        element,
        body,
        home,
        parked,
        persistent,
        styled: Boolean(options.styled),
        created: Boolean(options.created),
        start: options.start,
        onLost: options.onLost,
    });
    element.setAttribute(workspace.hostedAttribute, '');
    if (options.styled)
    {
        styleHosted(element);
    }
    if (persistent)
    {
        SeatPersistent(element, body);
        return;
    }
    if (!parked)
    {
        body.append(element);
    }
}

/**
 * Before a part of the page is drawn again, moves the elements hosted inside it to the hidden
 * parking spot without detaching them; the redraw hosts them anew and PlaceParked puts them in.
 */
export function ParkHosted(root)
{
    [...records.values()]
        .filter((record) => !record.created && !record.persistent && root.contains(record.element))
        .forEach((record) =>
        {
            MoveInto(parkingSpot(), record.element);
            record.parked = true;
        });
}

/** Puts each parked element into its pane's new body once that body is on the page. */
export function PlaceParked()
{
    [...records.values()]
        .filter((record) => record.parked && record.body.isConnected)
        .forEach((record) =>
        {
            record.parked = false;
            MoveInto(record.body, record.element);
        });
}

/** Gives the element a pane hosts back to where it lives, and unmarks it. */
export function ReleaseHosted(key)
{
    const record = records.get(key);
    if (!record)
    {
        return;
    }
    if (record.created)
    {
        discardCreated(key);
        return;
    }
    records.delete(key);
    const { element, home, styled } = record;
    element.removeAttribute(workspace.hostedAttribute);
    if (styled)
    {
        unstyleHosted(element);
    }
    if (record.persistent)
    {
        UnseatPersistent(element);
        return;
    }
    putHome(element, home);
}

/** Runs each host's start action once its body is on the page. */
export function RunPendingStarts()
{
    [...records.values()]
        .filter((record) => record.start && record.body.isConnected)
        .forEach((record) =>
        {
            const { start } = record;
            record.start = null;
            start();
        });
}

/** Releases every host whose body left the page: the pane was closed or drawn again. */
export function ReleaseDetached()
{
    [...records.entries()]
        .filter(([, record]) => !record.body.isConnected)
        .forEach(([key]) => ReleaseHosted(key));
}

/** The hidden Studio tab button of a tab, or null. */
export function StudioTabButton(tab)
{
    return document.querySelector(selectors.studioTab.replace(selectors.tabToken, tab));
}

/** Starts a Studio tab the way the old dock did: presses its hidden button. */
export function ActivateStudioTab(tab)
{
    StudioTabButton(tab)?.click();
}
