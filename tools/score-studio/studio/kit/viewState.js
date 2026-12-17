// Keeps what the owner sees steady across a redraw of part of a page: the scroll position of the
// host and of every scrolled box inside it, which <details> are open, and the focused field with
// its selection. A redraw runs inside PreserveViewState(host, update); nothing else is needed.
import config from './viewState.json' with { type: 'json' };

const ESCAPE_PATTERN = new RegExp(config.escapes.pattern, config.escapes.flags);

function escapeValue(value)
{
    return value.replace(ESCAPE_PATTERN, config.escapes.replacement);
}

function dataSegment(element)
{
    const pairs = element.getAttributeNames()
        .filter(name => name.startsWith(config.dataPrefix))
        .map(name => config.attrOpen + name + config.attrMid
            + escapeValue(element.getAttribute(name)) + config.attrClose);
    return pairs.length
        ? element.localName + pairs.join('')
        : null;
}

function positionSegment(element)
{
    const index = [...element.parentElement.children].indexOf(element) + 1;
    return element.localName + config.positionOpen + index + config.positionClose;
}

function segmentOf(element)
{
    if (element.id)
    {
        return config.idPrefix + CSS.escape(element.id);
    }
    return dataSegment(element);
}

/** A selector that finds this element again under host: its marked ancestors, then itself. */
function KeyOf(element, host)
{
    const segments = [];
    for (let node = element.parentElement; node && node !== host; node = node.parentElement)
    {
        const segment = segmentOf(node);
        if (segment)
        {
            segments.unshift(segment);
        }
    }
    segments.push(segmentOf(element) ?? positionSegment(element));
    return segments.join(config.segmentJoin);
}

function scrolledBoxes(host)
{
    return [host, ...host.querySelectorAll(config.allSelector)]
        .filter(element => element.scrollTop > 0 || element.scrollLeft > 0);
}

function captureScrolls(host)
{
    return scrolledBoxes(host).map(element => (
        {
            key: element === host
                ? null
                : KeyOf(element, host),
            top: element.scrollTop,
            left: element.scrollLeft,
        }
    ));
}

function captureDetails(host)
{
    return [...host.querySelectorAll(config.detailsSelector)].map(element => (
        {
            key: KeyOf(element, host),
            open: element.open,
        }
    ));
}

function captureFocus(host)
{
    const active = host.ownerDocument.activeElement;
    if (!active || active === host || !host.contains(active))
    {
        return null;
    }
    return {
        key: KeyOf(active, host),
        start: active.selectionStart ?? null,
        end: active.selectionEnd ?? null,
    };
}

function restoreScrolls(host, scrolls)
{
    scrolls.forEach((entry) =>
    {
        const element = entry.key === null
            ? host
            : host.querySelector(entry.key);
        if (element)
        {
            element.scrollTop = entry.top;
            element.scrollLeft = entry.left;
        }
    });
}

function restoreDetails(host, details)
{
    details.forEach((entry) =>
    {
        const element = host.querySelector(entry.key);
        if (element)
        {
            element.open = entry.open;
        }
    });
}

function restoreFocus(host, focus)
{
    const element = focus && host.querySelector(focus.key);
    if (!element)
    {
        return;
    }
    element.focus(config.focusOptions);
    const canSelect = typeof element[config.selectionMethod] === config.functionType
        && focus.start !== null;
    if (canSelect)
    {
        element[config.selectionMethod](focus.start, focus.end);
    }
}

/** Runs update(), which redraws inside host, and puts scroll, open details and focus back. */
export function PreserveViewState(host, update)
{
    const scrolls = captureScrolls(host);
    const details = captureDetails(host);
    const focus = captureFocus(host);
    const result = update();
    restoreDetails(host, details);
    restoreFocus(host, focus);
    restoreScrolls(host, scrolls);
    return result;
}
