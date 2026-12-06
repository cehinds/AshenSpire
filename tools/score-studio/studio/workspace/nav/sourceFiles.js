// The source files Go to code and Game rules open in the Code view: read once from the page's own
// server, kept for the session, optionally saved via /__content/file, and tracked for diff/Explorer.
import explorer from '../config/explorerConfig.js';
import nav from '../config/nav.json' with { type: 'json' };
import contentApiConfig from '../../../contentEditor/contentApi.json' with { type: 'json' };
import { TextHash } from '../../../contentEditor/textHash.js';
import { ResolveLine } from '../../../../code-index/resolveLine.js';
import { EmitStudioEvent, StudioEventNames } from '../../studioEvents.js';

const { kinds, paths } = explorer;
const { source } = nav;
const texts = new Map();
const originalTexts = new Map();
const diskTexts = new Map();
const changedSources = new Set();
const NO_TEXT = undefined;
const LAST = -1;

/** True when a repo source path is an editable content JSON file writable via /__content/file. */
export function IsEditableSourcePath(file)
{
    if (!file || !file.endsWith(source.editableExtension))
    {
        return false;
    }
    return source.editableRoots.some((prefix) => file.startsWith(prefix));
}

/** The text of a source file once LoadSourceText has read it, or undefined before that. */
export function SourceTextOf(file)
{
    return texts.get(file) ?? NO_TEXT;
}

/** The initially loaded baseline text of a source file, or undefined. */
export function OriginalSourceTextOf(file)
{
    return originalTexts.get(file) ?? NO_TEXT;
}

/** True when a tracked source file differs from its initially loaded text or was marked changed. */
export function IsSourceChanged(file)
{
    if (changedSources.has(file))
    {
        return true;
    }
    return originalTexts.has(file) && texts.has(file) && originalTexts.get(file) !== texts.get(file);
}

/** All tracked source file paths that currently have changes. */
export function ChangedSourcePaths()
{
    const out = new Set(changedSources);
    for (const [file, text] of texts.entries())
    {
        if (originalTexts.has(file) && originalTexts.get(file) !== text)
        {
            out.add(file);
        }
    }
    return [...out];
}

/** Keeps the text of a source file (a test, Game rules, or a file read some other way). */
export function KeepSourceText(file, text, options = {})
{
    if (!originalTexts.has(file))
    {
        originalTexts.set(file, options.baseline ?? text);
    }
    if (!diskTexts.has(file) || options.savedToDisk)
    {
        diskTexts.set(file, text);
    }
    texts.set(file, text);
    if (options.changed === true)
    {
        changedSources.add(file);
    }
    else if (options.changed === false && originalTexts.get(file) === text)
    {
        changedSources.delete(file);
    }
}

/** Reads a repository file by its path from the root; resolves true when its text is kept. */
export async function LoadSourceText(file, forceReload = false)
{
    if (texts.has(file) && !forceReload)
    {
        return true;
    }
    const response = await fetch(new URL(`${source.rootUrl}${file}`, import.meta.url));
    if (!response.ok)
    {
        return false;
    }
    const loaded = await response.text();
    if (!originalTexts.has(file))
    {
        originalTexts.set(file, loaded);
    }
    diskTexts.set(file, loaded);
    texts.set(file, loaded);
    return true;
}

/** Saves an editable content JSON file via /__content/file and notifies Studio views. */
export async function SaveSourceText(file, text)
{
    if (!IsEditableSourcePath(file))
    {
        return { problem: contentApiConfig.messages.notEditable };
    }
    const baseText = diskTexts.get(file) ?? originalTexts.get(file) ?? texts.get(file) ?? '';
    const baseHash = await TextHash(baseText, contentApiConfig.hash.web);
    let response;
    try
    {
        response = await fetch(contentApiConfig.routes.file, {
            method: source.putMethod,
            headers: { [source.contentTypeHeader]: source.jsonContentType },
            body: JSON.stringify({ path: file, text, baseHash }),
        });
    }
    catch
    {
        return { problem: contentApiConfig.messages.noServer };
    }
    const body = await response.json().catch(() => ({ error: contentApiConfig.messages.noServer }));
    if (!response.ok || body.ok === false)
    {
        return { problem: body.error || contentApiConfig.messages.noServer };
    }
    const normalized = `${String(text).trimEnd()}${source.lineBreak}`;
    KeepSourceText(file, normalized, { savedToDisk: true, changed: true });
    EmitStudioEvent(StudioEventNames.content);
    return {
        problem: '',
        name: file.split(paths.separator).at(LAST),
    };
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
        changed: IsSourceChanged(file),
        generated: false,
    };
}
