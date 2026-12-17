// The Studio's client for the local server's deploy and git routes. Every call answers
// { ok, unavailable, error, data } and never throws; a static host or a server without
// --editor-write answers unavailable so the controls can show themselves disabled.
import clientConfig from './deployClient.json' with { type: 'json' };

const {
    bodyKeys: BodyKey,
    endpointKeys: Endpoint,
    errors: Errors,
    headers: Headers,
    methods: Method,
} = clientConfig;

let routeTable = null;
let fetchFunction = (...request) => globalThis.fetch(...request);

/** Replaces fetch (tests) and forgets the route table; null restores the real fetch. */
export function SetDeployFetch(replacement)
{
    fetchFunction = replacement || ((...request) => globalThis.fetch(...request));
    routeTable = null;
}

function failure(error, unavailable = false)
{
    return {
        ok: false,
        unavailable,
        error,
        data: null,
    };
}

/** The route table (tools/deploy-lists.json), or null when it cannot be read. */
export async function LoadDeployConfig()
{
    if (routeTable)
    {
        return routeTable;
    }
    try
    {
        const response = await fetchFunction(
            clientConfig.configUrl,
            { cache: clientConfig.cacheMode },
        );
        routeTable = response.ok
            ? await response.json()
            : null;
    }
    catch
    {
        routeTable = null;
    }
    return routeTable;
}

async function readBody(response)
{
    try
    {
        return await response.json();
    }
    catch
    {
        return null;
    }
}

function requestInit(method, body)
{
    const init = {
        method,
        cache: clientConfig.cacheMode,
    };
    if (body !== undefined)
    {
        init.headers = { [Headers.contentType]: Headers.json };
        init.body = JSON.stringify(body);
    }
    return init;
}

function answerFrom(response, body)
{
    if (clientConfig.unavailableStatuses.includes(response.status))
    {
        return failure(body?.error || Errors.unavailable, true);
    }
    if (!body)
    {
        return failure(Errors.notJson);
    }
    if (!response.ok || body.ok === false)
    {
        return failure(body.error || Errors.failed);
    }
    return {
        ok: true,
        unavailable: false,
        error: null,
        data: body,
    };
}

async function send(endpointKey, method, body, queryParams = null)
{
    const config = await LoadDeployConfig();
    if (!config)
    {
        return failure(Errors.noConfig, true);
    }
    const basePath = config.endpoints?.[endpointKey];
    if (!basePath)
    {
        return failure(Errors.noEndpoint, true);
    }
    const query = queryParams ? new URLSearchParams(queryParams).toString() : '';
    const path = query ? `${basePath}${clientConfig.querySeparator}${query}` : basePath;
    return SendJsonRequest(path, method, body);
}

/** One request to a known path, answered { ok, unavailable, error, data }; never throws. */
export async function SendJsonRequest(path, method, body)
{
    try
    {
        const response = await fetchFunction(
            path,
            requestInit(method, body),
        );
        return answerFrom(response, await readBody(response));
    }
    catch
    {
        return failure(Errors.network, true);
    }
}

export const GetLocalDeploy = () => send(Endpoint.localDeploy, Method.get);

export const PostLocalDeploy = manifest => send(Endpoint.localDeploy, Method.post, manifest);

export const DeleteLocalDeploy = () => send(Endpoint.localDeploy, Method.delete);

export const PostPromote = listIds => send(
    Endpoint.promoteDeploy,
    Method.post,
    { [BodyKey.listIds]: listIds },
);

export const GetBranches = () => send(Endpoint.gitBranches, Method.get);

export const PostSwitchBranch = branch => send(
    Endpoint.gitSwitch,
    Method.post,
    { [BodyKey.branch]: branch },
);

export const PostCreateBranch = name => send(
    Endpoint.gitBranch,
    Method.post,
    { [BodyKey.name]: name },
);

export const PostFeatureDeploy = () => send(Endpoint.gitFeatureDeploy, Method.post, {});

export const PostFetch = () => send(Endpoint.gitFetch, Method.post, {});

export const GetGitStatus = () => send(Endpoint.gitStatus, Method.get);

export const GetGitDiff = (filePath) => send(
    Endpoint.gitDiff,
    Method.get,
    undefined,
    { [clientConfig.queryKeys.path]: filePath },
);

export const PostGitCommit = ({ message, files }) => send(
    Endpoint.gitCommit,
    Method.post,
    {
        [BodyKey.message]: message,
        [BodyKey.files]: files,
    },
);

export const PostGitPush = () => send(Endpoint.gitPush, Method.post, {});

export const PostGitPr = ({ title, body, base }) => send(
    Endpoint.gitPr,
    Method.post,
    {
        [BodyKey.title]: title,
        [BodyKey.body]: body,
        [BodyKey.base]: base,
    },
);

export const GetGitLog = () => send(Endpoint.gitLog, Method.get);
