// Only the trusted catalog and fixed component renderer can supply executable code.
import { CheckDefinition } from '../studio/workspace/extensions/definition.js';
import { ComponentPackage } from '../studio/workspace/extensions/component.js';
import designer from '../studio/workspace/extensions/designer.json' with { type: 'json' };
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

/**
 * Build a registry local to the project. Documents can choose data, never a loader or a renderer.
 * @param {object} host Installed modules or a previous project snapshot.
 * @param {object} project Game being compiled.
 * @returns {object} The installed host augmented with validated declarative components.
 */
export function ProjectHost(host, project)
{
    const installed = host.installed ?? host;
    const definitions = project?.components;
    if (definitions === undefined)
    {
        return installed;
    }
    if (installed.native || !Array.isArray(definitions))
    {
        throw new Error(words.invalidComponents);
    }
    const signature = JSON.stringify(definitions);
    if (host.signature === signature)
    {
        return host;
    }
    const groups = new Map(installed.groups);
    const entries = [...installed.packages.values()];
    for (const data of definitions)
    {
        CheckDefinition(data);
        entries.push(ComponentPackage(data));
        groups.set(data.manifest.id, designer.package.group);
    }
    const registry = CreateProjectRegistry(entries);
    return {
        ...installed,
        installed,
        signature,
        groups,
        registry,
        packages: new Map(entries.map(item => [item.manifest.id, item])),
        catalog: registry.catalog(),
    };
}

/**
 * Enable an imported component and its dependencies together in an independent draft.
 * @param {object} host Workshop packages.
 * @param {object} project Current game.
 * @param {object} data Component designer document.
 * @returns {object} Verified game containing the new component as plain data.
 */
export function AttachComponent(
    host,
    project,
    data,
)
{
    const draft = structuredClone(project);
    draft.components ??= [];
    draft.components.push(structuredClone(data));
    const { registry } = ProjectHost(host, draft);
    const next = registry.toggle(
        draft,
        data.manifest.id,
        true,
    );
    Compile(host, next);
    if (!GameTransfer(next).portable)
    {
        throw new Error(words.fileSize);
    }
    return next;
}

export function Compile(source, project)
{
    const host = ProjectHost(source, project);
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
    return {
        host,
        entries,
        modules,
        scenes: entries.filter(item => item.module.mount),
    };
}

export function ReadGame(host, text)
{
    const project = JSON.parse(text);
    const current = ProjectHost(host, project).registry.upgrade(project);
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
