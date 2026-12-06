// HTTP routes for Score Studio's deployable lists and git helpers.
// serve.mjs hands a request here only for the paths in deploy-lists.json.
import {
    existsSync,
    readFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { LoadDeployConfig } from './deploy-lists-io.mjs';
import {
    ClearLocalDeploy,
    DeploySummary,
    PromoteDeployLists,
    ReadLocalDeploy,
    WriteLocalDeploy,
} from './deploy-overlay.mjs';
import { DeployToFeatureBranch } from './studio-feature-deploy.mjs';
import {
    CreateBranch,
    FetchRemote,
    GitCommit,
    GitCreatePr,
    GitFileDiff,
    GitLog,
    GitPush,
    GitStatus,
    ListBranches,
    SwitchBranch,
} from './studio-git.mjs';

const LOOPBACK_ADDRESSES = [
    '127.0.0.1',
    '::1',
    '::ffff:127.0.0.1',
];
const LOCAL_HOST_PATTERN = /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/;
const JSON_CONTENT_TYPE = /^application\/json(?:\s*;|$)/i;
const BODY_LIMIT_BYTES = 1 << 20;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_TOO_LARGE = 413;
const MESSAGES = Object.freeze({
    notLocalStudio: 'Changes must come from the local Score Studio.',
    needsEditorWrite: 'Deploy tools need a local --editor-write server.',
    methodNotAllowed: 'Method not allowed.',
    sendJsonPost: 'Send a JSON POST.',
    bodyTooLarge: 'Request body is too large.',
});
const BUILD_TOOL = 'content-build.mjs';
const GENERATED_URL_PREFIX = '/src/content/generated/';
const MODULE_EXTENSION = '.js';
const JSON_HEADERS = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
};
const MODULE_HEADERS = {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Cache-Control': 'no-store',
};

const config = LoadDeployConfig();

export const DeployEndpointPaths = Object.freeze(Object.values(config.endpoints));

export function IsLocalEditorRequest(req, editorWrite)
{
    const remote = req.socket?.remoteAddress || '';
    const host = req.headers.host || '';
    return editorWrite && LOOPBACK_ADDRESSES.includes(remote) && LOCAL_HOST_PATTERN.test(host);
}

function reply(res, status, body)
{
    res.writeHead(status, JSON_HEADERS);
    res.end(JSON.stringify(body));
}

