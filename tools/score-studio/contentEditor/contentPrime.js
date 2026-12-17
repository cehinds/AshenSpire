// Bundled content reads (one request for a folder or a file set) and the AbortController group
// that cancels stale reads: the AbortController pattern, one signal shared by every read.
import prime from './contentPrime.json' with { type: 'json' };

let loads = new AbortController();

/** Cancels every content read in flight (a Reload or a view change) and starts a new group. */
export function CancelContentLoads()
{
    loads.abort();
    loads = new AbortController();
}

/** The options for a read: it stops when the group is cancelled. */
export function ReadOptions(options)
{
    return {
        signal: loads.signal,
        ...options,
    };
}

export function IsCancelled(error)
{
    return error.name === prime.abortName;
}

function withQuery(route, query)
{
    return route + prime.queryMark + query;
}

function emptyTexts()
{
    return structuredClone(prime.emptyTexts);
}

function remember(texts, entries)
{
    Object.entries(entries).forEach(([name, text]) =>
    {
        texts.set(name, text);
    });
}

/** Fetches every file of a folder in one request; the reads that follow cost nothing. */
export async function PrimeFolder(api, folder)
{
    const query = new URLSearchParams({ [prime.folderParameter]: folder });
    const body = await api.Request(withQuery(api.routes.folder, query)).catch(emptyTexts);
    const named = Object.fromEntries(
        Object.entries(body.texts).map(([name, text]) => [`${folder}${prime.pathJoin}${name}`, text]),
    );
    remember(api.folderTexts, named);
}

/** Fetches several files in one request; one that cannot be read is left to its own read. */
export async function PrimeFiles(api, paths)
{
    const wanted = paths.filter((path) => !api.folderTexts.has(path));
    if (wanted.length === 0)
    {
        return;
    }
    const query = new URLSearchParams();
    wanted.forEach((path) => query.append(prime.pathParameter, path));
    const body = await api.Request(withQuery(api.routes.files, query)).catch(emptyTexts);
    const readable = Object.entries(body.texts).filter(([, text]) => typeof text === prime.textType);
    remember(api.folderTexts, Object.fromEntries(readable));
}
