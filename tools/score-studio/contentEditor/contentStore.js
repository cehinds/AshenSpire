// The game files the editor has open, one OpenFileStore each; sections only read from them.
import { OpenFileStore } from './openFileStore.js';

const FOLDER_SEPARATOR = '/';
const KEY_JOIN = '|';

// A file opened through a named codec is its own open file, apart from its plain JSON view.
function storeKey(path, codecConfig)
{
    return codecConfig
        ? [
            path,
            JSON.stringify(codecConfig),
        ].join(KEY_JOIN)
        : path;
}

export class ContentStore
{
    /** `api` is a ContentApi; `indent` is the files' JSON indent; `onChange` runs after edits. */
    constructor(
        api,
        indent,
        onChange,
    )
    {
        this.api = api;
        this.indent = indent;
        this.onChange = onChange;
        this.files = new Map();
    }

    // One open file per path and codec; `codecConfig` is a section's named codec.
    File(path, codecConfig = null)
    {
        const key = storeKey(path, codecConfig);
        if (!this.files.has(key))
        {
            this.files.set(
                key,
                new OpenFileStore(
                    path,
                    this.api,
                    this.indent,
                    this.onChange,
                    codecConfig,
                ),
            );
        }
        return this.files.get(key);
    }

    Load(path, codecConfig = null)
    {
        return this.File(path, codecConfig).Load();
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
        return this.PlainFiles()
            .filter((file) => file.isNew && file.path.startsWith(prefix))
            .map((file) => file.path.slice(prefix.length))
            .filter((name) => !name.includes(FOLDER_SEPARATOR));
    }

    // The paths of the files in `folder`, on disk or new and not saved yet, in name order.
    async FolderFiles(folder)
    {
        const listed = await this.api.ListFolder(folder);
        const names = new Set([
            ...listed,
            ...this.NewNamesIn(folder),
        ]);
        return [...names].sort().map((name) => `${folder}${FOLDER_SEPARATOR}${name}`);
    }

    MarkChanged(path, codecConfig = null)
    {
        this.files.get(storeKey(path, codecConfig)).MarkChanged();
    }

    // Files opened as plain JSON (or CSV), the views folder lists and options read.
    PlainFiles()
    {
        return this.LoadedFiles().filter((file) => this.files.get(file.path) === file);
    }

    LoadedFiles()
    {
        return [...this.files.values()].filter((file) => file.loaded);
    }

    // The values of the open files directly inside `folder`, in path order.
    FolderValues(folder)
    {
        const start = `${folder}${FOLDER_SEPARATOR}`;
        return this.PlainFiles()
            .filter((file) => file.path.startsWith(start))
            .sort((first, second) => first.path.localeCompare(second.path))
            .map((file) => file.value);
    }

    DirtyPaths()
    {
        const paths = this.LoadedFiles()
            .filter((file) => file.dirty)
            .map((file) => file.path);
        return [...new Set(paths)];
    }

    /** Saves every changed file through its queue: { saved, refused } with plain messages. */
    async SaveAll()
    {
        const files = this.LoadedFiles().filter((file) => file.dirty);
        const results = await Promise.all(files.map((file) => file.Save()));
        return {
            saved: files.filter((file, index) => results[index].saved).map((file) => file.path),
            refused: results.map((result) => result.refused).filter(Boolean),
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
        for (const [key, file] of this.files)
        {
            if (file.isNew && file.dirty)
            {
                this.files.delete(key);
            }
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
