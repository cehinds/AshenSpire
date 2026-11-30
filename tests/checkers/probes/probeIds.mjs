// tests/checkers/probes/probeIds.mjs — how a probe id names its kind, as `<kind>.<name>`.
// It loads no probe, so the suite rules and Score Studio read kinds without node modules.

import TemplateConfig from '../templates/templates.json' with { type: 'json' };

const PROBE_CONFIG = TemplateConfig.probes;

export const ProbeKinds = Object.freeze(Object.fromEntries(PROBE_CONFIG.kinds
    .map(kind => [kind, kind])));

export const ExpectedProbeKinds = Object.freeze([...PROBE_CONFIG.expectedKinds]);

export const OracleOptOut = PROBE_CONFIG.oracleOptOut;

export function ProbeId(kind, name)
{
    return `${kind}${PROBE_CONFIG.kindSeparator}${name}`;
}

export function ProbeKind(id)
{
    return String(id).split(PROBE_CONFIG.kindSeparator)[0];
}

export function MemoKey(id, args)
{
    return `${id}${PROBE_CONFIG.memoKeySeparator}${JSON.stringify(args)}`;
}
