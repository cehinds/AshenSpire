'use strict';

// The Studio always loads at one origin, so localStorage drafts survive a server port change.
// Requests to that origin are forwarded to whichever port the server actually took.
const { net, session: ElectronSession } = require('electron');
const {
    ForwardedHeaders,
    HasBody,
    IsStable,
    Rewrite,
} = require('./forwardedHeaders');

const HTTP_SCHEME = 'http';
const STREAMED_BODY = 'half';

const handledPartitions = new Set();

function Forward(request, stableOrigin, serverOrigin)
{
    const body = HasBody(request.method)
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
