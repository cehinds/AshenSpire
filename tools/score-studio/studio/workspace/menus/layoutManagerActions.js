// The layout manager's buttons: when each one is on, and what it does to the selected layout.
// A button's run resolves the key of the layout to select next, or nothing to keep the selection.
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import { IsDefaultLayout } from '../panels/panelsLayoutLibrary.js';
import {
    AllLayouts,
    LayoutKey,
} from '../panels/panelsLayoutsModel.js';
import {
    GetDefaultLayoutKey,
    GetSavedLayouts,
} from '../panels/panelsStore.js';
import { ApplyWindowLayout } from './layoutActions.js';
import {
    MoveLayoutNamed,
    SetDefaultLayout,
} from './layoutLibraryActions.js';
import {
    PromptDelete,
    PromptDuplicate,
    PromptRename,
} from './layoutManagerPrompts.js';
import {
    ExportAllLayouts,
    ExportLayout,
    ImportLayouts,
} from './layoutTransfer.js';

const ids = layoutManager.manager.actionIds;
const NOT_SAVED = -1;
const FIRST_INDEX = 0;
const NONE = 0;
const STEP_UP = -1;
const STEP_DOWN = 1;

/** The selected layout and what the buttons need to know about it. */
export function ActionContext(selectedKey)
{
    const saved = GetSavedLayouts();
    const layouts = AllLayouts(saved);
    const layout = layouts.find((candidate) => LayoutKey(candidate) === selectedKey)
        ?? layouts[FIRST_INDEX];
    return {
        layout,
        saved,
        layouts,
        savedIndex: saved.indexOf(layout),
        isDefault: IsDefaultLayout(saved, GetDefaultLayoutKey(), layout),
    };
}

function isSaved(context)
{
    return context.savedIndex !== NOT_SAVED;
}

function canMove(context, step)
{
    const target = context.savedIndex + step;
    return isSaved(context) && target >= FIRST_INDEX && target < context.saved.length;
}

function neighbourKey(context)
{
    const layouts = AllLayouts(GetSavedLayouts());
    const builtInCount = context.layouts.length - context.saved.length;
    const index = Math.min(builtInCount + context.savedIndex, layouts.length - STEP_DOWN);
    return LayoutKey(layouts[index]);
}

async function deleteSelected(context)
{
    const deleted = await PromptDelete(context.layout);
    return deleted
        ? neighbourKey(context)
        : null;
}

async function importFile()
{
    const [first] = await ImportLayouts();
    return first;
}

function mover(step)
{
    return (context) =>
    {
        MoveLayoutNamed(context.layout.name, step);
    };
}

/** Each button by id: enabled(context) and run(context). */
export const ManagerActions = {
    [ids.apply]: {
        enabled: () => true,
        run: (context) => ApplyWindowLayout(context.layout),
    },
    [ids.rename]: {
        enabled: isSaved,
        run: (context) => PromptRename(context.layout),
    },
    [ids.duplicate]: {
        enabled: () => true,
        run: (context) => PromptDuplicate(context.layout),
    },
    [ids.delete]: {
        enabled: isSaved,
        run: deleteSelected,
    },
    [ids.moveUp]: {
        enabled: (context) => canMove(context, STEP_UP),
        run: mover(STEP_UP),
    },
    [ids.moveDown]: {
        enabled: (context) => canMove(context, STEP_DOWN),
        run: mover(STEP_DOWN),
    },
    [ids.setDefault]: {
        enabled: (context) => !context.isDefault,
        run: (context) => SetDefaultLayout(context.layout),
    },
    [ids.export]: {
        enabled: () => true,
        run: (context) => ExportLayout(context.layout),
    },
    [ids.exportAll]: {
        enabled: (context) => context.saved.length > NONE,
        run: () => ExportAllLayouts(),
    },
    [ids.import]: {
        enabled: () => true,
        run: importFile,
    },
};
