// One open game file owns all its state: the base text from disk, the live value, what was saved,
// one shared read, an edit revision so late reads never replace newer edits, and a queue of saves.
import { CodecFor } from './fileCodecs.js';

export class OpenFileStore
{
    /** `api` is a ContentApi; `indent` is the JSON indent; `onChange` runs after any change. */
    constructor(
        path,
        api,
        indent,
        onChange,
    )
    {
        this.path = path;
        this.api = api;
        this.indent = indent;
        this.onChange = onChange;
        this.codec = CodecFor(path);
        this.loaded = false;
        this.read = null;
        this.editRevision = 0;
        this.saving = Promise.resolve();
    }

    /** The live value; callers share one read, and a late read never replaces an open file. */
    Load()
    {
        if (this.loaded)
        {
            return Promise.resolve(this.value);
        }
        this.read ??= this.api.ReadFile(this.path).then((text) =>
        {
            if (!this.loaded)
            {
                this.Reset(text);
            }
            return this.value;
        }).finally(() =>
        {
            this.read = null;
        });
        return this.read;
    }

    /** Parses before committing, so a malformed file stays unloaded and the next Load retries. */
    Reset(text)
    {
        const value = this.codec.Parse(text);
        const saved = this.codec.Parse(this.api.SavedText?.(this.path) ?? text);
        this.loaded = true;
        this.text = text;
        this.value = value;
        this.savedShape = JSON.stringify(saved);
        this.Refresh();
    }

    // A file not on disk yet: its first Save creates it, and then it is a normal file.
    StartNew(value)
    {
        this.loaded = true;
        this.isNew = true;
        this.text = null;
        this.value = value;
        this.savedShape = null;
        this.MarkChanged();
    }

    Refresh()
    {
        this.dirty = JSON.stringify(this.value) !== this.savedShape;
    }

    /** Records a local edit; any read that started before it will not be applied. */
    MarkChanged()
    {
        this.editRevision += 1;
        this.Refresh();
        this.onChange();
    }

    // A fresh copy of the value as last read or saved, before any unsaved edit.
    SavedValue()
    {
        return JSON.parse(this.savedShape);
    }

    SetValue(value)
    {
        this.value = value;
        this.MarkChanged();
    }

    /** Applies `text` read from disk only if nothing was edited since `revision` was taken. */
    ApplyRead(
        text,
        revision,
        onlyWhenChanged = true,
    )
    {
        const unchanged = onlyWhenChanged && text === this.text;
        if (this.editRevision !== revision || unchanged)
        {
            return false;
        }
        this.Reset(text);
        this.onChange();
        return true;
    }

    /** Rereads a file with no unsaved edits; returns true when its text changed on disk. */
    async ReloadIfClean()
    {
        if (this.dirty)
        {
            return false;
        }
        const revision = this.editRevision;
        return this.ApplyRead(await this.api.ReadFile(this.path), revision);
    }

    /** Drops unsaved edits, unless more were typed while the file was being read. */
    async Revert()
    {
        const revision = this.editRevision;
        return this.ApplyRead(
            await (this.api.RevertFile?.(this.path) ?? this.api.ReadFile(this.path)),
            revision,
            false,
        );
    }

    /** Queues a save; each runs after the previous one and sends the newest value and base text. */
    Save()
    {
        const run = this.saving.then(() => this.SaveNow());
        this.saving = run.catch(() =>
        {});
        return run;
    }

    /** Saves a selected entry over the latest saved baseline, leaving other live drafts alone. */
    SaveSnapshot(snapshot)
    {
        const run = this.saving.then(() => this.SaveNow(snapshot(this.SavedValue())));
        this.saving = run.catch(() =>
        {});
        return run;
    }

    // A stale save rereads the file; a refused create keeps the new file unsaved, with nothing
    // of ours on disk to reread.
    async Refused(
        error,
        creating,
        revision,
    )
    {
        if (error.keepsDraft)
        {
            return { saved: false, refused: error.message };
        }
        if (!error.stale)
        {
            throw error;
        }
        if (!creating)
        {
            this.ApplyRead(
                await this.api.ReadFile(this.path),
                revision,
                false,
            );
        }
        return { saved: false, refused: error.message };
    }

    // Wraps the write so a refusal comes back as a value, not a throw.
    async TryWrite(text, creating)
    {
        try
        {
            const result = await this.api.SaveFile(
                this.path,
                text,
                this.text,
                creating,
            );
            return { result };
        }
        catch (error)
        {
            return { error };
        }
    }

    /** { saved, refused, rebuildError }: refused holds the server's words when the file changed. */
    async SaveNow(value = this.value)
    {
        const shape = JSON.stringify(value);
        if (shape === this.savedShape)
        {
            return { saved: false, refused: null };
        }
        const revision = this.editRevision;
        const text = this.codec.Format(
            this.text,
            value,
            this.indent,
        );
        const creating = Boolean(this.isNew);
        const attempt = await this.TryWrite(text, creating);
        if (attempt.error)
        {
            if (value !== this.value && attempt.error.stale)
            {
                return { saved: false, refused: attempt.error.message };
            }
            return this.Refused(
                attempt.error,
                creating,
                revision,
            );
        }
        const saveResult = attempt.result;
        this.isNew = false;
        this.text = text;
        this.savedShape = shape;
        this.Refresh();
        this.onChange();
        // The file is saved even when the game's generated copy could not be rebuilt.
        return {
            saved: true,
            refused: null,
            rebuildError: saveResult?.rebuildError ?? null,
        };
    }
}
