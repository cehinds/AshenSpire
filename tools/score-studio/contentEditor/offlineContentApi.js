// The Game rules files without the editor server (the web Studio): files are read over plain
// fetch from the site, and edits are kept in the workspace draft, which projects store.
// Same methods as ContentApi, so the sections cannot tell the two apart.
import { ContentApi } from './contentApi.js';
import { ConflictChoice } from './conflictDialog.js';

const REPO_ROOT_FROM_HERE = '../../../';
const JSON_SUFFIX = '.json';
const NOT_FOUND = 404;

export class OfflineContentApi extends ContentApi
{
    /** `drafts` is { Read(path), Write(path, text), Has(path) }, kept in the workspace. */
    constructor(
        apiConfig,
        drafts,
    )
    {
        super(apiConfig);
        this.drafts = drafts;
        this.offlineMessages = apiConfig.offline.messages;
        this.isOffline = true;
    }

    async ReadFile(path)
    {
        if (this.drafts.Has(path))
        {
            return this.drafts.Read(path);
        }
        const response = await fetch(new URL(`${REPO_ROOT_FROM_HERE}${path}`, import.meta.url))
            .catch(() => null);
        if (!response?.ok)
        {
            const status = response?.status ?? NOT_FOUND;
            throw new Error(this.fill(this.offlineMessages.notPublished, { path, status }));
        }
        return response.text();
    }

    async SaveFile(
        path,
        text,
        baseText,
    )
    {
        if (path.endsWith(JSON_SUFFIX))
        {
            this.assertJson(text);
        }
        this.drafts.Write(path, text, baseText);
        return { ok: true };
    }

    assertJson(text)
    {
        try
        {
            JSON.parse(text);
        }
        catch (error)
        {
            throw new Error(this.fill(this.offlineMessages.notJson, { error: error.message }));
        }
    }

    fill(template, values)
    {
        return Object.entries(values).reduce(
            (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
            template,
        );
    }

    // A folder cannot be listed over plain fetch; its section shows no files.
    async ListFolder()
    {
        return [];
    }

    async WhereUsed()
    {
        return [];
    }

    async ReadStringUsage()
    {
        return { ids: {} };
    }

    async ListChanges()
    {
        return {
            base: '',
            files: [],
        };
    }

    // Ship and Check run scripts on the computer; the reason shows on their disabled buttons.
    StartShip()
    {
        return Promise.reject(new Error(this.offlineMessages.needsServer));
    }

    ShipStatus()
    {
        return Promise.reject(new Error(this.offlineMessages.needsServer));
    }

    RunCheck()
    {
        return Promise.reject(new Error(this.offlineMessages.needsServer));
    }
}

// With the editor server running, files drafted offline show first and Save writes them to the
// game, then drops the draft.
export class DraftedContentApi extends ContentApi
{
    // `askConflict(path)` resolves to a ConflictChoice when a drafted file changed in the game.
    constructor(
        apiConfig,
        drafts,
        askConflict = async () => ConflictChoice.cancel,
    )
    {
        super(apiConfig);
        this.drafts = drafts;
        this.askConflict = askConflict;
    }

    async ReadFile(path)
    {
        return this.drafts.Has(path)
            ? this.drafts.Read(path)
            : super.ReadFile(path);
    }

    /** Revert discards an adopted workspace draft only after the canonical file was read. */
    async RevertFile(path)
    {
        const text = await super.ReadFile(path);
        this.drafts.Remove(path);
        return text;
    }

    /** Adopted drafts compare against their canonical base, not against themselves. */
    SavedText(path)
    {
        return this.drafts.Has(path) ? this.drafts.Base?.(path) : undefined;
    }

    async SaveFile(
        path,
        text,
        baseText,
        create = false,
    )
    {
        // A drafted file is checked against the disk text the draft was taken from, so a file
        // changed since then conflicts as usual; other files keep the store's own base.
        const isDrafted = this.drafts.Has(path);
        const base = isDrafted
            ? this.drafts.Base(path)
            : undefined;
        try
        {
            const result = await super.SaveFile(
                path,
                text,
                base ?? baseText,
                create,
            );
            this.drafts.Remove(path);
            return result;
        }
        catch (error)
        {
            if (!isDrafted || !error.stale)
            {
                throw error;
            }
            return this.ResolveConflict(
                path,
                text,
                error,
            );
        }
    }

    // Keep mine overwrites on purpose and asks again if the file changes once more; use the
    // game's drops the draft and rereads the disk; cancel leaves the draft marked changed.
    async ResolveConflict(
        path,
        text,
        error,
    )
    {
        let choice = await this.askConflict(path);
        while (choice === ConflictChoice.keep)
        {
            const onDisk = await super.ReadFile(path);
            try
            {
                const result = await super.SaveFile(
                    path,
                    text,
                    onDisk,
                );
                this.drafts.Remove(path);
                return result;
            }
            catch (retryError)
            {
                if (!retryError.stale)
                {
                    throw retryError;
                }
                choice = await this.askConflict(path);
            }
        }
        if (choice === ConflictChoice.useGame)
        {
            this.drafts.Remove(path);
            throw error;
        }
        const kept = new Error(error.message);
        kept.keepsDraft = true;
        throw kept;
    }
}

/** The server API when /__content/ answers, else the offline one over the workspace drafts. */
export async function OpenContentApi(apiConfig, drafts, askConflict)
{
    const server = new ContentApi(apiConfig);
    if (!drafts)
    {
        return server;
    }
    try
    {
        await server.ListFolder(apiConfig.offline.probeFolder);
        return drafts.Paths().length
            ? new DraftedContentApi(apiConfig, drafts, askConflict)
            : server;
    }
    catch
    {
        return new OfflineContentApi(apiConfig, drafts);
    }
}
