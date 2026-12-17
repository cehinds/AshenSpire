// The project store: create, list, read, save and import projects over one backend.
// Ids come from names and never collide, so a project can be renamed or imported safely.
import {
    BuildProjectRecord,
    DefaultProjectId,
    DefaultProjectRecord,
    ParseProjectRecord,
    ProjectIdFromName,
    ProjectSummary,
} from './projectFormat.js';
import { StudioText } from '../studioText.js';

function isoNow()
{
    return new Date().toISOString();
}

function newestFirst(first, second)
{
    if (first.isDefault !== second.isDefault)
    {
        return first.isDefault
            ? -1
            : 1;
    }
    return String(second.savedAt ?? '').localeCompare(String(first.savedAt ?? ''));
}

export class ProjectStore
{
    #backend;
    #now;

    constructor({ backend, now = isoNow })
    {
        this.#backend = backend;
        this.#now = now;
    }

    get kind()
    {
        return this.#backend.kind;
    }

    /** Summaries, the default project first, then the newest saved. */
    async List()
    {
        const summaries = await this.#backend.list();
        const hasDefault = summaries.some((summary) => summary.id === DefaultProjectId);
        const all = hasDefault
            ? summaries
            : [
                ProjectSummary(DefaultProjectRecord()),
                ...summaries,
            ];
        return [...all].sort(newestFirst);
    }

    /** The stored record, the default project's own record before it is saved, or null. */
    async Read(id)
    {
        const record = await this.#backend.read(id);
        if (record)
        {
            return ParseProjectRecord(record);
        }
        return id === DefaultProjectId
            ? DefaultProjectRecord()
            : null;
    }

    /** Stores the record with a fresh save time and returns it as stored. */
    async Save(record)
    {
        const checked = ParseProjectRecord(record);
        const now = this.#now();
        const stored = {
            ...checked,
            createdAt: checked.createdAt ?? now,
            savedAt: now,
        };
        await this.#backend.write(stored);
        return stored;
    }

    /** A new project under a fresh id taken from its name. */
    async Create({
        name,
        snapshot = null,
        workingContext = null,
    })
    {
        const taken = (await this.List()).map((summary) => summary.id);
        const id = ProjectIdFromName(
            name,
            taken,
        );
        const record = BuildProjectRecord({
            id,
            name,
            snapshot,
            workingContext,
        });
        return this.Save(record);
    }

    /** Stores a project file's record under an id it does not share with any stored project. */
    async Import(rawTextOrObject)
    {
        const parsed = ParseProjectRecord(rawTextOrObject);
        const taken = (await this.List()).map((summary) => summary.id);
        const keepsId = !taken.includes(parsed.id);
        const id = keepsId
            ? parsed.id
            : ProjectIdFromName(
                parsed.name,
                taken,
            );
        return this.Save({
            ...parsed,
            id,
        });
    }

    /** Renames an existing non-default project and saves it. */
    async Rename(id, nextName)
    {
        if (id === DefaultProjectId)
        {
            throw new Error(StudioText('projects.error.cannotRenameDefault'));
        }
        const trimmed = String(nextName ?? '').trim();
        if (!trimmed)
        {
            throw new Error(StudioText('projects.error.emptyName'));
        }
        const record = await this.Read(id);
        if (!record)
        {
            throw new Error(StudioText('projects.error.notFound', { id }));
        }
        return this.Save({
            ...record,
            name: trimmed,
        });
    }

    /** Deletes a non-default project from storage. */
    async Remove(id)
    {
        if (id === DefaultProjectId)
        {
            throw new Error(StudioText('projects.error.cannotDeleteDefault'));
        }
        await this.#backend.remove(id);
    }
}
