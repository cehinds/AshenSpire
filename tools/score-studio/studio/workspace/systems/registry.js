// Only application code supplies implementations. JSON selects by contract,
// provider ID and version. A failed install never publishes a partial registry.
import config from './systems.json' with { type: 'json' };
import worlds from '../worldStyles.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const { words } = config;
const scenes = worlds.screenChoices.map(({ value, label }) => ({ value, label }));
const fields = config.groups.flatMap(group => group.fields);
const contributions = new Set();

function isName(value)
{
    return typeof value === typeof '' && Boolean(value.trim());
}

function validReference(reference)
{
    const { slot, id, version } = reference ?? {};
    return isName(slot) && isName(id) && Number.isSafeInteger(version) && version >= 1;
}

function fail(message, ...detail)
{
    throw new Error([message, ...detail].join(author.separator));
}

function lookup(table, slot, id, version)
{
    const provider = table.get(slot)?.get(id);
    if (!provider || provider.version !== version)
    {
        fail(words.unknown, slot, id, version);
    }
    return provider;
}

function verify(table)
{
    const pending = new Set();
    const visited = new Set();
    function visit(provider)
    {
        if (visited.has(provider))
        {
            return;
        }
        if (pending.has(provider))
        {
            fail(words.cycle, provider.slot, provider.id);
        }
        pending.add(provider);
        for (const dependency of provider.requires)
        {
            visit(lookup(table, dependency.slot, dependency.id, dependency.version));
        }
        pending.delete(provider);
        visited.add(provider);
    }
    for (const implementations of table.values())
    {
        implementations.forEach(visit);
    }
}

function copyTable(source)
{
    return new Map([...source].map(([slot, providers]) => [slot, new Map(providers)]));
}

export class ProviderRegistry
{
    #slots = new Map();

    install(entries)
    {
        const draft = copyTable(this.#slots);
        const installed = [];
        for (const { slot, id, run, version = config.providerVersion, requires = [] } of entries)
        {
            const valid = validReference({ slot, id, version }) && run instanceof Function;
            if (!valid || !Array.isArray(requires) || !requires.every(validReference))
            {
                fail(words.invalid, slot, id);
            }
            const providers = draft.get(slot) ?? new Map();
            if (providers.has(id))
            {
                fail(words.duplicate, slot, id);
            }
            const entry = { slot, id, run, version, requires: structuredClone(requires) };
            providers.set(id, entry);
            installed.push(entry);
            draft.set(slot, providers);
        }
        verify(draft);
        this.#slots = draft;
        return () => this.#uninstall(installed);
    }

    #uninstall(entries)
    {
        const draft = copyTable(this.#slots);
        for (const entry of entries)
        {
            const group = draft.get(entry.slot);
            if (group?.get(entry.id) === entry)
            {
                group.delete(entry.id);
            }
        }
        verify(draft);
        this.#slots = draft;
    }

    has(slot, id, version = config.providerVersion)
    {
        return this.#slots.get(slot)?.get(id)?.version === version;
    }

    resolve(slot, id, version = config.providerVersion)
    {
        return lookup(this.#slots, slot, id, version).run;
    }

    describe(slot, id, version = config.providerVersion)
    {
        const provider = lookup(this.#slots, slot, id, version);
        return { slot, id, version, requires: structuredClone(provider.requires) };
    }

    versions()
    {
        return [...this.#slots.values()].flatMap(group =>
            [...group.values()].map(({ slot, id, version }) => ({ slot, id, version })));
    }
}

export const StudioProviders = new ProviderRegistry();

export function RegisterProviders(registry, providers)
{
    return registry.install(Object.entries(providers).flatMap(([slot, group]) =>
        Object.entries(group).map(([id, run]) => ({ slot, id, run }))));
}

export function BuiltInOptions(field)
{
    return field.slot === config.slots.themes ? scenes : field.options ?? [];
}

export function ExtensionOptions(slot)
{
    return [...contributions]
        .filter(item => item.slot === slot)
        .map(({ id, label }) => ({ value: id, label }));
}

// A trusted module binds a data-only manifest to named functions. Choices become
// available in the profile editor only after every implementation has resolved.
export function InstallExtension(manifest, handlers)
{
    if (manifest?.version !== config.providerVersion || !Array.isArray(manifest.providers)
        || !manifest.providers.length)
    {
        fail(words.unsupported);
    }
    const entries = manifest.providers.map(entry =>
    {
        const { slot, id, version, label, requires } = entry ?? {};
        const field = fields.find(item => item.slot === slot);
        if (!field?.slot || version !== config.providerVersion
            || BuiltInOptions(field).some(option => option.value === id)
            || !isName(label) || !isName(id) || !handlers || !Object.hasOwn(handlers, id))
        {
            fail(words.invalid, slot, id);
        }
        return { slot, id, label, version, requires, run: handlers[id] };
    });
    const remove = StudioProviders.install(entries);
    entries.forEach(entry => contributions.add(entry));
    return () =>
    {
        remove();
        entries.forEach(entry => contributions.delete(entry));
    };
}
