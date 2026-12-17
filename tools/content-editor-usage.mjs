// Where used: every saved game entry that names an id, for Score Studio and later sections.
// Files to scan come from whereUsed.json; each file's index is cached until it changes or is saved.
import { readFileSync, statSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiMessage } from './content-editor-config.mjs';
import { CONTENT_STATUS, ContentError } from './content-editor-error.mjs';
import { IndexUsageFile } from './content-editor-usage-scan.mjs';
import { ParseKeyedPath } from './lib/gameSettings.mjs';

const SETTINGS_PATH = fileURLToPath(
    new URL('./score-studio/contentEditor/whereUsed.json', import.meta.url),
);
const TEXT_ENCODING = 'utf8';
const MISSING_FILE_CODE = 'ENOENT';
const FOLDER_SEPARATOR = '/';
const BACKSLASH = /\\/g;
const STAMP_SEPARATOR = ':';
const NO_USES = new Map();

const indexes = new Map();
let loadedSettings = null;

function slashPath(path)
{
    return String(path || '').replace(BACKSLASH, FOLDER_SEPARATOR);
}

function isListedFile(name, settings)
{
    return name.endsWith(settings.fileExtension) && !name.startsWith(settings.hiddenPrefix);
}

function groupFileSources(settings)
{
    const groups = new Map();
    for (const source of settings.usageSources.filter((candidate) => candidate.file))
    {
        if (!groups.has(source.file))
        {
            groups.set(source.file, []);
        }
        groups.get(source.file).push(source);
    }
    return [...groups].map(([file, sources]) =>
    {
        return {
            file,
            sources,
        };
    });
}

async function folderFiles(
    root,
    source,
    settings,
)
{
    const names = await readdir(resolve(root, source.folder)).catch(() => []);
    return names
        .filter((name) => isListedFile(name, settings))
        .sort()
        .map((name) =>
        {
            return {
                file: `${source.folder}${FOLDER_SEPARATOR}${name}`,
                folderFileName: name,
                sources: [source],
            };
        });
}

// whereUsed.json as saved now; rereading it on change means a new source needs no restart.
export function UsageSettings()
{
    const stamp = statSync(SETTINGS_PATH).mtimeMs;
    if (loadedSettings?.stamp !== stamp)
    {
        const settings = JSON.parse(readFileSync(SETTINGS_PATH, TEXT_ENCODING));
        loadedSettings = {
            stamp,
            settings,
        };
    }
    return loadedSettings.settings;
}

function missingFileStamp(error)
{
    if (error.code !== MISSING_FILE_CODE)
    {
        throw error;
    }
    return null;
}

export class UsageIndex
{
    // `settings` defaults to whereUsed.json, followed as it changes; tests pass their own.
    constructor(root, settings = null)
    {
        this.root = root;
        this.fixedSettings = settings;
        this.cache = new Map();
    }

    CurrentSettings()
    {
        const settings = this.fixedSettings || UsageSettings();
        if (settings !== this.settings)
        {
            this.settings = settings;
            this.cache.clear();
        }
        return settings;
    }

    async Stamp(file)
    {
        const { file: diskFile } = ParseKeyedPath(file);
        const info = await stat(resolve(this.root, diskFile)).catch(missingFileStamp);
        return info
            ? `${info.mtimeMs}${STAMP_SEPARATOR}${info.size}`
            : null;
    }

    async ParseFile(file)
    {
        const { file: diskFile, key } = ParseKeyedPath(file);
        const text = await readFile(resolve(this.root, diskFile), TEXT_ENCODING);
        try
        {
            const parsed = JSON.parse(text);
            return key === undefined
                ? parsed
                : parsed[key];
        }
        catch (error)
        {
            const words = {
                path: file,
                error: error.message,
            };
            const message = ApiMessage('usageBadFile', words);
            throw new ContentError(CONTENT_STATUS.serverError, message);
        }
    }

    async FileUses(fileSources)
    {
        const stamp = await this.Stamp(fileSources.file);
        if (!stamp)
        {
            return NO_USES;
        }
        const cached = this.cache.get(fileSources.file);
        if (cached?.stamp === stamp)
        {
            return cached.uses;
        }
        const root = await this.ParseFile(fileSources.file);
        const uses = IndexUsageFile({ ...fileSources, root }, this.settings);
        this.cache.set(fileSources.file, { stamp, uses });
        return uses;
    }

    async FileSources()
    {
        const folderSources = this.settings.usageSources.filter((source) => source.folder);
        const folders = await Promise.all(folderSources.map((source) =>
        {
            return folderFiles(
                this.root,
                source,
                this.settings,
            );
        }));
        return [
            ...groupFileSources(this.settings),
            ...folders.flat(),
        ];
    }

    // The `{ kind, name, file, key, fields }` of every saved entry that names `id`.
    async Find(id)
    {
        if (!id)
        {
            throw new ContentError(CONTENT_STATUS.badRequest, ApiMessage('noUsageId'));
        }
        this.CurrentSettings();
        const fileSources = await this.FileSources();
        const perFile = await Promise.all(fileSources.map((sources) => this.FileUses(sources)));
        return perFile.flatMap((uses) => uses.get(id) || []);
    }

    // A saved file is reindexed on the next Find even when its size and time look unchanged.
    Forget(file)
    {
        this.cache.delete(slashPath(file));
    }
}

// The shared index for one repo root, so every caller reuses the same cache.
export function UsageIndexFor(root)
{
    if (!indexes.has(root))
    {
        indexes.set(root, new UsageIndex(root));
    }
    return indexes.get(root);
}

export function WhereUsed(root, id)
{
    return UsageIndexFor(root).Find(id);
}

export function ForgetUsage(root, file)
{
    UsageIndexFor(root).Forget(file);
}
