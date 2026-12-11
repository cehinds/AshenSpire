// The image gate. A picture the server said it does not have is remembered, and the next ask for
// the same address fails at once with no request. Reloading from the Gallery forgets them all.
import gate from './imageGate.json' with { type: 'json' };

const MILLISECONDS = 1000;
const IMAGE_TAG = 'IMG';
const LAZY = 'lazy';
const IMAGE_OPEN = '<img';
const URL_OPEN = 'url(';
const STYLE_ATTRIBUTE = 'style';
const STYLED_WITH_URL = '[style*="url("]';
const STYLED_OR_IMAGE = `img[src], ${STYLED_WITH_URL}`;
const ATTRIBUTES_RECORD = 'attributes';
const LOADING_ATTRIBUTE = 'loading';
const SOURCE_ATTRIBUTE = 'src';
const ELEMENT_NODE = 1;
const OUTCOME_MISSING = 'missing';
const OUTCOME_FOUND = 'found';
const { remember } = gate;
const missing = new Map();
const inflight = new Map();
const requested = new WeakMap();
const installed = new WeakSet();
let nativeSet = null;
let nativeGet = null;

function absolute(url, base)
{
    try
    {
        return new URL(url, base).href;
    }
    catch
    {
        return null;
    }
}

function readStored(storage)
{
    try
    {
        return JSON.parse(storage.getItem(remember.storageKey) ?? '{}');
    }
    catch
    {
        return {};
    }
}

function loadStored(storage, now)
{
    const stored = readStored(storage);
    const limit = remember.keepSeconds * MILLISECONDS;
    Object.entries(stored).forEach(([url, when]) =>
    {
        if (now - when < limit)
        {
            missing.set(url, when);
        }
    });
}

function saveStored(storage)
{
    try
    {
        const entries = [...missing.entries()].slice(-remember.maxEntries);
        storage.setItem(remember.storageKey, JSON.stringify(Object.fromEntries(entries)));
    }
    catch
    {
        // Storage can be full or off; the in-memory memory still works.
    }
}

function isGated(url, page)
{
    return !gate.sameOriginOnly || new URL(url).origin === page.location.origin;
}

function remembered(url)
{
    return missing.has(url);
}

/** How many pictures are known to be missing. */
export function MissingImageCount()
{
    return missing.size;
}

/** The address to draw: the stub when the picture is known to be missing, else the address. */
export function GatedImageUrl(url)
{
    const full = absolute(url, globalThis.document?.baseURI);
    return full && remembered(full)
        ? gate.stubUrl
        : url;
}

/** Forgets one address, for when something just wrote that picture. */
export function ForgetMissingImage(url, base = globalThis.document?.baseURI)
{
    const full = absolute(url, base);
    if (full && missing.delete(full))
    {
        saveStored(globalThis.sessionStorage);
    }
}

/** Forgets every missing picture, so the next draw asks the server again. */
export function ClearMissingImages(target = globalThis)
{
    missing.clear();
    saveStored(target.sessionStorage);
    target.dispatchEvent?.(new target.CustomEvent(gate.events.cleared));
}

function release(url, outcome)
{
    const flight = inflight.get(url);
    if (!flight)
    {
        return;
    }
    clearTimeout(flight.timer);
    inflight.delete(url);
    const address = outcome === OUTCOME_MISSING
        ? gate.stubUrl
        : url;
    flight.waiters.forEach((image) => nativeSet.call(image, address));
}

function onSettled(target, outcome)
{
    return (event) =>
    {
        const image = event.target;
        if (image?.tagName !== IMAGE_TAG || nativeGet.call(image) === gate.stubUrl)
        {
            return;
        }
        const asked = requested.get(image) ?? image.currentSrc;
        if (!asked)
        {
            return;
        }
        if (outcome === OUTCOME_MISSING && !remembered(asked) && isGated(asked, target))
        {
            missing.set(asked, Date.now());
            saveStored(target.sessionStorage);
        }
        release(asked, outcome);
    };
}

