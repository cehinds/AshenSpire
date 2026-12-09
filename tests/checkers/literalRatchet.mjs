// tests/checkers/literalRatchet.mjs — no scanned file holds more literals than its allowlist max.
// Every config is one allowlist; its scan rules and maxes decide everything, so one result per file.

import { FindOverMax, MeasureFiles } from '../../tools/score-studio-literal-baseline.mjs';

function overLines(allowlist, root)
{
    const measured = MeasureFiles(allowlist.scan, root);
    return Object.entries(measured).map(([path, counts]) =>
    {
        const [line] = FindOverMax({ [path]: counts }, allowlist);
        return {
            name: line ?? path,
            ok: line === undefined,
            detail: line ?? path,
        };
    });
}

export function Check({
    configs,
    root,
})
{
    const allowlists = Object.values(configs).flat();
    return allowlists.flatMap(entry => overLines(entry.data, root));
}
