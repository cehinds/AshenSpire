// Loads the parent registry, templates and feature files; merges `extends`; checks every reference.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Feature } from './feature.js';

const TEXT_ENCODING = 'utf8';
const JSON_EXTENSION = '.json';
const NOTE_PREFIX = '$';

function readJson(path)
{
    return JSON.parse(readFileSync(path, TEXT_ENCODING));
}

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Child wins; objects merge key by key; arrays and numbers are replaced whole. */
function mergeDeep(parent, child)
{
    const merged = { ...parent };
    for (const [key, value] of Object.entries(child))
    {
        const bothObjects = isPlainObject(value) && isPlainObject(parent[key]);
        merged[key] = bothObjects
            ? mergeDeep(parent[key], value)
            : value;
    }
    return merged;
}

function resolveExtends(entry, templates)
{
    if (!entry.extends)
    {
        return entry;
    }
    const parent = resolveExtends(templates[entry.extends], templates);
    const { extends: parentId, ...own } = entry;
    return mergeDeep(parent, own);
}

function checkStep(step, definition, catalog, problems)
{
    const method = catalog[step.method];
    if (!method)
    {
        problems.push(`${definition.id}: unknown method "${step.method}"`);
        return;
    }
    for (const param of Object.keys(method.params))
    {
        if (step[param] === undefined)
        {
            problems.push(`${definition.id}: ${step.method} needs "${param}"`);
        }
    }
}

function checkDefinition(definition, context, problems)
{
    for (const rule of definition.rules)
    {
        if (!context.events.includes(rule.on))
        {
            problems.push(`${definition.id}: unknown event "${rule.on}"`);
        }
        rule.do.forEach((step) => checkStep(step, definition, context.catalog, problems));
    }
    for (const needed of definition.requires)
    {
        if (!context.ids.includes(needed))
        {
            problems.push(`${definition.id}: requires unknown feature "${needed}"`);
        }
    }
}

export class FeatureRegistry
{
    /** `root` holds features.json, featureTemplates.json, methods.json and the features folder. */
    constructor(root, switches = {})
    {
        this.parent = readJson(join(root, 'features.json'));
        this.templates = readJson(join(root, 'featureTemplates.json'));
        this.catalog = readJson(join(root, 'methods.json'));
        this.switches = {
            ...this.parent.features,
            ...switches,
        };
        this.definitions = this.loadDefinitions(join(root, this.parent.folder));
        this.problems = this.check();
        this.features = this.build();
    }

    loadDefinitions(folder)
    {
        const files = readdirSync(folder).filter((name) => name.endsWith(JSON_EXTENSION));
        const definitions = {};
        for (const file of files)
        {
            const definition = resolveExtends(readJson(join(folder, file)), this.templates);
            definitions[definition.id] = definition;
        }
        return definitions;
    }

    check()
    {
        const problems = [];
        const context = {
            events: this.parent.events,
            catalog: this.catalog,
            ids: Object.keys(this.definitions),
        };
        Object.values(this.definitions).forEach((definition) =>
        {
            checkDefinition(definition, context, problems);
        });
        return problems;
    }

    /** On only if switched on here, enabled in its own JSON, and everything it requires is on. */
    IsOn(id)
    {
        const definition = this.definitions[id];
        const switchedOn = this.switches[id] !== false && definition?.enabled !== false;
        return switchedOn && definition.requires.every((needed) => this.IsOn(needed));
    }

    build()
    {
        const features = {};
        for (const [id, definition] of Object.entries(this.definitions))
        {
            features[id] = new Feature(definition, this.IsOn(id));
        }
        return features;
    }

    /** Ids a pipeline runs, in order, from features.json. */
    Stages(pipelineName)
    {
        return this.parent.pipelines[pipelineName].stages;
    }

    /** Every feature that lists `id` in requires: what Studio warns about before a removal. */
    UsersOf(id)
    {
        return Object.values(this.definitions)
            .filter((definition) => definition.requires.includes(id))
            .map((definition) => definition.id);
    }

    /** The field types and catalog Studio builds its forms and dropdowns from. */
    StudioCatalog()
    {
        const methods = Object.entries(this.catalog)
            .filter(([name]) => !name.startsWith(NOTE_PREFIX));
        return {
            templates: Object.keys(this.templates).filter((name) => !name.startsWith(NOTE_PREFIX)),
            events: this.parent.events,
            features: Object.keys(this.definitions),
            methods: Object.fromEntries(methods),
        };
    }
}
