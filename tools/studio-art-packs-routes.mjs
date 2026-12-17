// HTTP routes for the Art packs dialog: GET the packs' states, POST a fetch. Loopback only, on a
// --editor-write server, and a POST must come from the local Studio page as JSON.
import { FillTemplate } from '../src/model/textTemplate.js';
import sources from './score-studio/studio/artSources.json' with { type: 'json' };
import {
    ArtPackError,
    FetchArtPacks,
    PackStates,
} from './art-packs.mjs';
import { IsLocalEditorRequest } from './studio-deploy-routes.mjs';

const {
    http,
    keys,
    limits,
    messages,
} = sources;
const jsonPattern = new RegExp(http.jsonPattern, http.jsonPatternFlags);
const jsonHeaders = {
    [http.typeHeader]: http.jsonType,
    [http.cacheHeader]: http.noStore,
};

/** The paths this route answers on. */
export const ArtPackEndpointPaths = Object.freeze([
    http.endpoint,
    http.fetchEndpoint,
]);

function reply(res, status, body)
{
    res.writeHead(status, jsonHeaders);
    res.end(JSON.stringify(body));
}

function replyError(res, error)
{
    reply(res, error.status ?? http.badRequest, {
        ok: false,
        error: error.message,
    });
}

async function readJsonBody(req)
{
    const chunks = [];
    let size = 0;
    for await (const chunk of req)
    {
        size += chunk.length;
        if (size > limits.bodyBytes)
        {
            throw ArtPackError(keys.bodyTooLarge, {}, http.tooLarge);
        }
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString(http.encoding) || http.emptyBody);
}

function isLocalJsonPost(req)
{
    const origin = `${http.originScheme}${req.headers.host}`;
    return req.headers[http.originHeader] === origin
        && jsonPattern.test(req.headers[http.contentTypeHeader] ?? '');
}

async function postFetch(req, res, context)
{
    if (req.method !== http.post || !isLocalJsonPost(req))
    {
        throw ArtPackError(keys.sendJsonPost, {}, http.methodNotAllowed);
    }
    const request = await readJsonBody(req);
    const result = await FetchArtPacks(request, context);
    reply(res, http.ok, {
        ...result,
        summary: FillTemplate(messages.finished, { code: result.code }),
    });
}

function getStates(req, res, context)
{
    if (req.method !== http.get)
    {
        throw ArtPackError(keys.methodNotAllowed, {}, http.methodNotAllowed);
    }
    const asked = new URL(req.url, http.parseBase).searchParams.get(http.folderParam);
    reply(res, http.ok, {
        ok: true,
        ...PackStates(context.root, asked ?? undefined),
    });
}

/**
 * Answers a request on one of the art pack paths.
 * context is { root, editorWrite, run? } where run replaces the fetch-art child process.
 */
export async function HandleArtPacksRequest(req, res, urlPath, context)
{
    if (!IsLocalEditorRequest(req, context.editorWrite))
    {
        replyError(res, ArtPackError(keys.needsEditorWrite, {}, http.forbidden));
        return;
    }
    try
    {
        if (urlPath === http.fetchEndpoint)
        {
            await postFetch(req, res, context);
            return;
        }
        getStates(req, res, context);
    }
    catch (error)
    {
        replyError(res, error);
    }
}
