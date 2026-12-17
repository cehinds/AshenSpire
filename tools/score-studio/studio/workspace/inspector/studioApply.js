// What a pick in a Studio-only section does: keep the value in the row's range, skip a pick that
// changes nothing, ask first when the edit writes a repo file, run the edit, and say what was
// stored. An edit that is not in Studio's history gets an Undo that puts the old value back.
import { StudioText } from '../../../studioText.js';
import { Modal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { RedrawInspector } from './inspectorRedraw.js';
import { ToastWithUndo } from './inspectorUi.js';
import { StudioEdits } from './studioEdits.js';

const STUDIO_TEXT = 'workspaceInspector.studio';
const UNDO_TEXT = 'workspaceInspector.section.undo';
const ONE = 1;

function studioWords(path, tokens)
{
    return StudioText(`${STUDIO_TEXT}.${path}`, tokens);
}

function labelOfChoice(row, value)
{
    return row.choices.find((choice) => choice.value === value)?.label ?? String(value);
}

// A typed number outside the row's range is stored at the nearest end, and the toast says so.
function inRange(row, value)
{
    if (!row.range || typeof value !== 'number')
    {
        return value;
    }
    return Math.min(row.range.max, Math.max(row.range.min, value));
}

function changedKey(row, value)
{
    return row.changedOne && value === ONE
        ? row.changedOne
        : row.changed;
}

async function confirmed(row)
{
    if (!row.confirm)
    {
        return true;
    }
    const { tokens } = row.confirm;
    const answer = await Modal({
        title: studioWords(row.confirm.title, tokens),
        text: studioWords(row.confirm.text, tokens),
        confirm: studioWords(row.confirm.confirm),
    });
    return Boolean(answer);
}

// Runs the edit; false when it failed and so changed nothing.
async function runEdit(card, row, value)
{
    const result = await StudioEdits[row.action](card.id, ...row.args, value);
    if (result === false)
    {
        RedrawInspector();
        return false;
    }
    return true;
}

function toastChange(card, row, value)
{
    if (row.quiet)
    {
        return;
    }
    const words = studioWords(
        changedKey(row, value),
        {
            name: row.label,
            value: labelOfChoice(row, value),
        },
    );
    if (row.undoable !== false)
    {
        ToastWithUndo(words);
        return;
    }
    const before = row.value;
    WorkspaceToast(words, {
        label: StudioText(UNDO_TEXT),
        run: () => runEdit(card, row, before),
    });
}

/** Applies a picked value to the row's edit; resolves when the edit and its toast are done. */
export async function ApplyStudioChoice(card, row, picked)
{
    const value = inRange(row, picked);
    if (value === row.value || !(await confirmed(row)))
    {
        return;
    }
    if (await runEdit(card, row, value))
    {
        toastChange(card, row, value);
    }
}
