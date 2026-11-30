// The Statuses and Keywords forms only write what the content build can project: a status linked
// to a feature shows no Name or Tooltip, and a keyword has no Feature link to leave half made.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ProjectFeatureParts } from '../src/model/features/featureCatalog.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import {
    FieldShown,
    GetFieldValue,
    SetFieldWithMirrors,
} from '../tools/score-studio/contentEditor/fieldPaths.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';

const FIXTURE = readJson('tests/fixtures/content-editor-status-sections.json');
const SECTIONS = ResolveSections(EDITOR_CONFIG);
const SOURCE_DIR = fileURLToPath(new URL(`../${FIXTURE.sourceDir}`, import.meta.url));
const { catalog } = LoadFeatureCatalog(SOURCE_DIR);

function readJson(path)
{
    return JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
}

function sectionOf(file)
{
    return SECTIONS.find((section) => section.file === file);
}

// A store over the repo's own folders, as the editor has them open after the section loads.
const FOLDER_STORE = {
    FolderValues: (folder) =>
    {
        const names = readdirSync(new URL(`../${folder}`, import.meta.url));
        return names.map((name) => readJson(`${folder}/${name}`));
    },
};

function rowOf(rows, id)
{
    return rows.find((row) => row.id === id);
}

// Types each configured edit into the fields the form shows for `row`; returns their paths.
function editShownFields(section, row)
{
    const shown = section.fields.filter((field) => FieldShown(field, row));
    for (const field of shown)
    {
        const typed = FIXTURE.edits[field.path] ?? GetFieldValue(row, field.path);
        SetFieldWithMirrors(row, field, typed);
    }
    return shown.map((field) => field.path);
}

test('a feature-linked status shows no Name or Tooltip, and its edits still project', () =>
{
    const section = sectionOf(FIXTURE.statusesFile);
    const statuses = readJson(FIXTURE.statusesFile);
    const linked = rowOf(statuses, FIXTURE.linkedStatus);
    const plain = rowOf(statuses, FIXTURE.plainStatus);
    const editKeys = Object.keys(FIXTURE.edits);
    const linkedPaths = editShownFields(section, linked);
    assert.ok(linkedPaths.includes(FIXTURE.featureKey));
    assert.ok(editKeys.every((key) => !linkedPaths.includes(key)));
    const plainPaths = editShownFields(section, plain);
    assert.ok(editKeys.every((key) => plainPaths.includes(key)));
    assert.ok(!plainPaths.includes(FIXTURE.featureKey));
    assert.doesNotThrow(() => ProjectFeatureParts(statuses, catalog, FIXTURE.statusesFile));
});

test('a keyword edit saves without a feature link and projects cleanly', () =>
{
    const section = sectionOf(FIXTURE.keywordsFile);
    const keywords = readJson(FIXTURE.keywordsFile);
    assert.ok(section.fields.every((field) => field.path !== FIXTURE.featureKey));
    const paths = editShownFields(section, rowOf(keywords, FIXTURE.keyword));
    assert.ok(Object.keys(FIXTURE.edits).every((key) => paths.includes(key)));
    assert.doesNotThrow(() => ProjectFeatureParts(keywords, catalog, FIXTURE.keywordsFile));
});

test('a linked status is offered only features with its part, and each one projects', () =>
{
    const section = sectionOf(FIXTURE.statusesFile);
    const featureField = section.fields.find((field) => field.path === FIXTURE.featureKey);
    const statuses = readJson(FIXTURE.statusesFile);
    const linked = rowOf(statuses, FIXTURE.linkedStatus);
    const offered = SourceOptions(featureField.from, {
        store: FOLDER_STORE,
        sections: SECTIONS,
        entryValue: linked,
    });
    assert.ok(offered.includes(FIXTURE.linkedStatus));
    for (const partless of FIXTURE.featuresWithoutPart)
    {
        assert.ok(!offered.includes(partless), partless);
    }
    for (const featureId of offered)
    {
        SetFieldWithMirrors(linked, featureField, featureId);
        assert.doesNotThrow(() => ProjectFeatureParts(statuses, catalog, featureId), featureId);
    }
});