async function readJsonBody(req)
{
    const chunks = [];
    let size = 0;
    for await (const chunk of req)
    {
        size += chunk.length;
        if (size > BODY_LIMIT_BYTES)
        {
            const tooLarge = new Error(MESSAGES.bodyTooLarge);
            tooLarge.status = HTTP_TOO_LARGE;
            throw tooLarge;
        }
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function isSameOriginJson(req)
{
    const sameOrigin = req.headers.origin === `http://${req.headers.host}`;
    return sameOrigin && JSON_CONTENT_TYPE.test(req.headers['content-type'] || '');
}

function localDeployStatus(root)
{
    const manifest = ReadLocalDeploy(root, config);
    return {
        ok: true,
        active: manifest !== null,
        manifest,
        summary: DeploySummary(manifest, config),
    };
}

function buildLocalDeploy(context)
{
    return context.runBuild(context.root, `${BUILD_TOOL} ${config.localDeployFlag}`);
}

// A failed build must not leave the new manifest behind, so the old state comes back.
async function restoreLocalDeploy(context, previous)
{
    if (previous === null)
    {
        ClearLocalDeploy(context.root, config);
        return;
    }
    WriteLocalDeploy(context.root, previous, config);
    await buildLocalDeploy(context);
}

async function postLocalDeploy(req, res, context)
{
    const manifest = await readJsonBody(req);
    const previous = ReadLocalDeploy(context.root, config);
    WriteLocalDeploy(context.root, manifest, config);
    const buildError = await buildLocalDeploy(context);
    if (buildError)
    {
        await restoreLocalDeploy(context, previous);
        reply(res, HTTP_BAD_REQUEST, { ok: false, error: buildError });
        return;
    }
    reply(res, HTTP_OK, { ok: true, summary: DeploySummary(manifest, config) });
}

async function postPromote(req, res, context)
{
    const body = await readJsonBody(req);
    const listIds = Array.isArray(body.listIds) ? body.listIds : [];
    const promoted = PromoteDeployLists(context.root, listIds, config);
    const buildError = await context.runBuild(context.root, BUILD_TOOL);
    if (buildError)
    {
        reply(res, HTTP_BAD_REQUEST, { ok: false, error: buildError });
        return;
    }
    reply(res, HTTP_OK, { ok: true, written: promoted.written });
}

function replyGit(res, result)
{
    reply(res, result.ok ? HTTP_OK : HTTP_BAD_REQUEST, result.ok
        ? { ...result, output: undefined }
        : result);
}

const mutatingHandlers = {
    [config.endpoints.localDeploy]: postLocalDeploy,
    [config.endpoints.promoteDeploy]: postPromote,
    [config.endpoints.gitSwitch]: async (req, res, context) =>
    {
        replyGit(res, await SwitchBranch(context.root, (await readJsonBody(req)).branch, config));
    },
    [config.endpoints.gitBranch]: async (req, res, context) =>
    {
        replyGit(res, await CreateBranch(context.root, (await readJsonBody(req)).name, config));
    },
    [config.endpoints.gitFeatureDeploy]: async (req, res, context) =>
    {
        replyGit(res, await DeployToFeatureBranch(context.root, config));
    },
    [config.endpoints.gitFetch]: async (req, res, context) =>
    {
        replyGit(res, await FetchRemote(context.root, config));
    },
    [config.endpoints.gitCommit]: async (req, res, context) =>
    {
        replyGit(res, await GitCommit(context.root, await readJsonBody(req), config));
    },
    [config.endpoints.gitPush]: async (req, res, context) =>
    {
        replyGit(res, await GitPush(context.root, config));
    },
    [config.endpoints.gitPr]: async (req, res, context) =>
    {
        replyGit(res, await GitCreatePr(context.root, await readJsonBody(req), config));
    },
};

async function handleGet(req, urlPath, res, context)
{
    if (urlPath === config.endpoints.localDeploy)
    {
        reply(res, HTTP_OK, localDeployStatus(context.root));
        return;
    }
    if (urlPath === config.endpoints.gitBranches)
    {
        replyGit(res, await ListBranches(context.root));
        return;
    }
    if (urlPath === config.endpoints.gitStatus)
    {
        replyGit(res, await GitStatus(context.root));
        return;
    }
    if (urlPath === config.endpoints.gitDiff)
    {
        const url = new URL(req.url, `http://${req.headers.host}`);
        const filePath = url.searchParams.get('path') || '';
        replyGit(res, await GitFileDiff(context.root, filePath, config));
        return;
    }
    if (urlPath === config.endpoints.gitLog)
    {
        replyGit(res, await GitLog(context.root, config));
        return;
    }
    reply(res, HTTP_METHOD_NOT_ALLOWED, { ok: false, error: MESSAGES.methodNotAllowed });
}

function handleDelete(urlPath, res, context)
{
    if (urlPath !== config.endpoints.localDeploy)
    {
        reply(res, HTTP_METHOD_NOT_ALLOWED, { ok: false, error: MESSAGES.methodNotAllowed });
        return;
    }
    ClearLocalDeploy(context.root, config);
    reply(res, HTTP_OK, { ok: true, summary: DeploySummary(null, config) });
}

async function dispatch(req, res, urlPath, context)
{
    if (req.method === 'GET')
    {
        await handleGet(req, urlPath, res, context);
        return;
    }
    const sameOrigin = req.headers.origin === `http://${req.headers.host}`;
    if (!sameOrigin)
    {
        reply(res, HTTP_FORBIDDEN, { ok: false, error: MESSAGES.notLocalStudio });
        return;
    }
    if (req.method === 'DELETE')
    {
        handleDelete(urlPath, res, context);
        return;
    }
    const handler = mutatingHandlers[urlPath];
    if (req.method !== 'POST' || !handler || !isSameOriginJson(req))
    {
        reply(res, HTTP_METHOD_NOT_ALLOWED, { ok: false, error: MESSAGES.sendJsonPost });
        return;
    }
    await handler(req, res, context);
}

export async function HandleDeployRequest(req, res, urlPath, context)
{
    if (!IsLocalEditorRequest(req, context.editorWrite))
    {
        reply(res, HTTP_FORBIDDEN, { ok: false, error: MESSAGES.needsEditorWrite });
        return;
    }
    try
    {
        await dispatch(req, res, urlPath, context);
    }
    catch (error)
    {
        reply(res, error.status || HTTP_BAD_REQUEST, { ok: false, error: error.message });
    }
}

// Serves the local overlay module in place of the committed one; false when none applies.
export function ServeLocalGenerated(req, res, urlPath, context)
{
    if (!urlPath.startsWith(GENERATED_URL_PREFIX) || !urlPath.endsWith(MODULE_EXTENSION))
    {
        return false;
    }
    const moduleName = urlPath.slice(GENERATED_URL_PREFIX.length, -MODULE_EXTENSION.length);
    if (!config.generatedModules.some((module) => module.exportName === moduleName))
    {
        return false;
    }
    const localFile = join(
        context.root,
        config.localGeneratedDir,
        `${moduleName}${MODULE_EXTENSION}`,
    );
    if (!existsSync(localFile) || !IsLocalEditorRequest(req, context.editorWrite))
    {
        return false;
    }
    res.writeHead(HTTP_OK, MODULE_HEADERS);
    res.end(readFileSync(localFile));
    return true;
}
