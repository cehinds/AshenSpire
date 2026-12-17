// The breadcrumbs bar above the Code editor: the file's folders and name, then the JSON path under
// the caret. A JSON crumb jumps to its value; every crumb has a menu of what sits beside it.
import navigation from '../config/codeNavigation.json' with { type: 'json' };
import explorer from '../config/explorerConfig.js';
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { CaretCrumbs, CrumbSiblings, FileCrumbs } from './codeBreadcrumbs.js';
import { OpenTab } from './codeState.js';

const { breadcrumbs, classes } = navigation;
const SEPARATOR = explorer.paths.separator;
const NOT_FOUND = -1;
const START = 0;
const LAST_OFFSET = 1;
const fits = new WeakMap();
const MENU_TOKEN = 'name';

function words(name, tokens)
{
    return StudioText(`${breadcrumbs.textRoot}.${name}`, tokens);
}

function folderOfFile(path)
{
    const at = path.lastIndexOf(SEPARATOR);
    return at === NOT_FOUND
        ? ''
        : path.slice(START, at);
}

function isDirectChild(folderKey, path)
{
    const prefix = folderKey
        ? `${folderKey}${SEPARATOR}`
        : '';
    return path.startsWith(prefix) && !path.slice(prefix.length).includes(SEPARATOR);
}

function fileRows(crumb, filePath, listed)
{
    const folderKey = crumb.isFile
        ? folderOfFile(filePath)
        : crumb.folderKey;
    const inFolder = listed.filter((file) => (crumb.isFile
        ? isDirectChild(folderKey, file.path)
        : file.path.startsWith(`${folderKey}${SEPARATOR}`))
    );
    return inFolder.slice(START, breadcrumbs.maxMenuRows).map((file) => (
        {
            icon: file.path === filePath
                ? breadcrumbs.currentGlyph
                : '',
            label: file.name,
            hint: file.label,
            run: () => OpenTab(file),
        }
    ));
}

function separator()
{
    return El(DomTag.Span, classes.crumbSeparator, breadcrumbs.separator);
}

function fileCrumb(crumb, filePath, listed)
{
    const button = El(DomTag.Button, classes.crumb, crumb.label);
    button.title = words('crumbTip', { [MENU_TOKEN]: crumb.label });
    BindMenu(button, () => fileRows(crumb, filePath, listed));
    return button;
}

function siblingRows(crumb, text, onJump)
{
    return CrumbSiblings(text, crumb).map((sibling) => (
        {
            icon: sibling.path.join() === crumb.path.join()
                ? breadcrumbs.currentGlyph
                : '',
            label: sibling.label,
            run: () => onJump(sibling.path),
        }
    ));
}

function jsonCrumb(crumb, text, onJump, isCurrent)
{
    const group = El(DomTag.Span, classes.crumbGroup);
    const jump = El(DomTag.Button, classes.crumb, crumb.label);
    jump.title = words('crumbTip', { [MENU_TOKEN]: crumb.label });
    jump.addEventListener(DomEvent.Click, () => onJump(crumb.path));
    const drop = El(DomTag.Button, classes.crumbDrop, breadcrumbs.dropGlyph);
    drop.title = words('menuLabel', { [MENU_TOKEN]: crumb.label });
    BindMenu(drop, () => siblingRows(crumb, text, onJump));
    if (isCurrent)
    {
        group.classList.add(classes.current);
    }
    group.append(jump, drop);
    return group;
}

// The "…" that stands for the crumbs hidden to fit; it starts hidden.
function moreCrumbs(bar)
{
    const divider = separator();
    const button = El(DomTag.Button, classes.crumbMore, breadcrumbs.collapseGlyph);
    button.title = words('moreLabel');
    button.hidden = true;
    divider.hidden = true;
    BindMenu(button, () => fits.get(bar).collapsible
        .filter(entry => entry.part.hidden)
        .map(entry => (
            {
                label: entry.crumb.label,
                run: () => fits.get(bar).onJump(entry.crumb.path),
            }
        )));
    return {
        divider,
        button,
    };
}

/**
 * The bar for the shown file: { file, text, caret, listed (the explorer's files), onJump(path) }.
 * A text that is not JSON shows the file's crumbs and a note instead of the JSON path.
 */
export function BuildCrumbBar({ file, text, caret, listed, onJump })
{
    const bar = El(DomTag.Div, classes.crumbs);
    bar.setAttribute(DomAttr.ariaLabel, words('label'));
    const parts = [];
    FileCrumbs(file.path).forEach((crumb) => parts.push(fileCrumb(crumb, file.path, listed)));
    const jsonCrumbs = CaretCrumbs(text, caret);
    jsonCrumbs?.forEach((crumb, at) => parts.push(jsonCrumb(
        crumb,
        text,
        onJump,
        at === jsonCrumbs.length - 1,
    )));
    const firstJson = parts.length - (jsonCrumbs?.length ?? START);
    const more = moreCrumbs(bar);
    const collapsible = [];
    parts.forEach((part, at) =>
    {
        const divider = at > START
            ? separator()
            : null;
        if (at === firstJson)
        {
            bar.append(more.divider, more.button);
        }
        if (divider)
        {
            bar.append(divider);
        }
        bar.append(part);
        if (at >= firstJson)
        {
            collapsible.push({
                part,
                divider,
                crumb: jsonCrumbs[at - firstJson],
            });
        }
    });
    fits.set(bar, {
        collapsible,
        more,
        onJump,
    });
    if (!jsonCrumbs)
    {
        bar.append(El(DomTag.Span, classes.crumbSeparator, words('empty')));
    }
    return bar;
}

function setHidden(entry, hidden)
{
    entry.part.hidden = hidden;
    if (entry.divider)
    {
        entry.divider.hidden = hidden;
    }
}

/**
 * Hides the JSON crumbs that do not fit the bar, oldest first and never the last, and shows a …
 * menu for them. Call it once the bar is on the page; it measures the bar as it stands.
 */
export function FitCrumbBar(bar)
{
    const state = fits.get(bar);
    if (!state || bar.clientWidth === START)
    {
        return;
    }
    const { collapsible, more } = state;
    collapsible.forEach(entry => setHidden(entry, false));
    more.button.hidden = true;
    more.divider.hidden = true;
    const hideable = collapsible.length - LAST_OFFSET;
    for (let at = START; at < hideable && bar.scrollWidth > bar.clientWidth; at += 1)
    {
        setHidden(collapsible[at], true);
        more.button.hidden = false;
        more.divider.hidden = false;
    }
}
