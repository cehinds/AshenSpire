// A file split into parts keeps one ratchet entry, so moving code between the parts never raises
// a count and a new hit in any part still does. Config: splitFrom.parts maps a part to its source.
import { posix } from 'node:path';

function partEntries(splitFrom)
{
    return Object.entries(splitFrom?.parts ?? {});
}

// A part is one file, or every file under a folder written with a trailing separator.
function isPart(path, part)
{
    return part.endsWith(posix.sep)
        ? path.startsWith(part)
        : path === part;
}

function addCounts(total, counts)
{
    const sum = { ...total };
    for (const [kind, found] of Object.entries(counts))
    {
        sum[kind] = (sum[kind] ?? 0) + found;
    }
    return sum;
}

/**
 * The file whose ratchet entry counts this path: the source it was split from, else itself.
 * @param {string} path Repo-relative POSIX path.
 * @param {{ parts?: Record<string, string> } | undefined} splitFrom The config's splitFrom.
 * @returns {string}
 */
export function SplitSourceOf(path, splitFrom)
{
    const match = partEntries(splitFrom).find(([part, source]) =>
    {
        return path === source || isPart(path, part);
    });
    return match?.[1] ?? path;
}

/**
 * Sums every part's numeric counts into its source file's entry; other files pass unchanged.
 * @param {Record<string, Record<string, number>>} measured Counts keyed by repo-relative path.
 * @param {{ parts?: Record<string, string> } | undefined} splitFrom The config's splitFrom.
 * @returns {Record<string, Record<string, number>>}
 */
export function FoldSplitCounts(measured, splitFrom)
{
    const folded = {};
    for (const [path, counts] of Object.entries(measured))
    {
        const source = SplitSourceOf(path, splitFrom);
        folded[source] = addCounts(folded[source], counts);
    }
    return folded;
}
