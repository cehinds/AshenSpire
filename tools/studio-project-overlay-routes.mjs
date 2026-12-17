// HTTP route for the project overlay: build one from a project's payload, switch it off, and
// serve its files in place of the repository's while it is the active project.
import {
    existsSync,
    mkdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import {
    dirname,
    join,
    relative,
    resolve,
} from 'node:path';
import {
    OverlayBodyLimit,
    OverlayConfig,
    OverlayError,
    OverlayFolders,
    OverlayMessage,
    OverlayMessageKeys,
    OverlayRegistry,
    OverlayWords,
} from './project-overlay-config.mjs';
import { BuildProjectOverlay } from './project-overlay.mjs';
import { OverlayIsStale } from './lib/overlayFingerprint.mjs';
import { IsLocalEditorRequest } from './studio-deploy-routes.mjs';

const {
    endpoint,
    folders: folderNames,
} = OverlayRegistry;
const {
    draftSegments,
    encoding,
    http,
    jsonIndent,
    pathSeparator,
    projectField,
    reply: replyKeys,
} = OverlayWords;
const jsonTypePattern = new RegExp(http.jsonTypePattern, http.jsonTypeFlags);
const headers = http.headers;
const jsonHeaders = {
    [headers.contentType]: http.jsonType,
    [headers.cache]: http.noStore,
    [headers.sniff]: headers.sniffValue,
};

/** The path the route answers on. */
export const ProjectOverlayEndpoint = endpoint;

function reply(res, status, body)
{
    res.writeHead(status, jsonHeaders);
    res.end(JSON.stringify(body));
}

function replyError(res, error)
{
    reply(res, error.status ?? http.badRequest, {
        [replyKeys.ok]: false,
        [replyKeys.error]: error.message,
    });
}

async function readJsonBody(req)
{
    const chunks = [];
    let size = 0;
    for await (const chunk of req)
    {
        size += chunk.length;
        if (size > OverlayBodyLimit)
        {
            throw OverlayError(OverlayMessageKeys.bodyTooLarge, {}, http.tooLarge);
        }
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString(encoding) || http.emptyBody);
}

function isSameOriginJson(req)
{
    const origin = `${http.originScheme}${req.headers.host}`;
    const sameOrigin = req.headers[http.originHeader] === origin;
    return sameOrigin && jsonTypePattern.test(req.headers[http.contentTypeKey] ?? '');
}

function activeFilePath(root)
{
    return join(root, ...folderNames.activeFile.split(pathSeparator));
}

/**
 * The project whose overlay is switched on, or null.
 * @param {string} root The repository root.
 * @returns {string | null} The project id.
 */
export function ActiveOverlayProject(root)
{
    const file = activeFilePath(root);
    if (!existsSync(file))
    {
        return null;
    }
    try
    {
        return JSON.parse(readFileSync(file, encoding))[projectField] ?? null;
    }
    catch
    {
        return null;
    }
}

function writeActive(root, projectId)
{
    const file = activeFilePath(root);
    mkdirSync(dirname(file), { recursive: true });
    const text = JSON.stringify({ [projectField]: projectId }, null, jsonIndent);
    writeFileSync(file, text, encoding);
}

async function postOverlay(req, res, context)
{
    const body = await readJsonBody(req);
    const build = context.build ?? BuildProjectOverlay;
    const built = await build({
        root: context.root,
        projectId: body[projectField],
        payload: body[OverlayWords.payloadField],
    });
    writeActive(context.root, body[projectField]);
    reply(res, http.ok, {
        [replyKeys.ok]: true,
        [projectField]: body[projectField],
        [replyKeys.warnings]: built.warnings,
    });
}

function deleteOverlay(res, context)
{
    rmSync(activeFilePath(context.root), { force: true });
    reply(res, http.ok, {
        [replyKeys.ok]: true,
        [replyKeys.active]: null,
        [replyKeys.message]: OverlayMessage(OverlayMessageKeys.cleared),
    });
}

// An overlay built from an older copy of the game would mix old rules into the new code.
function overlayIsStale(root, projectId)
{
    const { base } = OverlayFolders(root, projectId);
    return OverlayIsStale(root, base, OverlayConfig().shadowPrefixes);
}

function getOverlay(res, context)
{
    const active = ActiveOverlayProject(context.root);
    reply(res, http.ok, {
        [replyKeys.ok]: true,
        [replyKeys.active]: active,
        [replyKeys.stale]: Boolean(active) && overlayIsStale(context.root, active),
    });
}

async function dispatch(req, res, context)
{
    if (req.method === http.get)
    {
        getOverlay(res, context);
        return;
    }
    const origin = `${http.originScheme}${req.headers.host}`;
    if (req.headers[http.originHeader] !== origin)
    {
        throw OverlayError(OverlayMessageKeys.notLocal, {}, http.forbidden);
    }
    if (req.method === http.delete)
    {
        deleteOverlay(res, context);
        return;
    }
    if (req.method !== http.post || !isSameOriginJson(req))
    {
        throw OverlayError(OverlayMessageKeys.sendJsonPost, {}, http.methodNotAllowed);
    }
    await postOverlay(req, res, context);
}

/**
 * Answers a request on the overlay endpoint.
 * @param {object} req The request.
 * @param {object} res The response.
 * @param {object} context root, editorWrite and optionally build.
 * @returns {Promise<void>} Resolves once answered.
 */
export async function HandleProjectOverlayRequest(req, res, context)
{
    if (!IsLocalEditorRequest(req, context.editorWrite))
    {
        replyError(res, OverlayError(OverlayMessageKeys.needsEditorWrite, {}, http.forbidden));
        return;
    }
    try
    {
        await dispatch(req, res, context);
    }
    catch (error)
    {
        replyError(res, error);
    }
}

function hasForbiddenSegment(urlPath)
{
    const segments = urlPath.split(pathSeparator);
    return segments.includes(draftSegments.parent) || urlPath.includes(draftSegments.backslash);
}

function fileInside(folder, urlPath)
{
    const file = resolve(folder, ...urlPath.split(pathSeparator).filter(Boolean));
    const inside = !relative(folder, file).startsWith(draftSegments.parent);
    return inside && existsSync(file) && statSync(file).isFile()
        ? file
        : null;
}

function overlayFileFor(folders, urlPath)
{
    for (const folder of [folders.out, folders.source])
    {
        const file = fileInside(folder, urlPath);
        if (file)
        {
            return file;
        }
    }
    return null;
}

function refererUnserved(req)
{
    const referer = req.headers[http.refererHeader];
    if (!referer)
    {
        return false;
    }
    try
    {
        const refererPath = new URL(referer).pathname;
        const unserved = OverlayRegistry.unservedReferers.value;
        return unserved.some(prefix => refererPath.startsWith(prefix));
    }
    catch
    {
        return false;
    }
}

function typeOf(file)
{
    const extension = file.slice(file.lastIndexOf(OverlayWords.extensionDot)).toLowerCase();
    return http.extensionTypes[extension] ?? http.defaultType;
}

/**
 * Serves a file of the active overlay in place of the repository's; false lets the request on.
 * @param {object} req The request.
 * @param {object} res The response.
 * @param {string} urlPath The decoded url path.
 * @param {object} context root and editorWrite.
 * @returns {boolean} True when the overlay answered.
 */
export function ServeProjectOverlay(req, res, urlPath, context)
{
    const projectId = ActiveOverlayProject(context.root);
    const served = OverlayConfig().servedPrefixes.some((prefix) => urlPath.startsWith(prefix));
    const allowed = projectId && req.method === http.get && served;
    if (!allowed || hasForbiddenSegment(urlPath) || refererUnserved(req))
    {
        return false;
    }
    if (!IsLocalEditorRequest(req, context.editorWrite))
    {
        return false;
    }
    if (overlayIsStale(context.root, projectId))
    {
        return false;
    }
    const file = overlayFileFor(OverlayFolders(context.root, projectId), urlPath);
    if (!file)
    {
        return false;
    }
    res.writeHead(http.ok, {
        [headers.contentType]: typeOf(file),
        [headers.cache]: http.noStore,
    });
    res.end(readFileSync(file));
    return true;
}
