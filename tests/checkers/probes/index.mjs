// tests/checkers/probes/index.mjs — the probe ids a template's criteria may call.
// A probe is Probe({ configs, root, args }) and returns one value, memoised for one suite run.

import { DeriveProbes } from './derive.mjs';
import { JsonProbes } from './json.mjs';
import { MemoKey, ProbeId, ProbeKinds } from './probeIds.mjs';

const NO_ARGS = Object.freeze({});

// Each kind's probes join under `<kind>.<name>`; a repeated id fails here, before any run.
export function ComposeProbes(byKind)
{
    const composed = {};
    for (const [kind, probes] of Object.entries(byKind))
    {
        for (const [name, probe] of Object.entries(probes))
        {
            const id = ProbeId(kind, name);
            if (id in composed)
            {
                throw new Error(`probe ${id} is registered twice`);
            }
            composed[id] = probe;
        }
    }
    return Object.freeze(composed);
}

export const Probes = ComposeProbes({
    [ProbeKinds.json]: JsonProbes,
    [ProbeKinds.derive]: DeriveProbes,
});

function calledProbe(probes, id)
{
    const probe = probes[id];
    if (typeof probe !== 'function')
    {
        throw new Error(`unknown probe ${JSON.stringify(id)}`);
    }
    return probe;
}

/** A caller for one suite run: Call(id, args) runs a probe once per (id, args) and reuses it. */
export function CreateProbeCaller({
    configs,
    root,
    probes = Probes,
})
{
    const memo = new Map();
    return Object.freeze({
        Call(id, args = NO_ARGS)
        {
            const key = MemoKey(id, args);
            if (!memo.has(key))
            {
                const probe = calledProbe(probes, id);
                memo.set(
                    key,
                    probe({
                        configs,
                        root,
                        args,
                    }),
                );
            }
            return memo.get(key);
        },
    });
}
