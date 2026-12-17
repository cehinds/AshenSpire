// Select-to-edit for the card faces Studio draws (the gallery and the inspector preview).
// Hover outlines a part and names it; click selects it (Shift adds); Esc clears. Which parts
// can be selected is the parts list in faceSelection.json. Other modules (the mark handles,
// the text components) listen for changes and edit what is selected; this module only selects.
import { SelectionAfter } from './selectionModes.js';
import {
    NodePool,
    OnLayoutChange,
    SetNodeRect,
    SetNodeStyle,
    WatchElements,
} from './overlayNodes.js';
import config from './faceSelection.json' with { type: 'json' };

const selectableParts = config.parts.slice();
const listeners = new Set();
let selection = [];
let hovered = null;
let openSection = null;
let overlay = null;
let boxes = null;
let hoverSuspended = false;
const selectionOwner = Symbol(config.dom.hoverKey);
let requestPaint = () => {};
let frameResolver = (entry, element) => element;
let isLocked = () => false;

function fill(template, value)
{
    return template.replace(config.dom.valueToken, value);
}

function allParts()
{
    return selectableParts;
}

/** Sets the test for a locked part: a locked part cannot be hovered, picked or selected. */
export function SetFacePartLockCheck(check)
{
    isLocked = check;
}

/** Every selectable part definition, in the order they were listed. */
export function AllFaceParts()
{
    return allParts().slice();
}

/** The single-card views where faces are edited, as one selector. */
export const EDIT_HOSTS = config.editHosts.join(config.selectorJoin);

/** A face is edited only where one card is in view (an edit host) and while it is shown. */
function isEditable(face)
{
    return Boolean(face?.closest(EDIT_HOSTS)) && face.checkVisibility();
}

/** The card faces a click, hover or handle may act on now. */
export function EditableFaces()
{
    return [...document.querySelectorAll(config.faceSelector)].filter(isEditable);
}

function cardFaceOf(element)
{
    return element?.closest?.(config.faceSelector) ?? null;
}

function faceOf(element)
{
    const face = cardFaceOf(element);
    return isEditable(face)
        ? face
        : null;
}

function faceKeyOf(face)
{
    for (const host of config.faceKeyHosts)
    {
        const found = face.closest(host.selector)?.dataset?.[host.attribute];
        if (found)
        {
            return found;
        }
    }
    return config.faceKeyFallback;
}

function markIdOf(part, element)
{
    if (!part.markIdAttribute)
    {
        return config.blank;
    }
    const holder = part.markIdSelector
        ? element.querySelector(part.markIdSelector)
        : element;
    return holder?.getAttribute(part.markIdAttribute) ?? config.blank;
}

function entryFor(part, element)
{
    const face = cardFaceOf(element);
    return {
        partId: part.id,
        markId: markIdOf(part, element),
        faceKey: faceKeyOf(face),
        element,
    };
}

/** The selection entry for a part's element on a face. */
export function FaceEntryOf(part, element)
{
    return entryFor(part, element);
}

function sameEntry(left, right)
{
    return left.partId === right.partId
        && left.markId === right.markId
        && left.faceKey === right.faceKey;
}

/** The selectable part under an element, with its element and mark id; null when none. */
export function PartOfElement(element)
{
    const face = faceOf(element);
    if (!face)
    {
        return null;
    }
    const matches = allParts()
        .map((part) => ({
            part,
            hit: element.closest(part.selector),
        }))
        .filter((match) => match.hit && face.contains(match.hit));
    const best = matches.at(-1);
    return best
        ? entryFor(best.part, best.hit)
        : null;
}

