// Project JSON can select an installed ID. Only the trusted catalog can choose executable code.
import { CreateProjectRegistry } from '../../../engine/core/projects/registry.js';
import catalog from './catalog.json' with { type: 'json' };
import config from './workshop.json' with { type: 'json' };

const { words } = config;

export async function LoadPackages(native = false, entries = catalog.packages)
{
    const sources = entries.filter(entry => Boolean(entry.native) === native);
    const loaded = await Promise.all(sources.map(entry => import(new URL(entry.source, import.meta.url).href)));
    const packages = loaded.flatMap(entry => entry.packages);
    const registry = CreateProjectRegistry(packages);
    const groups = new Map();
    loaded.forEach((entry, index) =>
    {
        for (const item of entry.packages)
        {
            groups.set(item.manifest.id, sources[index].group);
        }
    });
    return {
        registry,
        groups,
        native,
        packages: new Map(packages.map(item => [item.manifest.id, item])),
        catalog: registry.catalog(),
        styles: sources.filter(entry => entry.style).map(entry => new URL(entry.style, import.meta.url)),
    };
}

export function Compile(host, project)
{
    if ((project?.id === catalog.native.id) !== host.native)
    {
        throw new Error(words.restricted);
    }
    const entries = host.registry.resolve(project);
    const modules = new Map(entries.map(({ module, settings }) => [module.manifest.id, settings]));
    const errors = [];
    for (const { module, settings } of entries)
    {
        if (module.validate)
        {
            const issues = module.validate(structuredClone({ settings, modules }));
            for (const message of issues)
            {
                errors.push([module.manifest.label, message].join(config.join));
            }
        }
    }
    if (errors.length)
    {
        throw new Error(errors.join(config.break));
    }
    return { entries, modules, scenes: entries.filter(item => item.module.mount) };
}

export function ReadGame(host, text)
{
    const project = JSON.parse(text);
    const current = host.registry.upgrade(project);
    Compile(host, current);
    return current;
}

/**
 * Enforce the shared upload limit before decoding player and editor files.
 * @param {object} host Workshop host.
 * @param {Blob} file Project file.
 * @returns {Promise<object>} Upgraded project.
 */
export async function ReadGameFile(host, file)
{
    if (file.size > config.limit)
    {
        throw new Error(words.fileSize);
    }
    return ReadGame(host, await file.text());
}

/**
 * Prefer readable JSON, with compact JSON for projects near the UTF-8 limit.
 * @param {object} project Source document.
 * @returns {object} Exact download text and its transfer eligibility.
 */
export function GameTransfer(project)
{
    const pretty = JSON.stringify(project, null, config.indent);
    if (new Blob([pretty]).size <= config.limit)
    {
        return { text: pretty, portable: true };
    }
    const text = JSON.stringify(project);
    return { text, portable: new Blob([text]).size <= config.limit };
}

export function ProjectKey(id)
{
    return config.storage + id;
}

export function OpenSource(storage, id)
{
    return storage.getItem(ProjectKey(id));
}

export function SaveGame(host, storage, project, previous)
{
    Compile(host, project);
    const id = project.id;
    if (OpenSource(storage, id) !== previous)
    {
        throw new Error(words.stale);
    }
    const { text: next } = GameTransfer(project);
    storage.setItem(ProjectKey(id), next);
    if (OpenSource(storage, id) !== next)
    {
        throw new Error(words.stale);
    }
    return next;
}

export function SavedGames(storage)
{
    const result = [];
    for (let i = 0; i < storage.length; i++)
    {
        const key = storage.key(i);
        if (!key?.startsWith(config.storage))
        {
            continue;
        }
        const id = key.slice(config.storage.length);
        if (id !== catalog.native.id)
        {
            try
            {
                const data = JSON.parse(storage.getItem(key));
                const name = typeof data?.name === typeof '' && data.name.trim() ? data.name : id;
                result.push({ id, name });
            }
            catch
            {
                result.push({ id, name: id });
            }
        }
    }
    return result.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}
