// tests/checkers/shadows.mjs — template versions of legacy suites, in `shadowSuites`.
// No lane runs a shadow; tests/checker-parity.test.mjs runs each beside the suite it shadows.

const SHADOWS_KEY = 'shadowSuites';
const SUITES_KEY = 'suites';
const NOTE_KEY = '$note';

function isEntryKey(key)
{
    return key !== NOTE_KEY;
}

/** Each shadow as { id, shadow }, in registry order. */
export function ShadowList(registry)
{
    const shadows = registry?.[SHADOWS_KEY] ?? {};
    return Object.entries(shadows)
        .filter(([id]) => isEntryKey(id))
        .map(([id, shadow]) => ({
            id,
            shadow,
        }));
}

export function ShadowedSuite(registry, shadow)
{
    const legacy = registry?.[SUITES_KEY]?.[shadow?.shadowOf];
    if (!legacy)
    {
        throw new Error(`shadow of ${JSON.stringify(shadow?.shadowOf)} names no suite`);
    }
    return legacy;
}

// A shadow keeps its legacy suite's lane, switch and configs, and its criteria when it has none.
export function ShadowSuite(registry, shadow)
{
    const { check: legacyCheck, ...kept } = ShadowedSuite(registry, shadow);
    const suite = {
        ...kept,
        template: shadow.template,
        configs: shadow.configs ?? kept.configs,
        criteria: shadow.criteria ?? kept.criteria,
    };
    if (shadow.parts !== undefined)
    {
        suite.parts = shadow.parts;
    }
    return suite;
}
