// A fake game window for the debug bridge, and a seeded fight to run in it.
import protocol from '../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createRunState } from '../../src/model/state.js';
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat } from '../../src/engine/runCombat.js';

export const ORIGIN = 'http://studio.test';
export const SEED = 11;
const EXPANSION_VERSION = 2;

export function FakeWindow()
{
    const posted = [];
    const listeners = [];
    const parent = {
        location: { origin: ORIGIN },
        postMessage: (message) => posted.push(message),
    };
    const win = {
        setTimeout: () => 0,
        parent,
        location: { origin: ORIGIN },
        document: {
            createElement: () => ({
                style: { setProperty() {} },
                remove() {},
            }),
            body: { append() {} },
        },
        addEventListener: (type, listener) => listeners.push(listener),
    };
    return { win, parent, posted, listeners };
}

export function SendToGame(fake, kind, payload)
{
    fake.listeners.forEach((listener) => listener({
        source: fake.parent,
        origin: ORIGIN,
        data: {
            channel: protocol.channel,
            version: protocol.version,
            kind,
            payload,
        },
    }));
}

export function SeededFight()
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: 'reaver',
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: ['wanderingSoldier'],
    });
}