function startFlight(url, leader)
{
    const timer = setTimeout(() => release(url, OUTCOME_FOUND), gate.waitSeconds * MILLISECONDS);
    inflight.set(url, {
        leader,
        waiters: [],
        timer,
    });
}

function isLazy(image)
{
    return image.getAttribute(LOADING_ATTRIBUTE) === LAZY;
}

function hold(image, flight)
{
    image.removeAttribute(SOURCE_ATTRIBUTE);
    flight.waiters.push(image);
}

function assign(image, value, target, fromMarkup = false)
{
    const full = absolute(value, target.document.baseURI);
    requested.set(image, full ?? value);
    if (!full || !isGated(full, target))
    {
        return fromMarkup || nativeSet.call(image, value);
    }
    if (remembered(full))
    {
        return nativeSet.call(image, gate.stubUrl);
    }
    const flight = inflight.get(full);
    if (flight && flight.leader !== image)
    {
        return hold(image, flight);
    }
    if (!flight)
    {
        startFlight(full, image);
    }
    return fromMarkup || nativeSet.call(image, value);
}

function adoptMarkupImage(image, target)
{
    const value = image.getAttribute(SOURCE_ATTRIBUTE);
    if (value && !requested.has(image) && isLazy(image))
    {
        assign(image, value, target, true);
    }
}

function regateStyle(element, target)
{
    const value = element.getAttribute(STYLE_ATTRIBUTE);
    if (!value)
    {
        return;
    }
    const gated = gatedStyle(value, target);
    if (gated !== value)
    {
        element.setAttribute(STYLE_ATTRIBUTE, gated);
    }
}

function regateImage(image, target)
{
    const value = image.getAttribute(SOURCE_ATTRIBUTE);
    if (value && isRememberedAddress(value, target))
    {
        image.setAttribute(SOURCE_ATTRIBUTE, gate.stubUrl);
    }
}

function regateTree(root, target)
{
    if (root.nodeType !== ELEMENT_NODE || !missing.size)
    {
        return;
    }
    const elements = [root, ...root.querySelectorAll(STYLED_OR_IMAGE)];
    elements.forEach((element) =>
    {
        if (element.tagName === IMAGE_TAG)
        {
            regateImage(element, target);
        }
        regateStyle(element, target);
    });
}

function patchClone(target)
{
    const cloneNode = target.Node.prototype.cloneNode;
    target.Node.prototype.cloneNode = function cloneGated(deep)
    {
        const copy = cloneNode.call(this, deep);
        regateTree(copy, target);
        return copy;
    };
}

function adoptAdded(node, target)
{
    if (node.nodeType !== ELEMENT_NODE)
    {
        return;
    }
    regateStyle(node, target);
    node.querySelectorAll(STYLED_WITH_URL).forEach((element) => regateStyle(element, target));
    if (node.tagName === IMAGE_TAG)
    {
        adoptMarkupImage(node, target);
        return;
    }
    node.querySelectorAll(IMAGE_TAG).forEach((image) => adoptMarkupImage(image, target));
}

function watchMarkup(target)
{
    const observer = new target.MutationObserver((records) =>
    {
        records.forEach((record) =>
        {
            if (record.type === ATTRIBUTES_RECORD)
            {
                regateStyle(record.target, target);
                return;
            }
            record.addedNodes.forEach((node) => adoptAdded(node, target));
        });
    });
    observer.observe(target.document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [STYLE_ATTRIBUTE],
    });
}

