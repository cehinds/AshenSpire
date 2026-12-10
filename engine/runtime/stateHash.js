// State hash for replays: canonical JSON and digest named by engine/contracts/game-profile.json.
import config from './stateConfig.json' with { type: 'json' };
import profile from '../contracts/game-profile.json' with { type: 'json' };
import { canonicalGameJSON, gameDigest } from '../kernel/gameConfig.js';
import { StateMessage } from './stateV2.js';

function requireSupported(
    value,
    supported,
    template,
)
{
    if (supported.includes(value))
    {
        return;
    }

    throw new Error(StateMessage(
        template,
        value,
        supported.join(config.listSeparator),
    ));
}

requireSupported(
    profile.canonicalEncoding,
    config.hash.canonicalEncodings,
    config.message.unknownCanonical,
);
requireSupported(
    profile.hashAlgorithm,
    config.hash.hashAlgorithms,
    config.message.unknownAlgorithm,
);

const DIGEST_LABEL = profile.hashAlgorithm + config.hash.digestSeparator;

/**
 * Writes state as canonical JSON: object keys sorted, arrays in order, no whitespace.
 * @param {*} state JSON-compatible state.
 * @returns {string} The canonical text.
 */
export function CanonicalState(state)
{
    return canonicalGameJSON(state);
}

/**
 * Hashes state over its canonical JSON; key order never changes the hash.
 * @param {*} state JSON-compatible state.
 * @returns {string} The hex digest.
 */
export function HashState(state)
{
    return gameDigest(CanonicalState(state)).slice(DIGEST_LABEL.length);
}
