// Whether this load was opted into Score Studio's debug bridge. It is the only part of the bridge
// a normal load evaluates: a few lines and one small JSON file.
import protocol from './studioDebugProtocol.json' with { type: 'json' };

const { flag } = protocol;

/** True when `params` (URLSearchParams) carries Studio's opt-in flag. */
export function StudioDebugRequested(params)
{
    return params.get(flag.param) === flag.value;
}
