// Writes generated/<id>/ (schema, guide, tooltip) for each feature and deletes folders of removed ones.
// --check reports drift and writes nothing. These folders are output: never edit them by hand.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FeatureRegistry } from './featureRegistry.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT = join(ROOT, 'generated');
const CHECK_FLAG = '--check';
const JSON_INDENT = 4;

function folderFiles(feature)
{
    const definition = feature.definition;
    const guide = [
        `# ${definition.text.name} (${definition.id})`,
        '',
        feature.Describe(),
        '',
        `- Template: ${definition.kind}`,
        `- Requires: ${definition.requires.join(', ') || 'nothing'}`,
        `- Listens to: ${definition.rules.map((rule) => rule.on).join(', ')}`,
        '',
    ].join('\n');
    return {
        'schema.json': `${JSON.stringify(definition.model, null, JSON_INDENT)}\n`,
        'guide.md': guide,
    };
}

function sameText(path, text)
{
    return existsSync(path) && readFileSync(path, 'utf8') === text;
}

function syncFeature(feature, check, drift)
{
    const folder = join(OUTPUT, feature.id);
    for (const [name, text] of Object.entries(folderFiles(feature)))
    {
        const path = join(folder, name);
        if (sameText(path, text))
        {
            continue;
        }
        drift.push(`${feature.id}/${name}`);
        if (!check)
        {
            mkdirSync(folder, { recursive: true });
            writeFileSync(path, text);
        }
    }
}

function removeStale(ids, check, drift)
{
    if (!existsSync(OUTPUT))
    {
        return;
    }
    const stale = readdirSync(OUTPUT).filter((name) => !ids.includes(name));
    for (const name of stale)
    {
        drift.push(`${name}/ (feature removed)`);
        if (!check)
        {
            rmSync(join(OUTPUT, name), { recursive: true });
        }
    }
}

const check = process.argv.includes(CHECK_FLAG);
const registry = new FeatureRegistry(ROOT);
const drift = [];
Object.values(registry.features).forEach((feature) => syncFeature(feature, check, drift));
removeStale(Object.keys(registry.features), check, drift);
console.log(drift.length ? drift.join('\n') : 'Feature folders are up to date.');
process.exitCode = check && drift.length ? 1 : 0;
