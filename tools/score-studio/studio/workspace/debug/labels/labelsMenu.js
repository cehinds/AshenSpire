// The right-click menu of a label in the Labels window, and the questions its rows ask.
import { StudioText } from '../../../../studioText.js';
import { FormModal, Modal } from '../../kit/modal.js';
import { CurrentTree } from '../labelModel.js';
import { CopyReference } from './labelCopy.js';
import { LabelStore } from './labelRuntime.js';
import {
    OnlyChoice,
    PathOf,
    WouldLoop,
} from './labelTree.js';

const MENU_ROOT = 'workspaceDebug.labels.menu';
const PROMPT_ROOT = 'workspaceDebug.labels.prompts';
const SEPARATOR = '-';
const TOP_LEVEL = '';
const NO_PARENT = null;
const TARGET_FIELD = 'target';
const SELECT_ROW = 'select';

function menuWords(key)
{
    return StudioText(`${MENU_ROOT}.${key}`);
}

function promptWords(key, tokens)
{
    return StudioText(`${PROMPT_ROOT}.${key}`, tokens);
}

async function askGroupName(title, start)
{
    const name = await Modal({
        title,
        input: start,
        confirm: promptWords('confirm'),
    });
    return name?.trim() || null;
}

async function newGroupInside(entry, view)
{
    const name = await askGroupName(promptWords('groupTitle'), promptWords('groupDefault'));
    if (!name)
    {
        return;
    }
    const key = LabelStore.AddGroup(name, entry.key);
    view.expanded.add(entry.key);
    view.expanded.add(key);
}

async function renameGroup(entry)
{
    const name = await askGroupName(promptWords('renameTitle'), entry.name);
    if (name)
    {
        LabelStore.RenameGroup(entry.key, name);
    }
}

function targetChoices(entry, tree)
{
    const choices = new Map([[promptWords('moveTop'), TOP_LEVEL]]);
    tree.entries
        .filter((other) => !WouldLoop(tree, entry.key, other.key))
        .forEach((other) => choices.set(PathOf(tree, other.key), other.key));
    return choices;
}

async function moveTo(entry)
{
    const tree = CurrentTree();
    const choices = targetChoices(entry, tree);
    const answer = await FormModal({
        title: promptWords('moveTitle'),
        confirm: promptWords('confirm'),
        rows: [{
            type: SELECT_ROW,
            key: TARGET_FIELD,
            label: promptWords('moveLabel', {
                code: entry.code,
                name: entry.name,
            }),
            options: [...choices.keys()],
            value: promptWords('moveTop'),
        }],
    });
    if (answer)
    {
        LabelStore.SetParent(entry.key, choices.get(answer[TARGET_FIELD]));
    }
}

function movingEntries(entry)
{
    const rows = [
        {
            label: menuWords('moveTo'),
            run: () => moveTo(entry),
        },
    ];
    if (entry.parentKey !== NO_PARENT)
    {
        rows.push({
            label: menuWords('toTop'),
            run: () => LabelStore.SetParent(entry.key, TOP_LEVEL),
        });
    }
    if (entry.isMoved)
    {
        rows.push({
            label: menuWords('reset'),
            run: () => LabelStore.SetParent(entry.key, NO_PARENT),
        });
    }
    return rows;
}

function groupEntries(entry)
{
    if (!entry.isGroup)
    {
        return [];
    }
    return [
        {
            label: menuWords('rename'),
            run: () => renameGroup(entry),
        },
        {
            label: menuWords('remove'),
            run: () => LabelStore.RemoveGroup(entry.key),
        },
    ];
}

/** The rows of one label's menu; view is the Labels window's view. */
export function LabelMenuEntries(entry, view)
{
    return [
        {
            label: menuWords('copy'),
            run: () => CopyReference(entry),
        },
        {
            label: menuWords('only'),
            run: () => LabelStore.SetChoice(OnlyChoice(CurrentTree(), entry.key)),
        },
        SEPARATOR,
        ...movingEntries(entry),
        {
            label: menuWords('newGroup'),
            run: () => newGroupInside(entry, view),
        },
        ...groupEntries(entry),
    ];
}

/** Asks for a name and makes a group at the top level. */
export async function NewTopGroup(view)
{
    const name = await askGroupName(promptWords('groupTitle'), promptWords('groupDefault'));
    if (name)
    {
        view.expanded.add(LabelStore.AddGroup(name));
    }
}
