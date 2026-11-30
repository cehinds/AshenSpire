// Resolves `extends` in authored content files for the build tools, from the templates JSON.
// A file no kind names passes through untouched, so content without templates builds as before.
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    EXTENDS_KEY,
    ExtendsResolver,
} from '../../src/config/extendsMerge.js';
import { ExtendsMessage } from '../../src/model/extendsMessage.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEXT_ENCODING = 'utf8';
const BACKSLASH = /\\/g;
const FORWARD_SLASH = '/';
const FILE_SEPARATOR = ': ';
const LINE_BREAK = '\n';

export const CONTENT_TEMPLATES_PATH = 'games/ashenspire/templates.json';

function readTemplates(root)
{
    return JSON.parse(readFileSync(join(root, CONTENT_TEMPLATES_PATH), TEXT_ENCODING));
}

function repoPath(root, path)
{
    return relative(root, resolve(root, path)).replace(BACKSLASH, FORWARD_SLASH);
}

function kindFor(config, path)
{
    const folderOf = path.slice(0, path.lastIndexOf(FORWARD_SLASH));
    return Object.values(config.kinds).find((kind) =>
    {
        return kind.files?.includes(path) || kind.folder === folderOf;
    }) || null;
}

function failOn(problems, config, path)
{
    if (problems.length === 0)
    {
        return;
    }
    const lines = problems.map((found) =>
    {
        return `${path}${FILE_SEPARATOR}${ExtendsMessage(found, config.messages)}`;
    });
    throw new Error(lines.join(LINE_BREAK));
}

// True when any entry names a template, so callers can keep untemplated data as authored.
export function UsesTemplates(entries)
{
    const list = Array.isArray(entries)
        ? entries
        : [entries];
    return list.some((entry) =>
    {
        return entry?.[EXTENDS_KEY] !== undefined;
    });
}

// A file's array of entries with templates merged in; throws plain messages on a problem.
// Files without `extends` return before the templates file is read, so most builds never read it.
export function ResolveContentEntries(path, entries, root = ROOT)
{
    if (!Array.isArray(entries) || !UsesTemplates(entries))
    {
        return entries;
    }
    const config = readTemplates(root);
    const filePath = repoPath(root, path);
    const kind = kindFor(config, filePath);
    if (!kind)
    {
        return entries;
    }
    const resolver = new ExtendsResolver(kind.templates);
    const { values, problems } = resolver.ResolveAll(entries, kind.keyField);
    failOn(problems, config, filePath);
    return values;
}

// One file that is a single entry (an enemy sheet) with its template merged in.
export function ResolveContentEntry(path, entry, root = ROOT)
{
    if (!UsesTemplates(entry))
    {
        return entry;
    }
    const config = readTemplates(root);
    const filePath = repoPath(root, path);
    const kind = kindFor(config, filePath);
    if (!kind)
    {
        return entry;
    }
    const id = entry[kind.keyField] ?? filePath;
    const { value, problems } = new ExtendsResolver(kind.templates).Resolve(entry, id);
    failOn(problems, config, filePath);
    return value;
}

// A content file read the way the game sees it: a list resolves per entry, a sheet as one entry.
// Readers that write the file back must keep reading it raw.
export function ReadResolvedContent(path, root = ROOT)
{
    const parsed = JSON.parse(readFileSync(resolve(root, path), TEXT_ENCODING));
    return Array.isArray(parsed)
        ? ResolveContentEntries(path, parsed, root)
        : ResolveContentEntry(path, parsed, root);
}
