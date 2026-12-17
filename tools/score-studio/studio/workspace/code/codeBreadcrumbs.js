// The breadcrumbs' model: the folders and file of the open file's path, then the JSON path under
// the caret as crumbs ("effects[0]" is one crumb). Pure, so a test feeds fixtures.
import navigation from '../config/codeNavigation.json' with { type: 'json' };
import explorer from '../config/explorerConfig.js';
import { PathAt, SiblingsOf } from './codeJsonPath.js';

const { breadcrumbs } = navigation;
const START = 0;
const LAST = -1;
const NEXT = 1;
const NO_CRUMBS = [];

function fillIndex(index)
{
    return breadcrumbs.indexFormat.replace('{index}', String(index));
}

function crumbOf(label, path, joinedIndex = false)
{
    return {
        label,
        path,
        joinedIndex,
    };
}

function addSegment(crumbs, segment, crumbPath)
{
    if (typeof segment !== 'number')
    {
        crumbs.push(crumbOf(String(segment), crumbPath));
        return;
    }
    const previous = crumbs.at(LAST);
    if (!previous || previous.joinedIndex)
    {
        crumbs.push(crumbOf(fillIndex(segment), crumbPath, true));
        return;
    }
    crumbs[crumbs.length - NEXT] = crumbOf(
        `${previous.label}${fillIndex(segment)}`,
        crumbPath,
        true,
    );
}

/** The crumbs of a JSON path: [{ label, path }]; an index joins the key before it. */
export function JsonCrumbs(path)
{
    const crumbs = [];
    path.forEach((segment, at) => addSegment(crumbs, segment, path.slice(START, at + NEXT)));
    return crumbs;
}

/** The label of the crumb a path ends in. */
export function CrumbLabel(path)
{
    return JsonCrumbs(path).at(LAST)?.label ?? '';
}

/** The crumbs of a file path: [{ label, folderKey, isFile }], the file last. */
export function FileCrumbs(filePath)
{
    const parts = filePath.split(explorer.paths.separator);
    return parts.map((label, at) => (
        {
            label,
            folderKey: parts.slice(START, at + NEXT).join(explorer.paths.separator),
            isFile: at === parts.length - NEXT,
        }
    ));
}

/** The JSON crumbs under the caret, or null when the text is not JSON. */
export function CaretCrumbs(text, caret)
{
    const path = PathAt(text, caret);
    return path
        ? JsonCrumbs(path)
        : null;
}

/** The values beside a crumb as [{ label, path }], or no crumbs when it has none. */
export function CrumbSiblings(text, crumb)
{
    const siblings = SiblingsOf(text, crumb.path);
    return siblings?.map((sibling) => (
        {
            label: CrumbLabel(sibling.path),
            path: sibling.path,
        }
    )) ?? NO_CRUMBS;
}
