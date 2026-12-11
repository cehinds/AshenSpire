// The game files the editor has open, one OpenFileStore each; sections only read from them.
import { OpenFileStore } from './openFileStore.js';
import { MatchesFilter } from './entryFilter.js';
import { LoadEntryTemplates } from './entryTemplates.js';

const FOLDER_SEPARATOR = '/';

export class ContentStore
{
    /** `api` is a ContentApi; `indent` is the files' JSON indent; `onChange` runs after edits. */
    constructor(
        api,
        indent,
        onChange,
        folderFilters = {},
        templateSource = null,
    )
    {
        this.folderFilters = folderFilters;
        this.templateSource = templateSource;
        this.filterTemplates = new Map();
        this.api = api;
        this.indent = indent;
        this.onChange = onChange;
        this.files = new Map();
    }

    File(path)
    {
        if (!this.files.has(path))
        {
            this.files.set(
                path,
                new OpenFileStore(
                    path,
                    this.api,
                    this.indent,
                    this.onChange,
                ),
            );
        }
        return this.files.get(path);
    }

    Load(path)
    {
        return this.File(path).Load();
    }

    Root(path)
    {
        return this.files.get(path).value;
    }

    /** Replaces a whole file's value, as a top-level JSON edit does. */
    SetRoot(path, value)
    {
        this.files.get(path).SetValue(value);
    }

    // A new file that Save will create; it counts as unsaved until then.
    CreateFile(path, value)
    {
        this.File(path).StartNew(value);
    }

    // The names of new, not yet saved files directly inside `folder`.
    NewNamesIn(folder)
    {
        const prefix = `${folder}${FOLDER_SEPARATOR}`;
        return this.LoadedFiles()
            .filter((file) => file.isNew && file.path.startsWith(prefix))
            .map((file) => file.path.slice(prefix.length))
            .filter((name) => !name.includes(FOLDER_SEPARATOR));
    }

    // The paths of the files in `folder`, on disk or new and not saved yet, in name order.
    // A folder with a filter in the editor config lists only the files that pass it.
    async FolderFiles(folder, sectionFilter = null)
    {
        const listed = await this.api.ListFolder(folder);
        await this.api.PrimeFolder?.(folder);
        const names = new Set([
            ...listed,
            ...this.NewNamesIn(folder),
        ]);
        const paths = [...names].sort().map((name) => `${folder}${FOLDER_SEPARATOR}${name}`);
        const filter = sectionFilter || this.folderFilters?.[folder];
        if (!filter)
        {
            return paths;
        }
        await Promise.all(paths.map((path) => this.Load(path)));
        await this.LoadFilterTemplates(folder, filter);
        return paths.filter((path) =>
            this.PassesFilter(
                folder,
                path,
                this.Root(path),
                sectionFilter,
            )
        );
    }

    // A filter that names a templates kind reads each sheet resolved over its template, since a
    // sheet may inherit the filtered field. Loaded once per folder.
    async LoadFilterTemplates(folder, filter)
    {
        if (!filter.templates || this.filterTemplates.has(folder))
        {
            return;
        }
        const templates = await LoadEntryTemplates(
            { templates: filter.templates },
            this.templateSource,
            this,
        );
        this.filterTemplates.set(folder, templates);
    }

    // True when the file's value, resolved over its template, passes the folder's filter.
    PassesFilter(
        folder,
        path,
        value,
        sectionFilter = null,
    )
    {
        const filter = sectionFilter || this.folderFilters?.[folder];
        const templates = filter?.templates
            ? this.filterTemplates.get(folder)
            : null;
        const resolved = templates
            ? templates.ResolvedValue(value, path)
            : value;
        return MatchesFilter(resolved, filter);
    }

    MarkChanged(path)
    {
        this.files.get(path).MarkChanged();
    }

    LoadedFiles()
    {
        return [...this.files.values()].filter((file) => file.loaded);
    }

    // The values of the open files directly inside `folder` that pass its filter, in path order.
    FolderValues(folder)
    {
        const start = `${folder}${FOLDER_SEPARATOR}`;
        const filter = this.folderFilters?.[folder];
        return this.LoadedFiles()
            .filter((file) => file.path.startsWith(start))
            .filter((file) =>
                !filter || this.PassesFilter(
                    folder,
                    file.path,
                    file.value,
                )
            )
            .sort((first, second) => first.path.localeCompare(second.path))
            .map((file) => file.value);
    }

    DirtyPaths()
    {
        return this.LoadedFiles()
            .filter((file) => file.dirty)
            .map((file) => file.path);
    }

    /** Saves every changed file through its queue: { saved, refused } with plain messages. */
    async SaveAll()
    {
        const files = this.LoadedFiles().filter((file) => file.dirty);
        const results = await Promise.all(files.map((file) => file.Save()));
        return {
            saved: files.filter((file, index) => results[index].saved).map((file) => file.path),
            refused: results.map((result) => result.refused).filter(Boolean),
            rebuildErrors: results.map((result) => result.rebuildError).filter(Boolean),
        };
    }

    /** Rereads open files without unsaved edits; returns the paths whose text changed. */
    async ReloadClean()
    {
        const files = this.LoadedFiles();
        const changed = await Promise.all(files.map((file) => file.ReloadIfClean()));
        return files.filter((file, index) => changed[index]).map((file) => file.path);
    }

    /** Reloads every changed file from disk, dropping its unsaved edits. */
    async RevertAll()
    {
        const files = this.LoadedFiles().filter((file) => file.dirty);
        const onDisk = files.filter((file) => !file.isNew);
        for (const file of files.filter((candidate) => candidate.isNew))
        {
            this.files.delete(file.path);
        }
        await Promise.all(onDisk.map((file) => file.Revert()));
        this.onChange();
        return files.map((file) => file.path);
    }

    /** A short name for a repo path, for status lines. */
    static ShortName(path)
    {
        return path.split(FOLDER_SEPARATOR).pop();
    }
}
