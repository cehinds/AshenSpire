// The shared panel-header fit: when a header lacks room, whole parts hide, lowest priority first
// (the lists in config/headerCollapse.json), and nothing is squashed or cut mid-word. A hidden
// action goes into the header's ⋮ menu; a hidden data part shows in a tooltip.
import config from '../config/headerCollapse.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { BindMenu } from './menu.js';
import { MenuButton } from './components.js';

const NOTHING = String();
const { collapsedClass, partAttribute, kindAttribute, kinds, slackPx } = config;
const PART_SELECTOR = config.partSelector;
const PART_KEY = camelOf(partAttribute);
const KIND_KEY = camelOf(kindAttribute);
const AUTOHIDE_KEY = camelOf(config.autoHideAttribute);
const fitted = new WeakSet();

function camelOf(attribute)
{
    const [first, ...rest] = attribute
        .replace(config.attribute.prefix, NOTHING)
        .split(config.attribute.separator);
    const capitalised = rest.map((word) => word[0].toUpperCase() + word.slice(1));
    return [first, ...capitalised].join(NOTHING);
}

/** Marks a header element as a part; kind says whether hiding it moves it into the ⋮ menu. */
export function MarkPart(node, id, kind = kinds.data)
{
    node.dataset[PART_KEY] = id;
    node.dataset[KIND_KEY] = kind;
    return node;
}

function allParts(head)
{
    return [...head.querySelectorAll(PART_SELECTOR)];
}

function partsOf(head, id)
{
    return allParts(head).filter((node) => node.dataset[PART_KEY] === id);
}

function isHidden(node)
{
    return node.classList.contains(collapsedClass);
}

function isShown(node)
{
    return !isHidden(node) && !node.hidden && node.getClientRects().length > 0;
}

function pastHeadEdge(head, node)
{
    return node.getBoundingClientRect().right > head.getBoundingClientRect().right + slackPx;
}

function isClipped(node)
{
    return node.scrollWidth > node.clientWidth + slackPx;
}

// True when the head overflows, or a shown part is clipped or runs past the head's edge.
function lacksRoom(head, isCramped)
{
    if (isClipped(head) || isCramped?.(head))
    {
        return true;
    }
    return allParts(head).filter(isShown).some((node) =>
        isClipped(node) || pastHeadEdge(head, node));
}

/** The ⋮ menu rows for the hidden action parts of a header, in header order. */
export function HiddenActionRows(head)
{
    return allParts(head)
        .filter((node) => isHidden(node) && !node.hidden)
        .filter((node) => node.dataset[KIND_KEY] === kinds.action)
        .map((node) => ({
            label: node.textContent.trim() || node.title,
            tip: node.title,
            run: () => node.click(),
        }));
}

/** The values of the hidden data parts, for a tooltip. */
export function HiddenDataTexts(head)
{
    return allParts(head)
        .filter((node) => isHidden(node) && node.dataset[KIND_KEY] === kinds.data)
        .map((node) => node.textContent.trim())
        .filter(Boolean);
}

function autoHideMenus(head)
{
    return allParts(head).filter((node) => node.dataset[AUTOHIDE_KEY] !== undefined);
}

function showMenusForMeasure(head)
{
    autoHideMenus(head).forEach((node) =>
    {
        node.hidden = false;
    });
}

function hideUnusedMenus(head)
{
    const unused = HiddenActionRows(head).length === 0;
    autoHideMenus(head).forEach((node) =>
    {
        node.hidden = unused;
    });
}

/**
 * Shows every part, then hides whole parts from the end of the header's priority list until it
 * fits. hooks.isCramped(head) adds a header's own measure; hooks.onFit(head) runs afterwards.
 */
export function FitHeader(head, headerId, hooks = {})
{
    const { priority, neverHide } = config.headers[headerId];
    allParts(head).forEach((node) => node.classList.remove(collapsedClass));
    showMenusForMeasure(head);
    const hideOrder = [...priority].reverse().filter((id) => !neverHide.includes(id));
    for (const id of hideOrder)
    {
        if (!lacksRoom(head, hooks.isCramped))
        {
            break;
        }
        partsOf(head, id).forEach((node) => node.classList.add(collapsedClass));
    }
    hideUnusedMenus(head);
    hooks.onFit?.(head);
}

/** Fits the header now and again whenever its size changes. */
export function KeepHeaderFitted(head, headerId, hooks = {})
{
    const fit = () => FitHeader(head, headerId, hooks);
    if (globalThis.ResizeObserver && !fitted.has(head))
    {
        fitted.add(head);
        new ResizeObserver(() =>
        {
            if (head.isConnected)
            {
                fit();
            }
        }).observe(head);
    }
    queueMicrotask(fit);
    return fit;
}

function overflowMenuButton(head)
{
    const button = MenuButton(config.menu.className);
    button.title = StudioText(config.menu.tipKey);
    MarkPart(button, config.menu.id);
    button.dataset[AUTOHIDE_KEY] = config.attribute.autoHideValue;
    BindMenu(button, () => HiddenActionRows(head));
    return button;
}

/**
 * Keeps a pane's header fitted: adds the ⋮ menu to its tool row when it has none, then fits.
 * Call it after the pane has drawn its tools.
 */
export function AttachHeaderFit(custom, headerId)
{
    const head = custom.closest(config.headerSelector);
    if (!head)
    {
        return;
    }
    if (partsOf(custom, config.menu.id).length === 0)
    {
        custom.append(overflowMenuButton(head));
    }
    KeepHeaderFitted(head, headerId);
}

/** The part ids a header config names for the pane's own parts. */
export function PartIds(headerId)
{
    return config.headers[headerId].parts;
}

/** The part kinds: action parts move into the menu, data parts show in the tooltip. */
export const PartKinds = kinds;

/** What joins the hidden values in a tooltip. */
export const TitleJoin = config.titleJoin;

/** The part id of a pane head's title. */
export const TitlePart = config.titlePart;

/** The header config a dock pane draws, if it has one. */
export function PaneHeaderId(paneId)
{
    return config.paneHeaders[paneId];
}

/** The first part of a header with this id. */
export function PartNode(head, id)
{
    return partsOf(head, id)[0];
}
