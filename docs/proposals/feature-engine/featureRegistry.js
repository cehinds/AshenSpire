// Loads the parent registry, templates and feature files, merges `extends`, and works out on/off.
import {
    readdirSync,
    readFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Feature } from './feature.js';
import { FieldProblems } from './fieldProblems.js';

const TEXT_ENCODING = 'utf8';
const JSON_EXTENSION = '.json';
const NOTE_PREFIX = '$';
const FILES = Object.freeze({
    parent: 'features.json',
    templates: 'featureTemplates.json',
    methods: 'methods.json',
    text: 'studioText.json',
});

function readJson(path)
{
    return JSON.parse(readFileSync(path, TEXT_ENCODING));
}

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function withoutNotes(entries)
{
    return Object.fromEntries(Object.entries(entries).filter(([name]) =>
    {
        return !name.startsWith(NOTE_PREFIX);
    }));
}

function mergeDeep(parent, child)
{
    const merged = {
        ...parent,
    };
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

export class FeatureRegistry
{
    constructor(root, switches = {})
    {
        this.parent = readJson(join(root, FILES.parent));
        this.templates = readJson(join(root, FILES.templates));
        this.catalog = withoutNotes(readJson(join(root, FILES.methods)));
        this.text = readJson(join(root, FILES.text));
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
            const entry = readJson(join(folder, file));
            const definition = resolveExtends(entry, this.templates);
            definitions[definition.id] = definition;
        }
        return definitions;
    }

    check()
    {
        return Object.keys(this.definitions).flatMap((id) =>
        {
            return FieldProblems(this, id)
                .map((problem) => `${id}.${problem.path}: ${problem.message}`);
        });
    }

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

    Stages(pipelineName)
    {
        return this.parent.pipelines[pipelineName].stages;
    }

    UsersOf(id)
    {
        return Object.values(this.definitions)
            .filter((definition) => definition.requires.includes(id))
            .map((definition) => definition.id);
    }

    StudioCatalog()
    {
        return {
            templates: Object.keys(withoutNotes(this.templates)),
            events: this.parent.events,
            features: Object.keys(this.definitions),
            methods: this.catalog,
        };
    }
}
