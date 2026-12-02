// Adds a new templated entry to a section: onto the array of an array file, or as a new file in
// a folder section. It only changes the open store; Save writes it like any other edit.
import { GetFieldValue } from './fieldPaths.js';

const FOLDER_SEPARATOR = '/';

// The list key a new id gets: the id itself in an array file, its file name in a folder.
function entryKey(section, id, extension)
{
    return section.folder
        ? `${id}${extension}`
        : id;
}

function addToArrayFile(section, store, value)
{
    const group = section.entries.find((candidate) => candidate.each !== undefined);
    const items = GetFieldValue(store.Root(section.file), group.each);
    items.push(value);
    store.MarkChanged(section.file);
}

function addToFolder(section, store, value, key)
{
    store.CreateFile(`${section.folder}${FOLDER_SEPARATOR}${key}`, value);
}

// { problem } when the id is empty or taken, else { key } of the entry it added.
export function CreateFromTemplate({
    section,
    store,
    templates,
    entries,
    templateId,
    id,
    extension,
    value = null,
})
{
    const trimmed = String(id ?? '').trim();
    const key = entryKey(section, trimmed, extension);
    const taken = entries.map((entry) => entry.key);
    const problem = templates.NewIdProblem(trimmed, key, taken);
    if (problem)
    {
        return { problem };
    }
    const add = section.folder
        ? addToFolder
        : addToArrayFile;
    const created = value
        ? { ...structuredClone(value), [templates.keyField]: trimmed }
        : templates.NewEntry(trimmed, templateId);
    add(section, store, created, key);
    return { key };
}
