// Reads games/ashenspire/content/features/ from disk and builds the feature catalog. The content build and
// every tool that reads a source file holding {"$feature": ...} placeholders go through here.
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import {
    BuildFeatureCatalog,
    FeatureProblemText,
    ProjectFeatureParts,
} from '../../src/model/features/featureCatalog.js';
import { StatusNames } from '../../src/model/features/ruleText.js';
import { readdirSortedSync } from '../dirorder.mjs';

const FEATURES_FOLDER = 'features';
const PARENT_FILE = 'features.json';
const TEMPLATES_FILE = 'templates.json';
const METHODS_FILE = 'methods.json';
const CATALOG_FILES = Object.freeze([
    PARENT_FILE,
    TEMPLATES_FILE,
    METHODS_FILE,
]);
const JSON_EXTENSION = /\.json$/i;
const SOURCE_PREFIX = 'games/ashenspire/content/';
const PROBLEMS_THAT_STOP_THE_BUILD = Object.freeze({
    requirementOff: false,
});

function readJson(path)
{
    try
    {
        return JSON.parse(readFileSync(path, 'utf8'));
    }
    catch (error)
    {
        throw new Error(`${path}: ${error.message}`);
    }
}

function featureFilesIn(folder)
{
    const files = [];
    const entries = readdirSortedSync(folder, { withFileTypes: true });
    for (const entry of entries)
    {
        const path = join(folder, entry.name);
        if (entry.isDirectory())
        {
            files.push(...featureFilesIn(path));
        }
        else if (JSON_EXTENSION.test(entry.name))
        {
            files.push(path);
        }
    }
    return files;
}

// The feature JSON files below the family folders, as paths relative to `sourceDir`.
export function FeatureFilePaths(sourceDir)
{
    const folder = join(sourceDir, FEATURES_FOLDER);
    if (!existsSync(folder))
    {
        return [];
    }
    return featureFilesIn(folder)
        .filter(path => !CATALOG_FILES.includes(relative(folder, path)))
        .map(path => relative(sourceDir, path).split(sep).join('/'));
}

// Every JSON file under games/ashenspire/content/features/, the shared catalog files included.
export function AllFeatureSourcePaths(sourceDir)
{
    const folder = join(sourceDir, FEATURES_FOLDER);
    if (!existsSync(folder))
    {
        return [];
    }
    return featureFilesIn(folder).map(path => relative(sourceDir, path).split(sep).join('/'));
}

// The names status rows show, so rules can word a status that has no feature file.
function statusNamesIn(sourceDir, parent)
{
    const rowKeys = parent.statusNames;
    const path = rowKeys
        ? join(sourceDir, rowKeys.file)
        : null;
    if (!path || !existsSync(path))
    {
        return StatusNames();
    }
    return StatusNames(readJson(path), rowKeys);
}

// { catalog, problems, files, sources, statusNames } for games/ashenspire/content, or null without features.
export function LoadFeatureCatalog(sourceDir)
{
    const folder = join(sourceDir, FEATURES_FOLDER);
    if (!existsSync(join(folder, PARENT_FILE)))
    {
        return null;
    }
    const parent = readJson(join(folder, PARENT_FILE));
    const files = FeatureFilePaths(sourceDir);
    const rawFeatures = files.map(path => readJson(join(sourceDir, path)));
    const built = BuildFeatureCatalog({
        parent,
        templates: readJson(join(folder, TEMPLATES_FILE)),
        methods: readJson(join(folder, METHODS_FILE)),
        features: rawFeatures,
    });
    const sources = Object.fromEntries(rawFeatures.map((feature, index) =>
    {
        return [
            feature.id,
            `${SOURCE_PREFIX}${files[index]}`,
        ];
    }));
    return {
        ...built,
        files,
        sources,
        statusNames: statusNamesIn(sourceDir, parent),
    };
}

// Throws with every problem that stops the build, one per line.
export function AssertFeatureCatalog(loaded)
{
    const stopping = loaded.problems
        .filter(entry => PROBLEMS_THAT_STOP_THE_BUILD[entry.code] !== false);
    if (!stopping.length)
    {
        return;
    }
    const lines = stopping.map(entry =>
    {
        const where = `features/${entry.feature ?? ''} ${entry.path}`;
        return `${where}: ${FeatureProblemText(loaded.catalog, entry)}`;
    });
    throw new Error(lines.join('\n'));
}

// Any repository JSON file (a game bundle, say) with its feature placeholders filled.
export function ReadComposedJson(root, relativePath)
{
    const data = readJson(join(root, relativePath));
    const loaded = LoadFeatureCatalog(join(root, SOURCE_PREFIX));
    return loaded
        ? ProjectFeatureParts(data, loaded.catalog, relativePath)
        : data;
}

// A games/ashenspire/content JSON file as the engine reads it, its feature placeholders filled.
export function ReadComposedSource(sourceDir, relativePath)
{
    const data = readJson(join(sourceDir, relativePath));
    const loaded = LoadFeatureCatalog(sourceDir);
    return loaded
        ? ProjectFeatureParts(data, loaded.catalog, relativePath)
        : data;
}
