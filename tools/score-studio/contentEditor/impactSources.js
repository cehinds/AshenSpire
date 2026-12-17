import { LimitConcurrency } from './limitConcurrency.js';

// The files the Balance impact panel scores, each subject's file or folder loaded once.
// It hands out saved and unsaved snapshots keyed by subject id.
export class ImpactSources
{
    // `store` is the editor's ContentStore; `subjects` come from balanceImpact.json.
    constructor(store, subjects)
    {
        this.store = store;
        this.subjects = subjects;
        this.loading = null;
        this.paths = new Map();
    }

    async SubjectPaths(subject)
    {
        if (subject.file)
        {
            return [subject.file];
        }
        return this.store.FolderFiles(subject.folder);
    }

    async LoadAll()
    {
        const listed = await Promise.all(this.subjects.map((subject) => this.SubjectPaths(subject)));
        await this.store.api.PrimeFiles?.(listed.flat());
        for (const [index, subject] of this.subjects.entries())
        {
            const paths = listed[index];
            const limited = LimitConcurrency();
            await Promise.all(paths.map((path) => limited(() => this.store.Load(path))));
            this.paths.set(subject.id, paths);
        }
    }

    // Shares one load; a failed load clears itself so the next change retries.
    Ready()
    {
        this.loading ??= this.LoadAll().catch((error) =>
        {
            this.loading = null;
            throw error;
        });
        return this.loading;
    }

    AllPaths()
    {
        return [...this.paths.values()].flat();
    }

    HasChanges()
    {
        return this.AllPaths().some((path) => this.store.File(path).dirty);
    }

    SubjectValue(subject, readFile)
    {
        const values = this.paths.get(subject.id).map((path) => readFile(this.store.File(path)));
        return subject.file
            ? values[0]
            : values;
    }

    // { before, after }: saved and unsaved entries per subject id.
    Snapshot()
    {
        const before = {};
        const after = {};
        for (const subject of this.subjects)
        {
            before[subject.id] = this.SubjectValue(subject, (file) =>
            {
                return file.dirty
                    ? file.SavedValue()
                    : file.value;
            });
            after[subject.id] = this.SubjectValue(subject, (file) => file.value);
        }
        return {
            before,
            after,
        };
    }
}