function rectHolds(element, x, y)
{
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0
        && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

function areaOf(element)
{
    const rect = element.getBoundingClientRect();
    return rect.width * rect.height;
}

/**
 * The selectable part at a screen point, by the parts' own boxes: faces can sit under a stage that
 * takes the pointer, so the element under the pointer is not the part. A later part in the list
 * wins; within one part, the smallest box.
 */
export function PartAtPoint(x, y)
{
    const faces = EditableFaces()
        .filter((face) => rectHolds(face, x, y));
    const found = [];
    for (const face of faces)
    {
        allParts().forEach((part, order) =>
        {
            face.querySelectorAll(part.selector).forEach((element) =>
            {
                if (rectHolds(element, x, y) && !isLocked(element))
                {
                    found.push({ part, order, element });
                }
            });
        });
    }
    found.sort((left, right) => right.order - left.order || areaOf(left.element) - areaOf(right.element));
    return found.length
        ? entryFor(found[0].part, found[0].element)
        : null;
}

/** Every selectable part on a face as { entry, element, depth }, in document order. */
export function PartsOnFace(face)
{
    const found = [];
    allParts().forEach((part) =>
    {
        face.querySelectorAll(part.selector).forEach((element) =>
        {
            found.push({
                entry: entryFor(part, element),
                element,
            });
        });
    });
    found.sort((left, right) => left.element.compareDocumentPosition(right.element)
        & Node.DOCUMENT_POSITION_FOLLOWING
        ? config.before
        : config.after);
    return found.map((item) => ({
        ...item,
        depth: found.filter((other) => other !== item && other.element.contains(item.element))
            .length,
    }));
}

/** Every selectable part whose box holds the point, the innermost (smallest) first. */
export function PartsAtPoint(x, y)
{
    return EditableFaces()
        .filter((face) => rectHolds(face, x, y))
        .flatMap((face) => PartsOnFace(face))
        .filter((item) => rectHolds(item.element, x, y) && !isLocked(item.element))
        .sort((left, right) => areaOf(left.element) - areaOf(right.element));
}

/** The entry that contains this one on its face (the closest enclosing part), or null. */
export function ParentPartOf(entry)
{
    const face = cardFaceOf(entry.element);
    if (!face)
    {
        return null;
    }
    const items = PartsOnFace(face);
    const own = items.find((item) => item.element === entry.element);
    if (!own)
    {
        return null;
    }
    const parents = items.filter((item) => item !== own && item.element.contains(own.element));
    return parents.sort((left, right) => areaOf(left.element) - areaOf(right.element))[0]
        ?.entry ?? null;
}

/** The part definition a selected entry names. */
export function FacePartById(partId)
{
    return allParts().find((part) => part.id === partId) ?? null;
}

/** Adds selectable parts (from another module's config); a part id already listed is kept. */
export function RegisterFaceParts(parts)
{
    for (const part of parts)
    {
        if (!FacePartById(part.id))
        {
            selectableParts.push(part);
        }
    }
}

/** The selected entries: { partId, markId, faceKey, element } each. */
export function SelectedFaceParts()
{
    return selection.map((entry) => ({ ...entry }));
}

/** Calls the handler with the selected entries on every change; returns a function that stops it. */
export function OnFaceSelectionChange(handler)
{
    listeners.add(handler);
    return () => listeners.delete(handler);
}

// What a listener in another panel needs to know of a selected part, without the element.
function describe(entry)
{
    const part = FacePartById(entry.partId);
    return {
        partId: entry.partId,
        markId: entry.markId,
        faceKey: entry.faceKey,
        label: part?.label ?? config.blank,
        kind: part?.kind ?? config.blank,
        section: part?.section ?? config.blank,
    };
}

function announce()
{
    const entries = SelectedFaceParts();
    listeners.forEach((handler) => handler(entries));
    window.dispatchEvent(new CustomEvent(
        config.events.changed,
        { detail: { entries, parts: entries.map(describe), count: entries.length } },
    ));
    schedulePaint();
}

/** Replaces the selection with these entries. */
export function SetFaceSelection(entries)
{
    selection = entries.filter((entry) => !isLocked(entry.element));
    announce();
}

/** Clears the selection. */
export function ClearFaceSelection()
{
    if (!selection.length)
    {
        return;
    }
    SetFaceSelection([]);
}

/** True when two entries name the same part on the same face. */
export function SameFaceEntry(left, right)
{
    return sameEntry(left, right);
}

export function FaceElementOf(entry)
{
    const part = FacePartById(entry.partId);
    const faces = EditableFaces()
        .filter((face) => faceKeyOf(face) === entry.faceKey);
    for (const face of faces)
    {
        const found = [...face.querySelectorAll(part.selector)]
            .find((candidate) => markIdOf(part, candidate) === entry.markId);
        if (found)
        {
            return found;
        }
    }
    return null;
}

function select(entry, add)
{
    const kept = add
        ? selection.filter((existing) => !sameEntry(existing, entry))
        : [];
    const already = add && selection.some((existing) => sameEntry(existing, entry));
    SetFaceSelection(already ? kept : [...kept, entry]);
    const part = FacePartById(entry.partId);
    if (part?.section && openSection)
    {
        openSection(part.section);
    }
}

/**
 * Changes the selection by a set of entries: replace it, add them, or remove them. The Game rules
 * section of a lone resulting part opens, as a click does.
 */
export function ApplyFaceSelection(entries, mode)
{
    const next = SelectionAfter(selection, entries, mode, sameEntry);
    SetFaceSelection(next);
    const only = next.length === config.single
        ? FacePartById(next[0].partId)
        : null;
    if (only?.section && openSection)
    {
        openSection(only.section);
    }
}

function drillsDown(event)
{
    return event.detail >= config.drill.doubleClickCount
        || config.drill.keys.some((key) => event[key]);
}

// A line of a text box selects the box first; a double-click or Ctrl+click goes down to the line.
function entryToSelect(entry, event)
{
    const alreadyHeld = selection.some((existing) => sameEntry(existing, entry));
    if (!config.drill.outerFirst.includes(entry.partId) || alreadyHeld || drillsDown(event))
    {
        return entry;
    }
    return ParentPartOf(entry) ?? entry;
}

/**
 * Selects the part under a pointer event's point, as a click does: the innermost part, except a
 * text line, which selects its box first. Moveable's area swallows the click on a held part, so
 * its handles call this on a release without a drag.
 */
export function SelectPartAtPointer(event)
{
    const entry = PartAtPoint(event.clientX, event.clientY);
    if (!entry)
    {
        return;
    }
    select(entryToSelect(entry, event), event[config.keys.addModifier]);
}

function onClick(event)
{
    if (event.target.closest?.(config.ignoreSelector))
    {
        return;
    }
    SelectPartAtPointer(event);
}

function onMove(event)
{
    if (hoverSuspended)
    {
        return;
    }
    const entry = PartAtPoint(event.clientX, event.clientY);
    const changed = (entry?.element ?? null) !== (hovered?.element ?? null);
    hovered = entry;
    if (changed)
    {
        schedulePaint();
    }
}

function onKey(event)
{
    if (event.key !== config.keys.clear)
    {
        return;
    }
    const [only] = selection;
    const parent = selection.length === config.single && config.drill.outerFirst.includes(only.partId)
        ? ParentPartOf(only)
        : null;
    if (parent)
    {
        select(parent, false);
        return;
    }
    ClearFaceSelection();
}

function ensureOverlay()
{
    if (overlay)
    {
        return overlay;
    }
    overlay = document.createElement(config.dom.overlayTag);
    overlay.className = config.classes.overlay;
    overlay.style.setProperty(
        config.dom.accentProperty,
        fill(config.dom.varTemplate, config.accentVariable),
    );
    document.body.append(overlay);
    boxes = NodePool(overlay, createBox);
    return overlay;
}

function createBox()
{
    return document.createElement(config.dom.overlayTag);
}

function updateLabel(box, labelText)
{
    const existing = box.querySelector(`.${config.classes.label}`);
    if (!labelText)
    {
        existing?.remove();
        return;
    }
    const label = existing ?? document.createElement(config.dom.labelTag);
    label.className = config.classes.label;
    SetNodeStyle(label, config.dom.topProperty, fill(config.dom.negativePixels, config.labelGapPx));
    if (label.textContent !== labelText)
    {
        label.textContent = labelText;
    }
    if (label.parentNode !== box)
    {
        box.append(label);
    }
}

function drawBox(key, element, classes, labelText)
{
    const box = boxes.Node(key);
    if (box.className !== classes)
    {
        box.className = classes;
    }
    SetNodeRect(box, element.getBoundingClientRect());
    updateLabel(box, labelText);
}

function paint()
{
    ensureOverlay();
    const keys = [];
    selection.forEach((entry, index) =>
    {
        const element = FaceElementOf(entry);
        if (element)
        {
            entry.element = element;
            const key = fill(config.dom.selectedKey, index);
            keys.push(key);
            drawBox(key, frameResolver(entry, element), config.classes.selected, config.blank);
        }
    });
    if (hovered?.element?.isConnected)
    {
        keys.push(config.dom.hoverKey);
        const part = FacePartById(hovered.partId);
        drawBox(config.dom.hoverKey, hovered.element, config.classes.hover, part.label);
        SetNodeStyle(
            boxes.Node(config.dom.hoverKey),
            config.dom.visibilityProperty,
            hoverSuspended
                ? config.dom.hiddenValue
                : config.blank,
        );
    }
    boxes.Keep(keys);
    WatchElements(selectionOwner, selection.map((entry) => entry.element).filter(Boolean));
}

// A paint happens when the selection or hover changes, and when the face is measured again.
function schedulePaint()
{
    requestPaint();
}

/** Starts the hover, click and Esc handling; openSectionById(sectionId) shows a Game rules section. */
export function InstallFaceSelection(openSectionById)
{
    openSection = openSectionById ?? null;
    requestPaint = OnLayoutChange(paint);
    document.addEventListener(config.dom.domEvents.click, onClick, true);
    document.addEventListener(config.dom.domEvents.move, onMove, true);
    document.addEventListener(config.dom.domEvents.key, onKey, true);
}

/** Hides the hover outline while a gesture runs, so the overlay keeps its nodes. */
export function SuspendFaceHover(flag)
{
    hoverSuspended = Boolean(flag);
    requestPaint();
}

/** Sets how a selected part's outline element is found: the box the handles move and resize. */
export function SetFrameResolver(resolver)
{
    frameResolver = resolver;
}

/** The overlay element handles draw into, so they share the selection's layer. */
export function FaceSelectionLayer()
{
    return ensureOverlay();
}
