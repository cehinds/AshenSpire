// Adds a new templated entry to a section: onto the array of an array file, or as a new file in
// a folder section. It only changes the open store; Save writes it like any other edit.
import { GetFieldValue } from './fieldPaths.js';
import { IsCsvPath } from './fileCodecs.js';
import { InsertCsvRow } from './csvRecords.js';

const FOLDER_SEPARATOR = '/';
const NO_PREFIX = '';

// The list key a new id gets: the id itself in an array file, its file name in a folder.
function entryKey(section, id, extension)
{
    return section.folder
        ? `${id}${extension}`
        : id;
}

function addToArrayFile(section, store, value, key)
{
    const group = section.entries.find((candidate) => candidate.each !== undefined);
    if (IsCsvPath(section.file))
    {
        InsertCsvRow(
            store.Root(section.file),
            value,
            group.whereIn,
        );
        store.MarkChanged(section.file);
        return;
    }
    const items = GetFieldValue(store.Root(section.file), group.each);
    if (Array.isArray(items))
    {
        items.push(value);
    }
    else
    {
        items[key] = value;
    }
    store.MarkChanged(section.file);
}

function addToFolder(section, store, value, key)
{
    store.CreateFile(`${section.folder}${FOLDER_SEPARATOR}${key}`, value);
}

// { problem } when the id is empty or taken, else the { key, id } of the entry it added.
// A section's `idPrefix` starts every new id, so a new school typed "storm" is "school:storm".
export function CreateFromTemplate({
    section,
    store,
    templates,
    entries,
    templateId,
    id,
    extension,
})
{
    const typed = String(id ?? '').trim();
    const newId = typed
        ? `${section.idPrefix ?? NO_PREFIX}${typed}`
        : typed;
    const key = entryKey(section, newId, extension);
    const taken = entries.map((entry) => entry.key);
    const problem = templates.NewIdProblem(newId, key, taken);
    if (problem)
    {
        return { problem };
    }
    const add = section.folder
        ? addToFolder
        : addToArrayFile;
    add(section, store, templates.NewEntry(newId, templateId), key);
    return {
        key,
        id: newId,
    };
}
