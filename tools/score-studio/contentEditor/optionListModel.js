// What the Game rules list editor shows for one option list: the rows that are on, and the rows
// it offers to add. A row an off feature owns is in neither; turning it on would change nothing.
import {
    ActiveRowIds,
    InactiveRowIds,
    SetRowActive,
} from '../../../engine/core/features/optionLists.js';
import {
    OpenProjectFeatureHidden,
    OptionListSource,
} from '../studio/features/offFeatureFilter.js';

function rowsOf(store, source, file)
{
    return store.Root(file)?.[source.rowsKey];
}

// A row's words: its own label and note, or those in a named block of the file (stat rows).
function wordsOf(root, source, id)
{
    const labels = source.labels ?? {};
    const holder = labels.block
        ? root?.[labels.block]
        : root?.[source.rowsKey];
    const entry = holder?.[id];

    return {
        label: entry?.[labels.labelKey] ?? id,
        note: entry?.[labels.noteKey] ?? '',
    };
}

function withoutFeatureHidden(ids, kind)
{
    const hidden = OpenProjectFeatureHidden(kind);

    return ids.filter((id) => !hidden.has(id));
}

/**
 * The active and addable ids of one list.
 * @param {object} store The content store.
 * @param {string} file The list's file in the project.
 * @param {string} kind The list's kind in offFeatureFilter.json.
 * @returns {{active: string[], addable: string[], words: object}} The ids to show and to offer,
 *   and each id's label and note.
 */
export function OptionListState(store, file, kind)
{
    const source = OptionListSource(kind);
    const rows = rowsOf(store, source, file);
    const active = withoutFeatureHidden(ActiveRowIds(rows, source.flag), kind);
    const addable = withoutFeatureHidden(InactiveRowIds(rows, source.flag), kind);
    const root = store.Root(file);

    return {
        active,
        addable,
        words: Object.fromEntries([...active, ...addable].map((id) => [id, wordsOf(root, source, id)])),
    };
}

/**
 * Turns one row on or off and marks the file changed. Nothing else in the row moves.
 * @param {object} store The content store.
 * @param {string} file The list's file in the project.
 * @param {string} kind The list's kind in offFeatureFilter.json.
 * @param {string} id The row to switch.
 * @param {boolean} active The new state.
 * @returns {boolean} True when the row was set.
 */
export function SetOptionActive(store, file, kind, id, active)
{
    const source = OptionListSource(kind);
    const isSet = SetRowActive(rowsOf(store, source, file), id, active, source.flag);
    if (isSet)
    {
        store.MarkChanged(file);
    }

    return isSet;
}
