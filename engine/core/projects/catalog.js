import config from './registryConfig.json' with { type: 'json' };
import { FillTemplate } from '../../runtime/textTemplate.js';
import { FieldValid, Identifier, JsonData, Named } from './settings.js';

const { messages } = config;

function validVersion(version)
{
    return Number.isSafeInteger(version) && version > 0;
}

function assertUnique(entries, scope)
{
    const ids = new Set();
    const labels = new Set();
    for (const { id, label } of entries)
    {
        const key = label.trim().toLowerCase();
        if (ids.has(id) || labels.has(key))
        {
            throw new Error(FillTemplate(messages.duplicate, { scope, id }));
        }
        ids.add(id);
        labels.add(key);
    }
}

function checkLinks(manifest)
{
    const {
        id,
        requires,
        conflicts,
    } = manifest;
    const links = requires.map(link => link?.id).concat(conflicts);
    if (
        !links.every(Identifier) || !requires.every(link => validVersion(link.version))
        || conflicts.includes(id) || new Set(links).size !== links.length
    )
    {
        throw new Error(FillTemplate(messages.link, { id }));
    }
}

function checkFields(manifest)
{
    const { fields, id } = manifest;
    fields.forEach((field, position) =>
    {
        if (!FieldValid(field))
        {
            const key = Named(field?.id)
                ? field.id
                : FillTemplate(messages.index, { index: position });
            throw new Error(FillTemplate(messages.field, { id, field: key }));
        }
    });
    assertUnique(fields, id);
}

function description(module, index)
{
    const raw = module?.manifest;
    if (!JsonData(raw))
    {
        throw new Error(messages.unsafe);
    }
    const manifest = {
        requires: [],
        conflicts: [],
        fields: [],
        ...structuredClone(raw),
    };
    const {
        id,
        label,
        version,
        requires,
        conflicts,
        fields,
    } = manifest;
    if (
        !Identifier(id) || !Named(label) || !validVersion(version)
        || ![
            requires,
            conflicts,
            fields,
        ].every(Array.isArray)
    )
    {
        const key = Named(id)
            ? id
            : FillTemplate(messages.index, { index });
        throw new Error(FillTemplate(messages.manifest, { id: key }));
    }

    checkLinks(manifest);
    checkFields(manifest);
    return manifest;
}

function verifyOrder(entries)
{
    const complete = new Set();
    const pending = new Set();
    function visit({ id, requires })
    {
        if (complete.has(id))
        {
            return;
        }
        if (pending.has(id))
        {
            const trail = [...pending, id].join(config.trail);
            throw new Error(FillTemplate(messages.cycle, { trail }));
        }
        pending.add(id);
        for (const link of requires)
        {
            const manifest = entries.get(link.id)?.manifest;
            if (manifest?.version !== link.version)
            {
                throw new Error(FillTemplate(messages.missing, {
                    id,
                    dependency: link.id,
                    version: link.version,
                }));
            }
            visit(manifest);
        }
        pending.delete(id);
        complete.add(id);
    }
    for (const { manifest } of entries.values())
    {
        visit(manifest);
    }
}

/**
 * Captures trusted manifests in registration order and checks the complete dependency graph.
 * @param {object[]} packages Trusted host packages with metadata and optional runtime hooks.
 * @returns {Map} Original modules paired with validated, detached manifest data.
 */
export function Catalog(packages)
{
    if (!Array.isArray(packages))
    {
        throw new Error(messages.packages);
    }
    const manifests = packages.map(description);
    assertUnique(manifests, messages.catalog);
    const entries = new Map();
    manifests.forEach((manifest, index) =>
    {
        entries.set(manifest.id, {
            manifest,
            module: packages[index],
        });
    });
    verifyOrder(entries);
    return entries;
}
