// The Studio's client for the project overlay route: it sends the open project's snapshot fields
// (the ones the overlay registry's payload rows name) and switches the overlay off again.
import overlayRegistry from '../projects/overlay/overlay.json' with { type: 'json' };
import clientConfig from './deployClient.json' with { type: 'json' };
import { SendJsonRequest } from './deployClient.js';
import { DraftSnapshot } from './draft.js';
import { StudioUi } from './studioState.js';

const {
    endpoint,
    words,
} = overlayRegistry;
const { methods: Method } = clientConfig;

/** The snapshot fields the overlay registry reads, picked from a snapshot. */
export function ProjectOverlayPayload(snapshot = DraftSnapshot())
{
    const fields = overlayRegistry.payload.value.flatMap(row => row.fields);
    return Object.fromEntries(
        [...new Set(fields)]
            .filter(field => snapshot[field] !== undefined)
            .map(field => [field, snapshot[field]]),
    );
}

/** Builds and switches on the open project's overlay. */
export function PostProjectOverlay(snapshot = DraftSnapshot())
{
    return SendJsonRequest(endpoint, Method.post, {
        [words.projectField]: StudioUi.projectSession.Id,
        [words.payloadField]: ProjectOverlayPayload(snapshot),
    });
}

/** Switches the overlay off, so the server serves the game's own files again. */
export function DeleteProjectOverlay()
{
    return SendJsonRequest(endpoint, Method.delete);
}

/** The project whose overlay is on, as { ok, data: { active } }. */
export function GetProjectOverlay()
{
    return SendJsonRequest(endpoint, Method.get);
}
