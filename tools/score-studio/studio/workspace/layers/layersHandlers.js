// What the Layers panel's controls do, bound to the model shown now: selection (click, Shift
// range, Ctrl toggle), eye and solo, lock, rename, reorder, and the footer's changes.
import config from './layers.json' with { type: 'json' };
import { ApplyFaceSelection, ClearFaceSelection } from '../../faceSelection.js';
import { SelectModes } from '../../selectionModes.js';
import { DropMove, OpacityFromPercent, RangeKeys, ReorderZ, VisibleRows } from './layersModel.js';
import { PanelState } from './layersPanel.js';
import {
    RenameLayer,
    ReorderLayer,
    ResetLayers,
    SetBlend,
    SetLocked,
    SetOpacity,
    ShowAll,
    SoloLayer,
    ToggleEye,
    UnlockAll,
} from './layersActions.js';

const { keys, events } = config;

/** The rows the footer and the shortcuts act on: the selected top-level layers. */
export function SelectedRows(model)
{
    return model.top.filter((row) => PanelState.selected.has(row.key));
}

function isToggle(event)
{
    return keys.toggle.some((key) => event[key]);
}

function pickedKeys(model, row, event)
{
    const shownKeys = VisibleRows(model.rows, {
        folded: PanelState.folded,
        search: PanelState.search,
    }).map((shown) => shown.key);
    if (event[keys.shift] && PanelState.anchor)
    {
        return new Set(RangeKeys(shownKeys, PanelState.anchor, row.key));
    }
    if (isToggle(event))
    {
        const next = new Set(PanelState.selected);
        if (next.has(row.key))
        {
            next.delete(row.key);
        }
        else
        {
            next.add(row.key);
        }
        return next;
    }
    return new Set([row.key]);
}

/** Selects by a click on a row and tells the card face. */
export function SelectRow(model, row, event)
{
    PanelState.selected = pickedKeys(model, row, event);
    if (!event[keys.shift])
    {
        PanelState.anchor = row.key;
    }
    const entries = model.rows
        .filter((shown) => PanelState.selected.has(shown.key))
        .flatMap((shown) => shown.entries ?? []);
    if (!entries.length)
    {
        ClearFaceSelection();
        return;
    }
    ApplyFaceSelection(entries, SelectModes.replace);
}

/** The eye: hide or show; with Alt solo it, or restore after a solo. */
export async function EyeClick(model, row, event)
{
    if (event[keys.alt])
    {
        PanelState.solo = await SoloLayer(model.top, row, PanelState.solo, model.viewIds);
        return;
    }
    PanelState.solo = null;
    await ToggleEye(row, model.viewIds);
}

/** Locks or unlocks a row, and the selected rows with it when it is one of them. */
export function LockClick(model, row)
{
    const targets = PanelState.selected.has(row.key)
        ? SelectedRows(model)
        : [row];
    return SetLocked(targets, !row.locked);
}

/** Moves a row (up, down, top or bottom) among its siblings. */
export function MoveRow(model, row, move)
{
    return ReorderLayer(row, ReorderZ(model.top, row.key, move));
}

/** Drops a dragged row before or after another. */
export function DropRow(model, dragKey, targetKey, after)
{
    const row = model.top.find((candidate) => candidate.key === dragKey);
    const zByPart = DropMove(model.top, dragKey, targetKey, after);
    if (!row || !Object.keys(zByPart).length)
    {
        return undefined;
    }
    return ReorderLayer(row, zByPart);
}

/** The footer's changes, for the selected layers. */
export function FooterHandlers(model)
{
    return {
        opacity: (percent) => SetOpacity(
            SelectedRows(model),
            OpacityFromPercent(percent, config.opacityPercent),
        ),
        blend: (blend) => SetBlend(SelectedRows(model), blend),
        showAll: () => ShowAll(model.top, model.viewIds),
        unlockAll: () => UnlockAll(),
        reset: () => ResetLayers(SelectedRows(model), config.defaults),
    };
}

/** Starts renaming in place: the name becomes a box; Enter or leaving it saves. */
export function RenameInPlace(row, nameNode, onDone)
{
    const input = document.createElement(config.tags.search);
    input.className = config.classes.rename;
    input.value = row.label;
    nameNode.replaceWith(input);
    input.focus();
    input.select();
    let finished = false;
    const finish = async (save) =>
    {
        if (finished)
        {
            return;
        }
        finished = true;
        if (save && input.value.trim() && input.value !== row.label)
        {
            await RenameLayer(row, input.value.trim());
        }
        onDone();
    };
    input.addEventListener(events.keydown, (event) =>
    {
        if (event.key === keys.enter)
        {
            finish(true);
        }
        if (event.key === keys.escape)
        {
            finish(false);
        }
    });
    input.addEventListener(events.blur, () => finish(true));
}
