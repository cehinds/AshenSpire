// Finds the uiStrings ids code asks for by name and the {tokens} each call passes, per form.
// The Wording section uses it to flag a row whose tokens no longer match its callers.
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { CONTENT_API } from './content-editor-config.mjs';
import { NextCode, ObjectLiteralKeys } from './content-editor-source-scan.mjs';

const TEXT_ENCODING = 'utf8';
const ARGUMENT_SEPARATOR = ',';
const OBJECT_START = '{';
const CALL_END = ')';
const NAME_ESCAPE = /[$]/g;
const ESCAPED_NAME = '\\$&';
const GLOBAL_FLAG = 'g';
const IMPORT_ALIAS = /\b([\w$]+)\s+as\s+([\w$]+)\b/g;
// A second argument that passes nothing, as a missing one does.
const NO_TOKENS_ARGUMENT = /(?:null|undefined)\s*[,)]/y;

function callPattern(callNames)
{
    const names = callNames.map((name) => name.replace(NAME_ESCAPE, ESCAPED_NAME)).join('|');
    return new RegExp(`(?<![\\w$.])(${names})\\(\\s*(['"])([\\w.-]+)\\2\\s*([,)])`, GLOBAL_FLAG);
}

// `calls` plus each `name as alias` the text imports, so an aliased lookup reads the same form.
function withAliases(text, calls)
{
    const aliased = { ...calls };
    for (const [, name, alias] of text.matchAll(IMPORT_ALIAS))
    {
        if (Object.hasOwn(calls, name))
        {
            aliased[alias] = calls[name];
        }
    }
    return aliased;
}

// The tokens a call passes after its id: closed and empty for no second argument, open when the
// second argument is not an object literal the scanner can read.
function passedTokens(
    text,
    afterId,
    ending,
)
{
    const none = {
        keys: [],
        open: false,
    };
    if (ending === CALL_END)
    {
        return none;
    }
    const start = NextCode(text, afterId);
    NO_TOKENS_ARGUMENT.lastIndex = start;
    if (text[start] === CALL_END || NO_TOKENS_ARGUMENT.test(text))
    {
        return none;
    }
    if (text[start] !== OBJECT_START)
    {
        return {
            keys: [],
            open: true,
        };
    }
    return ObjectLiteralKeys(text, start);
}

function emptyUsage()
{
    return {
        sites: 0,
        open: false,
        tokens: [],
        always: null,
    };
}

function addSite(usage, site)
{
    usage.sites += 1;
    usage.open = usage.open || site.open;
    usage.tokens = [...new Set([...usage.tokens, ...site.keys])].sort();
    usage.always = usage.always === null
        ? [...site.keys].sort()
        : usage.always.filter((key) => site.keys.includes(key));
}

function isScannedFile(path, settings)
{
    const segments = path.split(sep);
    const skipped = segments.some((segment) => settings.skipFolders.includes(segment));
    return !skipped && settings.extensions.includes(extname(path));
}

async function sourceFiles(root, settings)
{
    const lists = await Promise.all(settings.roots.map(async (folder) =>
    {
        const entries = await readdir(join(root, folder), { recursive: true });
        return entries
            .map((entry) => join(folder, entry))
            .filter((path) => isScannedFile(path, settings));
    }));
    return lists.flat();
}

// Every lookup in one source text as { id, form, keys, open }.
export function ScanStringCalls(text, configuredCalls)
{
    const calls = withAliases(text, configuredCalls);
    const pattern = callPattern(Object.keys(calls));
    const sites = [];
    for (const match of text.matchAll(pattern))
    {
        const [
            whole,
            callName,
            ,
            id,
            ending,
        ] = match;
        const afterId = match.index + whole.length;
        const passed = passedTokens(
            text,
            afterId,
            ending,
        );
        sites.push({
            id,
            form: calls[callName],
            keys: passed.keys,
            open: passed.open,
        });
    }
    return sites;
}

// { ids: { id: { form: { sites, open, tokens, always } } } } over the configured source roots;
// `tokens` is every key any call passes and `always` the keys every call passes.
export function SummariseStringCalls(sites)
{
    const ids = {};
    for (const site of sites)
    {
        ids[site.id] ??= {};
        ids[site.id][site.form] ??= emptyUsage();
        addSite(ids[site.id][site.form], site);
    }
    return { ids };
}

export async function ReadStringUsage(root, settings = CONTENT_API.stringUsage)
{
    const files = await sourceFiles(root, settings);
    const texts = await Promise.all(files.map((path) => readFile(join(root, path), TEXT_ENCODING)));
    const sites = texts.flatMap((text) => ScanStringCalls(text, settings.calls));
    return SummariseStringCalls(sites);
}
