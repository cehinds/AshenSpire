// Every shipped source card opens in its Content tab section with no stored-field problem.
// A dropdown fed by a list (`from`) flags a stored value outside that list and holds Save.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { GetFieldValue } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { LoadModuleSource } from '../tools/score-studio/contentEditor/formKit/moduleSource.js';
import {
    SourceModules,
    SourceOptions,
} from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { EDITOR_CONFIG, ExpandedSections } from './helpers/content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const FILES_IN = 'games/ashenspire/content/cards/';
const OBJECTS_TYPE = 'objects';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-source-card-fields.json', import.meta.url),
    TEXT_ENCODING,
));
const SECTIONS = await ExpandedSections();
const SOURCE_CARD_SECTIONS = SECTIONS.filter((section) => section.file?.startsWith(FILES_IN));

function readRepoJson(path)
{
    return JSON.parse(readFileSync(join(REPO_ROOT, path), TEXT_ENCODING));
}

// The store the option sources read files from: every repo file, read on demand.
const REPO_STORE = {
    Root: (file) => readRepoJson(file),
};

function storedValues(field, value)
{
    const stored = GetFieldValue(value, field.path);
    if (stored === undefined || stored === null)
    {
        return [];
    }
    return Array.isArray(stored)
        ? stored
        : [stored];
}

// "path: value" for each stored value a `from` field would flag, through nested object lists.
function unlistedValues(fields, value, where)
{
    return fields.flatMap((field) =>
    {
        if (field.type === OBJECTS_TYPE)
        {
            return storedValues(field, value).flatMap((item, index) =>
            {
                return unlistedValues(field.fields, item, `${where}${field.path}[${index}].`);
            });
        }
        if (!field.from)
        {
            return [];
        }
        const listed = SourceOptions(field.from, {
            store: REPO_STORE,
            sections: SECTIONS,
            entryValue: value,
        });
        return storedValues(field, value)
            .filter((stored) => !listed.includes(String(stored)))
            .map((stored) => `${where}${field.path}: ${stored}`);
    });
}

function allFields(fields)
{
    return fields.flatMap((field) => [
        field,
        ...allFields(field.fields || []),
    ]);
}

test('every shipped source card opens with no stored-field problem', async () =>
{
    assert.ok(SOURCE_CARD_SECTIONS.length > 0, FILES_IN);
    for (const section of SOURCE_CARD_SECTIONS)
    {
        const fields = EDITOR_CONFIG.fieldSets[section.fieldSet];
        const modules = allFields(fields).flatMap((field) => SourceModules(field.from));
        await Promise.all(modules.map(LoadModuleSource));
        for (const card of readRepoJson(section.file))
        {
            const where = `${section.id} ${card[section.keyField]} `;
            assert.deepEqual(unlistedValues(fields, card, where), []);
        }
    }
});

test('a module option source loads only an allowed module, never one that climbs out', async () =>
{
    const exportName = EDITOR_CONFIG.fieldSets.card
        .flatMap((field) => field.fields || [])
        .find((field) => field.from?.module).from.export;
    for (const module of FIXTURE.refusedModules)
    {
        await assert.rejects(LoadModuleSource({ module, export: exportName }), module);
    }
});
