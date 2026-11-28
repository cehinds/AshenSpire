// Writes generated/<id>/ per feature and deletes removed ones; --check only reports.
// The folders are build output, so they are never edited by hand.
import {
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FeatureRegistry } from './featureRegistry.js';
import { FillText } from './textFill.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT = join(ROOT, 'generated');
const CHECK_FLAG = '--check';
const TEXT_ENCODING = 'utf8';
const JSON_INDENT = 4;
const LINE_BREAK = '\n';
const EMPTY_LINE = '';
const FILES = Object.freeze({
    schema: 'schema.json',
    guide: 'guide.md',
});
const EXIT = Object.freeze({
    ok: 0,
    drift: 1,
});
const RECURSIVE = Object.freeze({
    recursive: true,
});

function guideText(feature, text)
{
    const definition = feature.definition;
    const requires = definition.requires.join(text.listJoiner) || text.guideNothing;
    const events = definition.rules.map((rule) => rule.on).join(text.listJoiner);
    const lines = [
        FillText(text.guideTitle, {
            name: definition.text.name,
            id: definition.id,
        }),
        EMPTY_LINE,
        feature.Describe(),
        EMPTY_LINE,
        FillText(text.guideTemplate, definition),
        FillText(text.guideRequires, {
            requires,
        }),
        FillText(text.guideListens, {
            events,
        }),
        EMPTY_LINE,
    ];
    return lines.join(LINE_BREAK);
}

function folderFiles(feature, text)
{
    const schema = JSON.stringify(
        feature.definition.model,
        null,
        JSON_INDENT,
    );
    return {
        [FILES.schema]: `${schema}${LINE_BREAK}`,
        [FILES.guide]: guideText(feature, text),
    };
}

function sameText(path, text)
{
    return existsSync(path) && readFileSync(path, TEXT_ENCODING) === text;
}

function syncFeature(feature, run)
{
    const folder = join(OUTPUT, feature.id);
    for (const [name, content] of Object.entries(folderFiles(feature, run.text)))
    {
        const path = join(folder, name);
        if (sameText(path, content))
        {
            continue;
        }
        run.drift.push(`${feature.id}/${name}`);
        if (!run.check)
        {
            mkdirSync(folder, RECURSIVE);
            writeFileSync(path, content);
        }
    }
}

function removeStale(ids, run)
{
    if (!existsSync(OUTPUT))
    {
        return;
    }
    const stale = readdirSync(OUTPUT).filter((name) => !ids.includes(name));
    for (const name of stale)
    {
        run.drift.push(FillText(run.text.featureRemoved, {
            name,
        }));
        if (!run.check)
        {
            rmSync(join(OUTPUT, name), RECURSIVE);
        }
    }
}

const registry = new FeatureRegistry(ROOT);
const run = {
    check: process.argv.includes(CHECK_FLAG),
    drift: [],
    text: registry.text,
};
Object.values(registry.features).forEach((feature) => syncFeature(feature, run));
removeStale(Object.keys(registry.features), run);
const report = run.drift.length
    ? run.drift.join(LINE_BREAK)
    : run.text.foldersUpToDate;
console.log(report);
process.exitCode = run.check && run.drift.length
    ? EXIT.drift
    : EXIT.ok;