const IMAGE_MARKUP = /(<img\b[^>]*?\bsrc\s*=\s*)(["'])(.*?)\2/gi;

const STYLE_URL = /url\(\s*(&quot;|"|'|)(.*?)\1\s*\)/gi;

function isRememberedAddress(value, target)
{
    const full = absolute(value, target.document.baseURI);
    return Boolean(full) && remembered(full);
}

/** The text with every `url()` that names a remembered missing picture pointed at the stub. */
function gatedStyle(text, target)
{
    if (typeof text !== 'string' || !text.includes(URL_OPEN) || !missing.size)
    {
        return text;
    }
    return text.replace(STYLE_URL, (whole, quote, value) =>
    {
        if (!isRememberedAddress(value, target))
        {
            return whole;
        }
        return `url(${quote}${gate.stubUrl}${quote})`;
    });
}

function gatedMarkup(html, target)
{
    if (typeof html !== 'string' || !missing.size)
    {
        return html;
    }
    const withImages = !html.includes(IMAGE_OPEN)
        ? html
        : html.replace(IMAGE_MARKUP, (whole, head, quote, value) =>
        {
            if (!isRememberedAddress(value, target))
            {
                return whole;
            }
            return `${head}${quote}${gate.stubUrl}${quote}`;
        });
    return gatedStyle(withImages, target);
}

function wrapStyleCalls(target)
{
    const declaration = target.CSSStyleDeclaration.prototype;
    const setProperty = declaration.setProperty;
    declaration.setProperty = function setGated(name, value, priority)
    {
        return setProperty.call(this, name, gatedStyle(value, target), priority);
    };
    const setAttribute = target.Element.prototype.setAttribute;
    target.Element.prototype.setAttribute = function setAttributeGated(name, value)
    {
        const text = name === STYLE_ATTRIBUTE
            ? gatedStyle(value, target)
            : value;
        return setAttribute.call(this, name, text);
    };
}

function wrapSetter(prototype, name, target)
{
    const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
    if (!descriptor?.set)
    {
        return;
    }
    Object.defineProperty(prototype, name, {
        ...descriptor,
        set(html)
        {
            descriptor.set.call(this, gatedMarkup(html, target));
        },
    });
}

function wrapInsert(target)
{
    const original = target.Element.prototype.insertAdjacentHTML;
    target.Element.prototype.insertAdjacentHTML = function insertGated(position, html)
    {
        return original.call(this, position, gatedMarkup(html, target));
    };
}

function patchMarkup(target)
{
    gate.markupSetters.forEach((name) => wrapSetter(target.Element.prototype, name, target));
    wrapSetter(target.ShadowRoot.prototype, 'innerHTML', target);
    wrapInsert(target);
    wrapStyleCalls(target);
}

function patchSource(target)
{
    const prototype = target.HTMLImageElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'src');
    nativeSet = descriptor.set;
    nativeGet = descriptor.get;
    Object.defineProperty(prototype, 'src', {
        configurable: true,
        enumerable: descriptor.enumerable,
        get()
        {
            return requested.get(this) ?? nativeGet.call(this);
        },
        set(value)
        {
            assign(this, value, target);
        },
    });
}

function learnMissing(entry, target)
{
    if (entry.responseStatus !== gate.missingStatus || remembered(entry.name))
    {
        return;
    }
    if (!gate.learnFrom.includes(entry.initiatorType) || !isGated(entry.name, target))
    {
        return;
    }
    missing.set(entry.name, Date.now());
    release(entry.name, OUTCOME_MISSING);
}

function watchTimings(target)
{
    if (!target.PerformanceObserver)
    {
        return;
    }
    const observer = new target.PerformanceObserver((list) =>
    {
        list.getEntries().forEach((entry) => learnMissing(entry, target));
        saveStored(target.sessionStorage);
    });
    observer.observe({
        type: 'resource',
        buffered: true,
    });
}

/** True for a picture the gate drew from the stub because the real one is known missing. */
export function IsGateStub(image)
{
    return image?.tagName === IMAGE_TAG && nativeGet?.call(image) === gate.stubUrl;
}

/** Installs the gate on a window once. Returns false when it was already there. */
export function InstallImageGate(target = globalThis)
{
    if (!target.HTMLImageElement || installed.has(target))
    {
        return false;
    }
    installed.add(target);
    loadStored(target.sessionStorage, Date.now());
    patchSource(target);
    patchMarkup(target);
    patchClone(target);
    watchMarkup(target);
    watchTimings(target);
    target.addEventListener(gate.events.failed, onSettled(target, OUTCOME_MISSING), true);
    target.addEventListener(gate.events.loaded, onSettled(target, OUTCOME_FOUND), true);
    return true;
}
