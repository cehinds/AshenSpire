// Collects the commands the game ran, in order, with a digest of the events each one gave. The
// recorder keeps one for the fight on screen; a replay is judged by comparing digests. It reads
// the game's messages and nothing else, so the tests feed it plain messages.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playWatch.json' with { type: 'json' };

const { toStudio } = protocol;
const { replay } = config;
const HEX_BASE = 16;
const MASK = 0xFFFFFFFF;
const recordedUngated = new Set(protocol.gate.recordedUngatedIntents);
const NO_DIGEST = '';
const START = 0;

/** A short fingerprint of an events list; two identical event streams give the same one. */
export function DigestEvents(events)
{
    const text = JSON.stringify(events ?? []);
    let hash = replay.digestSeed;
    for (let at = START; at < text.length; at += 1)
    {
        hash = Math.imul(hash ^ text.charCodeAt(at), replay.digestPrime) & MASK;
    }
    return (hash >>> START).toString(HEX_BASE);
}

/** True when the intent is one the player's step counts: not an ungated one. */
export function IsGatedIntent(intent)
{
    return !protocol.gate.ungatedIntents.includes(intent?.type);
}

/** A collector of the commands of one fight. */
export function CreateCollector()
{
    let commands = [];
    let lastSeq = null;

    return {
        /** Feeds one game message; returns true when it changed the list. */
        Feed(kind, payload)
        {
            if (kind === toStudio.command)
            {
                const skipped = payload.housekeeping && !recordedUngated.has(payload.intent?.type);
                if (skipped || payload.error)
                {
                    lastSeq = null;
                    return false;
                }
                commands.push({
                    intent: payload.intent,
                    digest: NO_DIGEST,
                });
                lastSeq = payload.seq;
                return true;
            }
            if (kind === toStudio.events && payload.seq === lastSeq)
            {
                commands.at(-1).digest = DigestEvents(payload.events);
                return true;
            }
            return false;
        },

        Reset()
        {
            commands = [];
            lastSeq = null;
        },

        /** Keeps the first `count` commands: the fight went back to that point. */
        Truncate(count)
        {
            commands = commands.slice(START, count);
            lastSeq = null;
        },

        /** The commands so far: [{ intent, digest }]. */
        Commands()
        {
            return commands.map((command) => ({ ...command }));
        },
    };
}
