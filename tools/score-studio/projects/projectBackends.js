// Where Studio projects are kept. Each backend gives list(), read(id) and write(record):
// memory (tests and fallbacks), IndexedDB (the browser) and the local editor server (files).
import {
    ProjectEndpoint,
    ProjectIdQueryKey,
    ProjectStorageNames,
    ProjectSummary,
} from './projectFormat.js';
import { StudioText } from '../studioText.js';

const contentTypeHeader = 'Content-Type';
const jsonContentType = 'application/json';
const postMethod = 'POST';
const deleteMethod = 'DELETE';
const noStore = 'no-store';
const readOnlyMode = 'readonly';
const readWriteMode = 'readwrite';
const httpNotFound = 404;
const successEvent = 'success';
const errorEvent = 'error';
const completeEvent = 'complete';
const abortEvent = 'abort';
const upgradeEvent = 'upgradeneeded';
const idKeyPath = 'id';

export const ProjectBackendKind = Object.freeze({
    Memory: 'memory',
    Browser: 'browser',
    Files: 'files',
});

/** A backend that keeps records in memory. */
export function CreateMemoryBackend()
{
    const records = new Map();
    return {
        kind: ProjectBackendKind.Memory,
        async list()
        {
            return [...records.values()].map(ProjectSummary);
        },
        async read(id)
        {
            const record = records.get(id);
            return record
                ? structuredClone(record)
                : null;
        },
        async write(record)
        {
            records.set(record.id, structuredClone(record));
        },
        async remove(id)
        {
            records.delete(id);
        },
    };
}

function settled(request)
{
    return new Promise((resolveRequest, rejectRequest) =>
    {
        request.addEventListener(successEvent, () => resolveRequest(request.result));
        request.addEventListener(errorEvent, () => rejectRequest(request.error));
    });
}

function openDatabase(indexedDb)
{
    const request = indexedDb.open(
        ProjectStorageNames.databaseName,
        ProjectStorageNames.databaseVersion,
    );
    request.addEventListener(upgradeEvent, () =>
    {
        request.result.createObjectStore(
            ProjectStorageNames.tableName,
            { keyPath: idKeyPath },
        );
    });
    return settled(request);
}

// A write is done when its transaction completes; an abort or error at commit rejects it.
function transactionDone(transaction)
{
    return new Promise((resolveDone, rejectDone) =>
    {
        transaction.addEventListener(completeEvent, () => resolveDone());
        transaction.addEventListener(errorEvent, () => rejectDone(transaction.error));
        transaction.addEventListener(abortEvent, () => rejectDone(transaction.error));
    });
}

/** A backend that keeps records in the browser's IndexedDB, one row per project. */
export function CreateIndexedDbBackend(indexedDb = globalThis.indexedDB)
{
    let opening = null;
    const open = async (mode) =>
    {
        opening ??= openDatabase(indexedDb);
        const database = await opening;
        return database.transaction(ProjectStorageNames.tableName, mode);
    };
    const tableOf = (transaction) => transaction.objectStore(ProjectStorageNames.tableName);
    return {
        kind: ProjectBackendKind.Browser,
        async list()
        {
            const rows = await settled(tableOf(await open(readOnlyMode)).getAll());
            return rows.map(ProjectSummary);
        },
        async read(id)
        {
            const row = await settled(tableOf(await open(readOnlyMode)).get(id));
            return row ?? null;
        },
        async write(record)
        {
            const transaction = await open(readWriteMode);
            const done = transactionDone(transaction);
            tableOf(transaction).put(record);
            await done;
        },
        async remove(id)
        {
            const transaction = await open(readWriteMode);
            const done = transactionDone(transaction);
            tableOf(transaction).delete(id);
            await done;
        },
    };
}

function requireOk(reply)
{
    if (reply.json?.ok)
    {
        return reply.json;
    }
    const fallback = StudioText(
        'projects.error.httpStatus',
        { status: reply.status },
    );
    throw new Error(reply.json?.error || fallback);
}

function projectUrl(id)
{
    return `${ProjectEndpoint}?${ProjectIdQueryKey}=${encodeURIComponent(id)}`;
}

/**
 * The listing is one shared request: callers that arrive while it is in flight, or after it
 * came back, get the same answer until a write or a remove makes it stale.
 */
function createListing(fetchJson)
{
    let current = null;
    const request = () => fetchJson(
        ProjectEndpoint,
        { cache: noStore },
    );
    return {
        get()
        {
            current ??= request().catch((error) =>
            {
                current = null;
                throw error;
            });
            return current;
        },
        forget()
        {
            current = null;
        },
    };
}

/** The file backend of a local server started with --editor-write; null when it cannot write. */
export async function CreateFileBackend(fetchJson)
{
    const listing = createListing(fetchJson);
    let probe = null;
    try
    {
        probe = await listing.get();
    }
    catch
    {
        return null;
    }
    if (!probe.json?.ok || !probe.json.writable)
    {
        return null;
    }
    return {
        kind: ProjectBackendKind.Files,
        async list()
        {
            const reply = await listing.get();
            return requireOk(reply).projects;
        },
        async read(id)
        {
            const reply = await fetchJson(
                projectUrl(id),
                { cache: noStore },
            );
            if (reply.status === httpNotFound)
            {
                return null;
            }
            return requireOk(reply).project;
        },
        async write(record)
        {
            listing.forget();
            const reply = await fetchJson(
                ProjectEndpoint,
                {
                    method: postMethod,
                    headers: { [contentTypeHeader]: jsonContentType },
                    body: JSON.stringify({ project: record }),
                },
            );
            requireOk(reply);
            listing.forget();
        },
        async remove(id)
        {
            listing.forget();
            const reply = await fetchJson(
                projectUrl(id),
                { method: deleteMethod },
            );
            requireOk(reply);
            listing.forget();
        },
    };
}
