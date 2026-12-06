// The source files Go to code opens in the Code view: read once from the page's own server, kept
// for the session, and listed in the shape the explorer gives its files.
import explorer from '../config/explorerConfig.js';
import nav from '../config/nav.json' with { type: 'json' };
import { ResolveLine } from '../../../../code-index/resolveLine.js';

const { kinds, paths } = explorer;
const texts = new Map();
const NO_TEXT = undefined;
const LAST = -1;

/** The text of a source file once LoadSourceText has read it, or undefined before that. */
export function SourceTextOf(file)
{
    return texts.get(file) ?? NO_TEXT;
}

/** Keeps the text of a source file (a test, or a file read some other way). */
export function KeepSourceText(file, text)
{
    texts.set(file, text);
}

/** Reads a repository file by its path from the root; resolves true when its text is kept. */
export async function LoadSourceText(file)
{
    if (texts.has(file))
    {
        return true;
    }
    const response = await fetch(new URL(`${nav.source.rootUrl}${file}`, import.meta.url));
    if (!response.ok)
    {
        return false;
    }
    texts.set(file, await response.text());
    return true;
}

/**
 * The line an index place names in its file's current text, or null when the text no longer
 * holds it (or has not been read). The index keeps anchors, so edits never stale it.
 */
export function LineOfPlace(place)
{
    const text = SourceTextOf(place.file);
    return text === NO_TEXT
        ? null
        : ResolveLine(text, place.anchor);
}

/** The explorer's file record for a source file, the shape the Code view's tabs take. */
export function SourceFileRecord(file)
{
    const name = file.split(paths.separator).at(LAST);
    return {
        path: file,
        name,
        label: name,
        kind: kinds.source,
        ref: file,
        changed: false,
        generated: false,
    };
}
