import config from './registryConfig.json' with { type: 'json' };
import { FillTemplate } from '../../runtime/textTemplate.js';
import { Catalog } from './catalog.js';
import { Identifier, JsonData, Named, Record, SettingIssues } from './settings.js';

const { messages } = config;

function assertValid(problems)
{
    if (problems.length)
    {
        throw new Error(problems.join(config.join));
    }
}

function structure(project)
{
    if (!JsonData(project))
    {
        return [messages.unsafe];
    }
    if (!Identifier(project?.id) || !Named(project.name) || !Array.isArray(project.modules))
    {
        return [messages.format];
    }
    if (project.version !== config.version)
    {
        return [FillTemplate(messages.projectVersion, config)];
    }

    const ids = new Set();
    const problems = [];
    project.modules.forEach((row, index) =>
    {
        if (
            !Identifier(row?.id) || !Number.isSafeInteger(row.version) || row.version < 1
            || typeof row.enabled !== typeof true || !Record(row.settings)
        )
        {
            const id = Named(row?.id)
                ? row.id
                : FillTemplate(messages.index, { index });
            problems.push(FillTemplate(messages.row, { id }));
        }
        else if (ids.has(row.id))
        {
            problems.push(FillTemplate(messages.repeat, row));
        }
        ids.add(row?.id);
    });
    return problems;
}

function activeProblems(manifest, active)
{
    const { id } = manifest;
    const problems = [];
    for (const link of manifest.requires)
    {
        if (!active.has(link.id))
        {
            problems.push(FillTemplate(messages.required, { id, dependency: link.id }));
        }
    }
    for (const other of manifest.conflicts)
    {
        if (active.has(other))
        {
            problems.push(FillTemplate(messages.conflict, { id, other }));
        }
    }
    return problems;
}

function versionMessage(row, manifest)
{
    const message = row.version > manifest.version
        ? messages.downgrade
        : messages.version;
    return FillTemplate(message, {
        id: row.id,
        requested: row.version,
        version: manifest.version,
    });
}

function projectIssues(entries, project)
{
    const problems = structure(project);
    if (problems.length)
    {
        return problems;
    }

    const active = new Set(project.modules.filter(row => row.enabled).map(row => row.id));
    for (const row of project.modules)
    {
        const manifest = entries.get(row.id)?.manifest;
        if (!manifest)
        {
            problems.push(FillTemplate(messages.unknown, row));
            continue;
        }
        if (row.version !== manifest.version)
        {
            problems.push(versionMessage(row, manifest));
            continue;
        }
        problems.push(...SettingIssues(manifest, row.settings));
        if (row.enabled)
        {
            problems.push(...activeProblems(manifest, active));
        }
    }
    return problems;
}

// The catalog already refused cycles. A shared prerequisite is included only once.
function ordered(entries, ids)
{
    const selected = new Map();
    function visit(id)
    {
        if (selected.has(id))
        {
            return;
        }
        const entry = entries.get(id);
        if (!entry)
        {
            throw new Error(FillTemplate(messages.unknown, { id }));
        }
        entry.manifest.requires.forEach(link => visit(link.id));
        selected.set(id, entry);
    }
    ids.forEach(visit);
    return [...selected.values()];
}

function enable(
    entries,
    project,
    ids,
)
{
    const rows = new Map(project.modules.map(row => [row.id, row]));
    for (const { manifest } of ordered(entries, ids))
    {
        const { id, version } = manifest;
        if (!rows.has(id))
        {
            rows.set(id, {
                id,
                version,
                enabled: true,
                settings: {},
            });
        }
        rows.get(id).enabled = true;
    }
    project.modules = [...rows.values()];
}

function resolve(entries, project)
{
    assertValid(projectIssues(entries, project));
    const active = project.modules.filter(row => row.enabled);
    const overrides = new Map(active.map(row => [row.id, row.settings]));
    return ordered(entries, [...overrides.keys()]).map(({ manifest, module }) =>
    {
        const settings = overrides.get(manifest.id);
        const defaults = manifest.fields.map(field => [field.id, field.default]);
        return {
            module,
            settings: structuredClone({
                ...Object.fromEntries(defaults),
                ...settings,
            }),
        };
    });
}

function upgradeRow(entry, row)
{
    if (!entry)
    {
        throw new Error(FillTemplate(messages.unknown, row));
    }
    const { manifest, module } = entry;
    if (row.version > manifest.version)
    {
        throw new Error(versionMessage(row, manifest));
    }
    while (row.version < manifest.version)
    {
        const migrate = module.migrations?.[row.version];
        if (!(migrate instanceof Function))
        {
            throw new Error(FillTemplate(messages.gap, row));
        }
        const settings = migrate(row.settings);
        if (!Record(settings) || !JsonData(settings))
        {
            throw new Error(FillTemplate(messages.migration, row));
        }
        row.settings = structuredClone(settings);
        row.version++;
    }
}

function checked(entries, project)
{
    assertValid(projectIssues(entries, project));
    return project;
}

function create(
    entries,
    id,
    name,
    moduleIds = [],
)
{
    if (
        !Array.isArray(moduleIds) || !moduleIds.every(Identifier)
        || new Set(moduleIds).size !== moduleIds.length
    )
    {
        throw new Error(messages.request);
    }
    const project = {
        version: config.version,
        id,
        name,
        modules: [],
    };
    enable(
        entries,
        project,
        moduleIds,
    );
    return checked(entries, project);
}

function toggle(
    entries,
    project,
    id,
    enabled,
)
{
    assertValid(structure(project));
    if (!entries.has(id) || typeof enabled !== typeof true)
    {
        throw new Error(messages.toggle);
    }
    const draft = structuredClone(project);
    if (enabled)
    {
        enable(
            entries,
            draft,
            [id],
        );
    }
    else
    {
        const row = draft.modules.find(candidate => candidate.id === id);
        if (row)
        {
            row.enabled = false;
        }
    }
    return checked(entries, draft);
}

function upgrade(entries, project)
{
    assertValid(structure(project));
    const draft = structuredClone(project);
    draft.modules.forEach(row => upgradeRow(entries.get(row.id), row));
    return checked(entries, draft);
}

/**
 * Builds an isolated project registry. Only the host supplies executable modules.
 * @param {object[]} packages Installed packages with versioned manifests.
 * @returns {object} Catalog, project creation, validation, resolution and editing operations.
 */
export function CreateProjectRegistry(packages)
{
    const entries = Catalog(packages);

    return Object.freeze({
        catalog: () => Array.from(entries.values(), entry => structuredClone(entry.manifest)),
        issues: project => projectIssues(entries, project),
        resolve: project => resolve(entries, project),
        create: create.bind(null, entries),
        toggle: toggle.bind(null, entries),
        upgrade: upgrade.bind(null, entries),
    });
}
