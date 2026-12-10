// Source files opened in Code/Explorer: read from the local server, kept with normalized LF
// baselines, optionally written via /__content/file, and tracked for diff/Explorer highlights.
import explorer from '../config/explorerConfig.js';
import nav from '../config/nav.json' with { type: 'json' };
import contentApiConfig from '../../../contentEditor/contentApi.json' with { type: 'json' };
import { TextHash } from '../../../contentEditor/textHash.js';
import { ParseKeyedPath, ReadKeyText } from '../../../contentEditor/keyedPath.js';
import { ResolveLine } from '../../../../code-index/resolveLine.js';
import { EmitStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { GameWriters, RunGameWrite } from '../../projectWriteGuard.js';

const { kinds, paths } = explorer;
const { source } = nav;
const texts = new Map();
const originalTexts = new Map();
const diskTexts = new Map();
const changedSources = new Set();
const NO_TEXT = undefined;
const LAST = -1;

function normalizeText(raw)
{
    return String(raw ?? '')
        .replaceAll(`${source.carriageReturn}${source.lineBreak}`, source.lineBreak)
        .replaceAll(source.carriageReturn, source.lineBreak);
}

/** True when a repo source path is an editable content JSON file writable via /__content/file. */
export function IsEditableSourcePath(keyedFile)
{
    const file = ParseKeyedPath(keyedFile).file;
    if (!file || !file.endsWith(source.editableExtension))
    {
        return false;
    }
    if (source.excludedSuffixes.some((suffix) => file.endsWith(suffix)))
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

/** True when a tracked source file differs from its baseline or was marked changed. */
export function IsSourceChanged(file)
{
    if (changedSources.has(file))
    {
        return true;
    }
    return originalTexts.has(file)
        && texts.has(file)
        && originalTexts.get(file) !== texts.get(file);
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
    const normalized = normalizeText(text);
    const baseline = options.baseline !== undefined ? normalizeText(options.baseline) : normalized;
    if (!originalTexts.has(file))
    {
        originalTexts.set(file, baseline);
    }
    if (!diskTexts.has(file) || options.savedToDisk)
    {
        diskTexts.set(file, normalized);
    }
    texts.set(file, normalized);
    const differs = originalTexts.get(file) !== normalized;
    if (options.changed === true)
    {
        changedSources.add(file);
    }
    else if (options.changed === false || !differs)
    {
        changedSources.delete(file);
    }
}

// A keyed path (file.json#key) is read as the key's value, its own JSON document.
async function fetchSourceText(keyedFile)
{
    const target = ParseKeyedPath(keyedFile);
    const response = await fetch(new URL(`${source.rootUrl}${target.file}`, import.meta.url));
    if (!response.ok)
    {
        return null;
    }
    const raw = await response.text();
    if (target.key === undefined)
    {
        return raw;
    }
    try
    {
        return ReadKeyText(raw, target);
    }
    catch
    {
        return null;
    }
}

/** Reads a repository file by its path from the root; resolves true when its text is kept. */
export async function LoadSourceText(file, forceReload = false)
{
    if (texts.has(file) && !forceReload)
    {
        return true;
    }
    const raw = await fetchSourceText(file);
    if (raw === null)
    {
        return false;
    }
    const normalized = normalizeText(raw);
    if (!originalTexts.has(file))
    {
        originalTexts.set(file, normalized);
    }
    diskTexts.set(file, raw);
    texts.set(file, normalized);
    return true;
}

/** Saves an editable content JSON file via /__content/file and notifies Studio views. */
export function SaveSourceText(file, text)
{
    return RunGameWrite(
        GameWriters.sourceFileSave,
        () => writeSourceText(file, text),
        (refusedText) => ({ problem: refusedText }),
    );
}

async function writeSourceText(file, text)
{
    if (!IsEditableSourcePath(file))
    {
        return {
            problem: contentApiConfig.messages.notEditable.replace(source.pathToken, file),
        };
    }
    const baseDisk = diskTexts.get(file) ?? originalTexts.get(file) ?? texts.get(file) ?? '';
    const baseHash = await TextHash(baseDisk, contentApiConfig.hash.web);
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
        if (body.stale)
        {
            await LoadSourceText(file, true);
        }
        return { problem: body.error || contentApiConfig.messages.noServer };
    }
    // A keyed save returns the canonical text the file now holds; it is the next save's base.
    const savedText = body.text ?? text;
    const normalized = `${normalizeText(savedText).trimEnd()}${source.lineBreak}`;
    const changed = originalTexts.has(file) ? originalTexts.get(file) !== normalized : true;
    KeepSourceText(file, normalized, {
        savedToDisk: true,
        changed,
    });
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
