// The Create tag dialog's model: the dialog's values become a row of the tag tree (nodes.csv, the
// one tag list the Tags section edits), added to the open file. No DOM, so a node test loads it.
import { FillTemplate } from '../../../../../engine/foundation/textTemplate.js';
import tagCreate from '../config/tagCreate.json' with { type: 'json' };
import masterTags from '../../../contentEditor/customTags.json' with { type: 'json' };
import tagTreeSection from '../../../contentEditor/sections/tags.json' with { type: 'json' };
import nodeColumns from '../../draftTagNodes.json' with { type: 'json' };
import { InsertCsvRow } from '../../../contentEditor/csvRecords.js';
import { ActiveCustomTags } from '../../../../../src/model/customTags.js';

const { idPrefixes, text: masterWords } = masterTags;
const { columns } = nodeColumns;
const IDLE = '';
const BLANKS = new RegExp(tagCreate.idBlanks, tagCreate.idBlanksFlags);
const NONE = 0;
const FIRST = 0;

/** The tag tree file and section the dialog writes to. */
export const TagTreeTarget = Object.freeze({
    file: tagTreeSection.file,
    sectionId: tagTreeSection.id,
});

/** The category choices, each { value, label }, as the Master tags dialog lists them. */
export function GroupChoices()
{
    return idPrefixes.map((choice) => (
        {
            value: choice.value,
            label: choice.label,
        }
    ));
}

/** The dialog's first values: the category the typed text already carries, and the rest. */
export function InitialValues(typedText)
{
    const typed = String(typedText ?? IDLE).trim();
    const owner = idPrefixes
        .filter((choice) => choice.value.length > NONE && typed.startsWith(choice.value))
        .sort((first, second) => second.value.length - first.value.length)[FIRST];
    const group = owner
        ? owner.value
        : tagCreate.defaultGroup;
    return {
        group,
        id: typed.slice(group.length),
        name: IDLE,
        blurb: IDLE,
        weight: String(tagCreate.defaultWeight),
    };
}

/** The tag id the values make: the category prefix, then the id with its blanks removed. */
export function FullTagId(values)
{
    return `${values.group}${String(values.id ?? IDLE).replace(BLANKS, IDLE)}`;
}

/**
 * The tag tree row the values describe. A category with its own root files the tag under it; the
 * rest take the parent node and chip Studio-made tags wear (the custom tags config).
 */
export function TagNodeFrom(values)
{
    const id = FullTagId(values);
    const { parentNode, chip } = ActiveCustomTags();
    return {
        [columns.id]: id,
        [columns.parent]: tagCreate.groupParents[values.group] ?? parentNode,
        [columns.label]: String(values.name ?? IDLE).trim() || String(values.id).trim(),
        [columns.color]: chip?.color ?? IDLE,
        [columns.glyph]: chip?.glyph ?? IDLE,
        [columns.blurb]: String(values.blurb ?? IDLE).trim(),
    };
}

/** The words for what is wrong with the values, or an empty string when they can be saved. */
export function TagProblem(values, existingIds)
{
    if (!String(values.id ?? IDLE).replace(BLANKS, IDLE))
    {
        return masterWords.errorEmptyId;
    }
    const id = FullTagId(values);
    return existingIds.includes(id)
        ? FillTemplate(masterWords.errorDuplicateId, { id })
        : IDLE;
}

/** The weight typed in the dialog as a number; blank or not a number is the default weight. */
export function WeightOf(values)
{
    const typed = Number(values[tagCreate.weightRowKey]);
    return Number.isFinite(typed)
        ? typed
        : tagCreate.defaultWeight;
}

/** Adds the row to the tag tree file the store holds; returns the file's table. */
export async function AddTagNode(store, record)
{
    const table = await store.Load(TagTreeTarget.file);
    InsertCsvRow(
        table,
        record,
        undefined,
    );
    store.MarkChanged(TagTreeTarget.file);
    return table;
}
