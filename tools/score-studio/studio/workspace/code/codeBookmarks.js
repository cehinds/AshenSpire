// Per-file line bookmarks for the Code editor: pure store with toggle and cyclic prev/next jumps.
import config from './codeBookmarks.json' with { type: 'json' };

const { zero, one } = config;
const bookmarksByPath = new Map();

function sortedLines(path)
{
    const set = bookmarksByPath.get(path);
    if (!set || !set.size)
    {
        return [];
    }
    return [...set].sort((left, right) => left - right);
}

/** Toggles a 1-based line bookmark on `path`; returns true if now bookmarked. */
export function ToggleBookmark(path, line)
{
    if (!path || !Number.isInteger(line) || line < one)
    {
        return false;
    }
    let set = bookmarksByPath.get(path);
    if (!set)
    {
        set = new Set();
        bookmarksByPath.set(path, set);
    }
    if (set.has(line))
    {
        set.delete(line);
        if (!set.size)
        {
            bookmarksByPath.delete(path);
        }
        return false;
    }
    set.add(line);
    return true;
}

/** True when 1-based `line` is bookmarked in `path`. */
export function HasBookmark(path, line)
{
    return Boolean(bookmarksByPath.get(path)?.has(line));
}

/** Sorted 1-based bookmarked line numbers for `path`. */
export function BookmarksOf(path)
{
    return sortedLines(path);
}

/** Next bookmarked line after `currentLine` (wrapping to the first), or null if none. */
export function NextBookmark(path, currentLine)
{
    const lines = sortedLines(path);
    if (!lines.length)
    {
        return null;
    }
    return lines.find((line) => line > currentLine) ?? lines[zero];
}

/** Previous bookmarked line before `currentLine` (wrapping to the last), or null if none. */
export function PrevBookmark(path, currentLine)
{
    const lines = sortedLines(path);
    if (!lines.length)
    {
        return null;
    }
    for (let index = lines.length - one; index >= zero; index -= one)
    {
        if (lines[index] < currentLine)
        {
            return lines[index];
        }
    }
    return lines[lines.length - one];
}

/** Test seam: clears all stored bookmarks. */
export function ResetBookmarks()
{
    bookmarksByPath.clear();
}
