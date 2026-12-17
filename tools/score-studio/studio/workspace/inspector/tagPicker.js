// The tag picker the mockup draws under + Add in Tags: a search box and the tags the card lacks,
// the recent ones first and then one folding heading per family, each with its weight.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { FoldMenuHeads } from '../kit/fold.js';
import { AnchorMenu, CloseMenu, OpenMenuAnchor, PlaceMenu } from '../kit/menu.js';
import { CreateOffer, CreateRowWords } from './tagsViewModel.js';

const { classes, attributes, selectors, tagsSection } = inspector;
const TAGS_TEXT = 'workspaceInspector.tags';
const SCROLL_OPTIONS = { block: 'nearest' };
const FIRST_ROW = 0;
const picker = { startedFolded: false };
const STEP_DOWN = 1;
const STEP_UP = -1;

function tagsWords(key)
{
    return StudioText(`${TAGS_TEXT}.${key}`);
}

function matches(candidate, query)
{
    return !query
        || [candidate.id, candidate.label]
            .some((text) => text.toLowerCase().includes(query));
}

function rowOf(candidate, pick)
{
    const item = El(DomTag.Div, classes.menuItem);
    item.title = candidate.tip;
    item.dataset[attributes.tag] = candidate.value;
    item.append(
        El(DomTag.Span, '', candidate.id),
        El(DomTag.Span, classes.hint, candidate.weightText),
    );
    item.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        pick(candidate.value);
    });
    return item;
}

function createRowOf(creator, text, create)
{
    const item = El(DomTag.Div, classes.menuItem);
    const rowWords = CreateRowWords(creator, text);
    item.title = rowWords.tip;
    item.dataset[tagsSection.createAttribute] = creator.id;
    item.append(El(DomTag.Span, '', rowWords.label));
    item.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        create(creator, text);
    });
    return item;
}

// A typed name no tag has yet can be created from the picker, one row per creator.
function drawCreateRows(view)
{
    const text = CreateOffer(view.candidates, view.search.value);
    if (!text)
    {
        return [];
    }
    const rows = view.creators.map((creator) => createRowOf(creator, text, view.create));
    view.list.append(...rows);
    return rows;
}

function familiesOf(open)
{
    return [...new Set(open.map((candidate) => candidate.family))];
}

function drawList(view)
{
    const query = view.search.value.trim().toLowerCase();
    const open = view.candidates.filter((candidate) => matches(candidate, query));
    const recent = open.filter((candidate) => candidate.recent);
    view.list.replaceChildren();
    if (recent.length)
    {
        view.list.append(El(DomTag.Div, classes.head, tagsWords('recent')));
        recent.forEach((candidate) => view.list.append(rowOf(candidate, view.pick)));
    }
    familiesOf(open).forEach((family) =>
    {
        view.list.append(El(DomTag.Div, classes.head, family));
        open
            .filter((candidate) => candidate.family === family)
            .forEach((candidate) => view.list.append(rowOf(candidate, view.pick)));
    });
    const creates = drawCreateRows(view);
    if (!open.length && !creates.length)
    {
        view.list.append(El(DomTag.Div, classes.empty, tagsWords(emptyKey(query))));
    }
    FoldMenuHeads(view.list, tagsSection.foldScope);
    if (query)
    {
        showAllRows(view);
    }
    view.active = FIRST_ROW;
    highlight(view);
}

function emptyKey(query)
{
    return query
        ? tagsSection.emptyKeys.searched
        : tagsSection.emptyKeys.idle;
}

// A search shows what it found, whichever family the match sits under.
function showAllRows(view)
{
    view.list.querySelectorAll(selectors.menuItems).forEach((node) =>
    {
        node.hidden = false;
    });
}

// The first time the picker opens, the long list of families starts folded.
function foldFamiliesOnce(view)
{
    if (picker.startedFolded)
    {
        return;
    }
    picker.startedFolded = true;
    const keep = [...tagsSection.openHeads, tagsWords('recent')];
    [...view.list.querySelectorAll(`.${classes.head}`)]
        .filter((head) => !keep.includes(head.textContent))
        .forEach((head) => head.click());
}

function visibleRows(view)
{
    return [...view.list.querySelectorAll(selectors.menuItems)].filter((node) => !node.hidden);
}

function highlight(view)
{
    visibleRows(view).forEach((node, index) =>
    {
        node.classList.toggle(classes.active, index === view.active);
    });
}

function moveActive(view, step)
{
    const rows = visibleRows(view);
    view.active = Math.min(Math.max(view.active + step, FIRST_ROW), rows.length - 1);
    highlight(view);
    rows[view.active]?.scrollIntoView?.(SCROLL_OPTIONS);
}

function onKey(view, event)
{
    if (event.key === KeyName.ArrowDown || event.key === KeyName.ArrowUp)
    {
        event.preventDefault();
        moveActive(view, event.key === KeyName.ArrowDown
            ? STEP_DOWN
            : STEP_UP);
    }
    if (event.key === KeyName.Enter && visibleRows(view)[view.active])
    {
        event.preventDefault();
        visibleRows(view)[view.active].click();
    }
}

/**
 * Opens the picker under the anchor; picking a row calls onPick(value). creators are the rows a
 * typed name no tag has can offer ({ id, textKey, tipKey }); choosing one calls onCreate(creator,
 * text).
 */
export function OpenTagPicker(
    anchor,
    candidates,
    onPick,
    creators = [],
    onCreate = null,
)
{
    if (OpenMenuAnchor() === anchor)
    {
        CloseMenu();
        return;
    }
    CloseMenu();
    const search = El(DomTag.Input, classes.searchInput);
    search.placeholder = tagsWords('search');
    search.setAttribute(DomAttr.ariaLabel, tagsWords('search'));
    const view = {
        candidates,
        search,
        list: El(DomTag.Div, classes.tagList),
        active: FIRST_ROW,
        creators,
        create: (creator, text) =>
        {
            CloseMenu();
            onCreate?.(creator, text);
        },
        pick: (value) =>
        {
            CloseMenu();
            onPick(value);
        },
    };
    const menuNode = El(DomTag.Div, classes.tagPicker);
    menuNode.append(search, view.list);
    search.addEventListener(DomEvent.Input, () => drawList(view));
    search.addEventListener(DomEvent.KeyDown, (event) => onKey(view, event));
    menuNode.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    drawList(view);
    PlaceMenu(menuNode, anchor);
    foldFamiliesOnce(view);
    AnchorMenu(anchor);
    search.focus();
}
