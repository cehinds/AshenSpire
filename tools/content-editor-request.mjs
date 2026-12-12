// /__content/ request plumbing: the localhost gate, the same-origin check, bodies, replies.
import { ApiMessage, CONTENT_API } from './content-editor-config.mjs';
import { CONTENT_STATUS, ContentError } from './content-editor-error.mjs';
import { Validators } from './serve-conditional.mjs';
import policy from './serve-cache.json' with { type: 'json' };
import { IsLocalRequest } from './lib/writeGuard.mjs';

const JSON_CONTENT_TYPE = /^application\/json(?:\s*;|$)/i;
const TEXT_ENCODING = 'utf8';
const RESPONSE_HEADERS = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
};

/**
 * Sends the JSON. With `revalidating` (the request), the reply carries a validator and the
 * browser may keep it: an unchanged answer comes back as an empty 304.
 */
export function Reply(res, status, value, revalidating = null)
{
    const body = JSON.stringify(value);
    if (!revalidating)
    {
        res.writeHead(status, RESPONSE_HEADERS);
        res.end(body);
        return;
    }
    const { headers, unchanged } = Validators(revalidating, body);
    const answered = unchanged
        ? policy.notModifiedStatus
        : status;
    res.writeHead(answered, { ...RESPONSE_HEADERS, ...headers });
    res.end(unchanged
        ? undefined
        : body);
}

/** True for a loopback request on a localhost host header, with --editor-write on. */
export function IsLocalEditorRequest(req, editorWrite)
{
    return Boolean(editorWrite) && IsLocalRequest(req);
}

/** True for a same-origin JSON request, as the Score Studio page sends. */
export function IsFromStudio(req)
{
    const sameOrigin = req.headers.origin === `http://${req.headers.host}`;
    const isJson = JSON_CONTENT_TYPE.test(req.headers['content-type'] || '');
    return sameOrigin && isJson;
}

/** The parsed JSON body, refused past the configured size limit. */
export async function ReadJsonBody(req)
{
    const chunks = [];
    let size = 0;
    for await (const chunk of req)
    {
        size += chunk.length;
        if (size > CONTENT_API.maxBodyBytes)
        {
            throw new ContentError(CONTENT_STATUS.tooLarge, ApiMessage('tooLarge'));
        }
        chunks.push(chunk);
    }
    const text = Buffer.concat(chunks).toString(TEXT_ENCODING);
    try
    {
        return text
            ? JSON.parse(text)
            : {};
    }
    catch
    {
        throw new ContentError(CONTENT_STATUS.badRequest, ApiMessage('notFromStudio'));
    }
}
