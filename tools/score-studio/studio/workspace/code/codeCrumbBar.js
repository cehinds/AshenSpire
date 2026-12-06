// The breadcrumbs bar above the Code editor: the file's folders and name, then the JSON path under
// the caret. A JSON crumb jumps to its value; every crumb has a menu of what sits beside it.
import navigation from '../config/codeNavigation.json' with { type: 'json' };
import explorer from '../config/explorerConfig.js';
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { CaretCrumbs, CrumbSiblings, FileCrumbs } from './codeBreadcrumbs.js';
import { OpenTab } from './codeState.js';

const { breadcrumbs, classes } = navigation;
const { tags, attributes } = explorer;
const SEPARATOR = explorer.paths.separator;
const NOT_FOUND = -1;
const START = 0;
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
    return El(tags.span, classes.crumbSeparator, breadcrumbs.separator);
}

function fileCrumb(crumb, filePath, listed)
{
    const button = El(tags.button, classes.crumb, crumb.label);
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
    const group = El(tags.span, classes.crumbGroup);
    const jump = El(tags.button, classes.crumb, crumb.label);
    jump.title = words('crumbTip', { [MENU_TOKEN]: crumb.label });
    jump.addEventListener('click', () => onJump(crumb.path));
    const drop = El(tags.button, classes.crumbDrop, breadcrumbs.dropGlyph);
    drop.title = words('menuLabel', { [MENU_TOKEN]: crumb.label });
    BindMenu(drop, () => siblingRows(crumb, text, onJump));
    if (isCurrent)
    {
        group.classList.add(classes.current);
    }
    group.append(jump, drop);
    return group;
}

/**
 * The bar for the shown file: { file, text, caret, listed (the explorer's files), onJump(path) }.
 * A text that is not JSON shows the file's crumbs and a note instead of the JSON path.
 */
export function BuildCrumbBar({ file, text, caret, listed, onJump })
{
    const bar = El(tags.div, classes.crumbs);
    bar.setAttribute(attributes.ariaLabel, words('label'));
    const parts = [];
    FileCrumbs(file.path).forEach((crumb) => parts.push(fileCrumb(crumb, file.path, listed)));
    const jsonCrumbs = CaretCrumbs(text, caret);
    jsonCrumbs?.forEach((crumb, at) => parts.push(jsonCrumb(
        crumb,
        text,
        onJump,
        at === jsonCrumbs.length - 1,
    )));
    parts.forEach((part, at) =>
    {
        if (at > START)
        {
            bar.append(separator());
        }
        bar.append(part);
    });
    if (!jsonCrumbs)
    {
        bar.append(El(tags.span, classes.crumbSeparator, words('empty')));
    }
    return bar;
}
