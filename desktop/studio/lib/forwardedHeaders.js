'use strict';

// The headers a request to the stable origin carries to the running server.
// A protocol handler never sees Origin, so a write gets its page's origin back.

const PATH_START = '/';
const ORIGIN_HEADER = 'origin';
const REWRITTEN_HEADERS = Object.freeze([
    ORIGIN_HEADER,
    'referer',
]);
const BODYLESS_METHODS = Object.freeze([
    'GET',
    'HEAD',
]);

function IsStable(url, stableOrigin)
{
    return url === stableOrigin || url.startsWith(stableOrigin + PATH_START);
}

function Rewrite(url, stableOrigin, serverOrigin)
{
    return serverOrigin + url.slice(stableOrigin.length);
}

function HasBody(method)
{
    return !BODYLESS_METHODS.includes(method);
}

// main.js GuardNavigation keeps foreign pages off the stable origin,
// so a write without Origin reaching this handler is the Studio's own.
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
    if (HasBody(request.method) && !headers.has(ORIGIN_HEADER))
    {
        headers.set(ORIGIN_HEADER, serverOrigin);
    }
    return headers;
}

module.exports = {
    ForwardedHeaders,
    HasBody,
    IsStable,
    Rewrite,
};
