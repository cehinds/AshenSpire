// tests/checkers/literalRatchet.mjs — no scanned file holds more literals than its allowlist max.
// Every config is one allowlist; its scan rules and maxes decide everything, so one result per file.

import { FindOverMax, MeasureFiles } from '../../tools/score-studio-literal-baseline.mjs';

const NO_LITERALS = 0;

// A file with no entry may hold no literals, even in an allowlist that lists every file.
function cappedAllowlist(allowlist)
{
    return {
        ...allowlist,
        scan: {
            ...allowlist.scan,
            unlistedMax: allowlist.scan.unlistedMax ?? NO_LITERALS,
        },
    };
}

function overLines(allowlist, root)
{
    const capped = cappedAllowlist(allowlist);
    const measured = MeasureFiles(capped.scan, root);
    return Object.entries(measured).map(([path, counts]) =>
    {
        const [line] = FindOverMax({ [path]: counts }, capped);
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
