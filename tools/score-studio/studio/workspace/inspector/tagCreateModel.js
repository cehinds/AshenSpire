// The Create tag dialog's model: the dialog's values become a Master tags entry, and the entry
// is added to the open Master tags file. No DOM, so a node test loads it.
import { FillTemplate } from '../../../../../engine/foundation/textTemplate.js';
import tagCreate from '../config/tagCreate.json' with { type: 'json' };
import masterTags from '../../../contentEditor/customTags.json' with { type: 'json' };
import masterTagsSection from '../../../contentEditor/sections/customTags.json'
    with { type: 'json' };

const { idPrefixes, text: masterWords, save } = masterTags;
const IDLE = '';
const BLANKS = new RegExp(tagCreate.idBlanks, tagCreate.idBlanksFlags);
const NONE = 0;
const FIRST = 0;

/** The Master tags file and section the dialog writes to. */
export const MasterTagsTarget = Object.freeze({
    file: masterTagsSection.file,
    sectionId: masterTagsSection.id,
    eventName: masterTags.eventName,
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

/** The Master tags entry the values describe; empty optional keys stay out. */
export function MasterTagFrom(values)
{
    const id = FullTagId(values);
    const entry = {
        id,
        name: String(values.name ?? IDLE).trim() || String(values.id).trim(),
        blurb: String(values.blurb ?? IDLE).trim(),
        ...structuredClone(tagCreate.entry),
    };
    save.dropWhenEmpty
        .filter((key) => entry[key] === IDLE || entry[key]?.length === NONE)
        .forEach((key) => delete entry[key]);
    return entry;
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

/** Adds the entry to the Master tags file the store holds; returns the file's value. */
export async function AddMasterTag(store, entry)
{
    const root = await store.Load(MasterTagsTarget.file);
    root.tags = Array.isArray(root.tags)
        ? root.tags
        : [];
    root.disabledTags = Array.isArray(root.disabledTags)
        ? root.disabledTags
        : [];
    root.tags.push(entry);
    store.MarkChanged(MasterTagsTarget.file);
    return root;
}
