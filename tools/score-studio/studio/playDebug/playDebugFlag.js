// Opts the Playtest game in to the debug bridge: the game address carries the protocol's flag.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };

const QUERY_JOIN = '?';
const AMPERSAND = '&';
const EQUALS = '=';
const { flag } = protocol;

/** `baseUrl` with the debug flag added. */
export function WithDebugFlag(baseUrl)
{
    const joiner = baseUrl.includes(QUERY_JOIN)
        ? AMPERSAND
        : QUERY_JOIN;
    return `${baseUrl}${joiner}${flag.param}${EQUALS}${flag.value}`;
}
