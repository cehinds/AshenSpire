// Calls the /__content/ API that `npm run play` serves; routes come from contentApi.json.
import { TextHash } from './textHash.js';

const JSON_HEADERS = {
    'Content-Type': 'application/json',
};
const METHOD_PUT = 'PUT';
const METHOD_POST = 'POST';
const EMPTY_BODY = '{}';
const SINCE_PARAMETER = 'since';
const PATH_PARAMETER = 'path';

let refusalOfWrites = () => null;

/** Sets the check every server write runs first: it returns the refusal text, or null to allow. */
export function SetContentWriteGate(refusalText)
{
    refusalOfWrites = refusalText;
}

function assertWritesAllowed()
{
    const refusal = refusalOfWrites();
    if (refusal)
    {
        throw new Error(refusal);
    }
}

export class ContentApi
{
    constructor(apiConfig)
    {
        this.routes = apiConfig.routes;
        this.hashAlgorithm = apiConfig.hash.web;
        this.noServer = apiConfig.messages.noServer;
        this.folderTexts = new Map();
    }

    async Request(url, options = {})
    {
        let response;
        try
        {
            response = await fetch(url, options);
        }
        catch
        {
            throw new Error(this.noServer);
        }
        const body = await response.json().catch(() => ({ error: this.noServer }));
        if (!response.ok)
        {
            const error = new Error(body.error || this.noServer);
            error.stale = Boolean(body.stale);
            error.status = response.status;
            throw error;
        }
        return body;
    }

    /** The text of one repo file; a file its folder already brought in is not asked for again. */
    async ReadFile(path)
    {
        if (this.folderTexts.has(path))
        {
            const text = this.folderTexts.get(path);
            this.folderTexts.delete(path);
            return text;
        }
        const body = await this.Request(`${this.routes.file}?path=${encodeURIComponent(path)}`);
        return body.text;
    }

    /** Fetches every file of a folder in one request, so the reads that follow cost nothing. */
    async PrimeFolder(folder)
    {
        const body = await this.Request(`${this.routes.folder}?folder=${encodeURIComponent(folder)}`)
            .catch(() => ({ texts: {} }));
        Object.entries(body.texts).forEach(([name, text]) =>
        {
            this.folderTexts.set(`${folder}/${name}`, text);
        });
    }

    /** Fetches several files in one request; one that cannot be read is left to its own read. */
    async PrimeFiles(paths)
    {
        const wanted = paths.filter((path) => !this.folderTexts.has(path));
        if (wanted.length === 0)
        {
            return;
        }
        const query = wanted.map((path) => `${PATH_PARAMETER}=${encodeURIComponent(path)}`).join('&');
        const body = await this.Request(`${this.routes.files}?${query}`)
            .catch(() => ({ texts: {} }));
        Object.entries(body.texts).forEach(([path, text]) =>
        {
            if (typeof text === 'string')
            {
                this.folderTexts.set(path, text);
            }
        });
    }

    /** The editable *.json names in one repo folder. */
    async ListFolder(folder)
    {
        const body = await this.Request(`${this.routes.list}?folder=${encodeURIComponent(folder)}`);
        return body.files;
    }

    // Every saved entry that names `id`, as { kind, name, file, key, fields }; any section may ask.
    // `self` ({ file, key }) leaves out the entry itself.
    async WhereUsed(id, self = {})
    {
        const body = await this.Request(`${this.routes.usage}?id=${encodeURIComponent(id)}`);
        return body.uses.filter((use) => use.file !== self.file || use.key !== self.key);
    }

    // { ids: { id: { form: { sites, open, tokens, always } } } }: what code passes each string.
    async ReadStringUsage()
    {
        const body = await this.Request(this.routes.strings);
        return { ids: body.ids };
    }

    /** The hash the server compares against, of the text a file was opened from. */
    Hash(text)
    {
        return TextHash(text, this.hashAlgorithm);
    }

    /** Writes one repo file; refused with `stale` when the file changed since `baseText`. */
    async SaveFile(
        path,
        text,
        baseText,
        create = false,
    )
    {
        assertWritesAllowed();
        this.folderTexts.delete(path);
        const body = create
            ? {
                path,
                text,
                create,
            }
            : {
                path,
                text,
                baseHash: await this.Hash(baseText),
            };
        return this.Request(this.routes.file, {
            method: METHOD_PUT,
            headers: JSON_HEADERS,
            body: JSON.stringify(body),
        });
    }

    /** The problems the owner's check finds in this text for this file, before it is saved. */
    async ValidateFile(path, text)
    {
        const body = await this.Request(this.routes.validate, {
            method: METHOD_POST,
            headers: JSON_HEADERS,
            body: JSON.stringify({ path, text }),
        });
        return body.problems;
    }

    /** Every content file changed since dev: { base, files } with one row per change. */
    ListChanges()
    {
        return this.Request(this.routes.changes);
    }

    /** Starts a ship; resolves to the first ship status, or throws its plain refusal. */
    StartShip(title)
    {
        assertWritesAllowed();
        return this.Request(this.routes.ship, {
            method: METHOD_POST,
            headers: JSON_HEADERS,
            body: JSON.stringify({ title }),
        });
    }

    /** The latest ship's state with its output lines from index `since` on. */
    ShipStatus(since)
    {
        const query = new URLSearchParams({ [SINCE_PARAMETER]: String(since) });
        return this.Request(`${this.routes.ship}?${query}`);
    }

    /** Runs the owner build and checks; resolves to { ok, lines }. */
    RunCheck()
    {
        return this.Request(this.routes.check, {
            method: METHOD_POST,
            headers: JSON_HEADERS,
            body: EMPTY_BODY,
        });
    }
}
