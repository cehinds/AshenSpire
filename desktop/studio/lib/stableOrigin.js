'use strict';

// The Studio always loads at one origin, so localStorage drafts survive a server port change.
// Requests to that origin are forwarded to whichever port the server actually took.
const { net, session: ElectronSession } = require('electron');

const HTTP_SCHEME = 'http';
const PATH_START = '/';
const REWRITTEN_HEADERS = Object.freeze([
    'origin',
    'referer',
]);
const BODYLESS_METHODS = Object.freeze([
    'GET',
    'HEAD',
]);
const STREAMED_BODY = 'half';

const handledPartitions = new Set();

function IsStable(url, stableOrigin)
{
    return url === stableOrigin || url.startsWith(stableOrigin + PATH_START);
}

function Rewrite(url, stableOrigin, serverOrigin)
{
    return serverOrigin + url.slice(stableOrigin.length);
}

function ForwardedHeaders(request, stableOrigin, serverOrigin)
{
    const headers = new Headers(request.headers);
    for (const name of REWRITTEN_HEADERS)
    {
        const value = headers.get(name);
        if (value && IsStable(value, stableOrigin))
        {
            headers.set(name, Rewrite(value, stableOrigin, serverOrigin));
        }
    }
    return headers;
}

function Forward(request, stableOrigin, serverOrigin)
{
    const hasBody = !BODYLESS_METHODS.includes(request.method);
    const body = hasBody
        ? request.body
        : undefined;
    return net.fetch(Rewrite(request.url, stableOrigin, serverOrigin), {
        method: request.method,
        headers: ForwardedHeaders(request, stableOrigin, serverOrigin),
        body,
        duplex: STREAMED_BODY,
        bypassCustomProtocolHandlers: true,
    });
}

// `serverOrigin` is a function: the server can restart on another port while windows stay open.
function ServeStableOrigin(partition, stableOrigin, serverOrigin)
{
    if (handledPartitions.has(partition))
    {
        return;
    }
    handledPartitions.add(partition);
    const partitionSession = ElectronSession.fromPartition(partition);
    partitionSession.protocol.handle(HTTP_SCHEME, (request) =>
    {
        if (!IsStable(request.url, stableOrigin))
        {
            return net.fetch(request, { bypassCustomProtocolHandlers: true });
        }
        return Forward(request, stableOrigin, serverOrigin());
    });
}

module.exports = {
    IsStable,
    Rewrite,
    ServeStableOrigin,
};
