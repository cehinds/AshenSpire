// The Game rules files without the editor server (the web Studio): files are read over plain
// fetch from the site, and edits are kept in the workspace draft, which projects store.
// Same methods as ContentApi, so the sections cannot tell the two apart.
import { ContentApi } from './contentApi.js';
import { ConflictChoice } from './conflictDialog.js';
import { WithDraftedNames } from './draftedFolder.js';
import { ReadDraftedText } from './draftedText.js';
import { ParseKeyedPath, ReadKeyText } from './keyedPath.js';
import { KeyedPathOf, LoadSettingsMap } from './settingsAlias.js';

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

    // The web Studio has no editor server to bundle a folder; its files read one by one.
    async PrimeFolder()
    {
    }

    async PrimeFiles()
    {
    }

    // Without the editor server there is no owner check to ask.
    async ValidateFile()
    {
        return [];
    }

    // An old balance path means the keyed path its value lives at now.
    async keyed(path)
    {
        return KeyedPathOf(path, await LoadSettingsMap());
    }

    async ReadFile(oldPath)
    {
        const path = await this.keyed(oldPath);
        if (this.drafts.Has(path))
        {
            return ReadDraftedText(
                this.drafts,
                path,
                () => this.fetchGameText(path),
            );
        }
        return this.fetchGameText(path);
    }

    async fetchGameText(path)
    {
        const target = ParseKeyedPath(path);
        const response = await fetch(
            new URL(`${REPO_ROOT_FROM_HERE}${target.file}`, import.meta.url),
        ).catch(() => null);
        if (!response?.ok)
        {
            const status = response?.status ?? NOT_FOUND;
            throw new Error(this.fill(this.offlineMessages.notPublished, { path, status }));
        }
        const text = await response.text();
        return target.key === undefined
            ? text
            : ReadKeyText(text, target);
    }

    async SaveFile(
        oldPath,
        text,
        baseText,
    )
    {
        const path = await this.keyed(oldPath);
        if (ParseKeyedPath(path).file.endsWith(JSON_SUFFIX))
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

    // A folder cannot be listed over plain fetch, but a running editor server can list it; the
    // files drafted in the workspace are added either way.
    async ListFolder(folder)
    {
        const listed = await super.ListFolder(folder).catch(() => []);
        return WithDraftedNames(
            listed,
            this.drafts,
            folder,
        );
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
        if (!this.drafts.Has(path))
        {
            return super.ReadFile(path);
        }
        return ReadDraftedText(
            this.drafts,
            path,
            () => super.ReadFile(path),
        );
    }

    async ListFolder(folder)
    {
        return WithDraftedNames(
            await super.ListFolder(folder),
            this.drafts,
            folder,
        );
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

// Asks `keepsEditsInProject()` on every call, so a project opened after the editor still keeps
// its edits in the workspace draft: every method goes to the offline API while it says yes.
function routedByProject(
    api,
    offline,
    keepsEditsInProject,
)
{
    return new Proxy(
        api,
        {
            get(target, property)
            {
                const chosen = keepsEditsInProject()
                    ? offline
                    : target;
                const value = chosen[property];
                return value instanceof Function
                    ? value.bind(chosen)
                    : value;
            },
        },
    );
}

async function openApi(
    apiConfig,
    drafts,
    askConflict,
)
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

/**
 * The server API when /__content/ answers, else the offline one over the workspace drafts.
 * `keepsEditsInProject` is a function; while it answers true every call uses the offline API,
 * so a project's edits never reach the files.
 */
export async function OpenContentApi(
    apiConfig,
    drafts,
    askConflict,
    keepsEditsInProject = () => false,
)
{
    const api = await openApi(
        apiConfig,
        drafts,
        askConflict,
    );
    return drafts
        ? routedByProject(
            api,
            new OfflineContentApi(apiConfig, drafts),
            keepsEditsInProject,
        )
        : api;
}
