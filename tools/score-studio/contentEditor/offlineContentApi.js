// The Game rules files without the editor server (the web Studio): files are read over plain
// fetch from the site, and edits are kept in the workspace draft, which projects store.
// Same methods as ContentApi, so the sections cannot tell the two apart.
import { ContentApi } from './contentApi.js';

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
    constructor(
        apiConfig,
        drafts,
    )
    {
        super(apiConfig);
        this.drafts = drafts;
    }

    async ReadFile(path)
    {
        return this.drafts.Has(path)
            ? this.drafts.Read(path)
            : super.ReadFile(path);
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
        const draftBase = this.drafts.Has(path)
            ? this.drafts.Base(path)
            : undefined;
        const result = await super.SaveFile(
            path,
            text,
            draftBase ?? baseText,
            create,
        );
        this.drafts.Remove(path);
        return result;
    }
}

/** The server API when /__content/ answers, else the offline one over the workspace drafts. */
export async function OpenContentApi(apiConfig, drafts)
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
            ? new DraftedContentApi(apiConfig, drafts)
            : server;
    }
    catch
    {
        return new OfflineContentApi(apiConfig, drafts);
    }
}
