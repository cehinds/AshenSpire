// The Statuses and Keywords forms only write what the content build can project: a feature link
// is read-only and checked before Save, and plain rows and keywords take edits that still build.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ProjectFeatureParts } from '../src/model/features/featureCatalog.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { FieldShown, SetFieldWithMirrors } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { LoadFieldChecks } from '../tools/score-studio/contentEditor/formKit/fieldChecks.js';
import {
    FEATURE_LINKS_CHECK,
    FeatureLinkProblems,
} from '../tools/score-studio/contentEditor/formKit/featureLinkCheck.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const FIXTURE = readJson('tests/fixtures/content-editor-status-sections.json');
const SECTIONS = ResolveSections(EDITOR_CONFIG);
const SOURCE_DIR = fileURLToPath(new URL(`../${FIXTURE.sourceDir}`, import.meta.url));
const { catalog } = LoadFeatureCatalog(SOURCE_DIR);
const JSON_EXTENSION = '.json';

function readText(path)
{
    return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

function readJson(path)
{
    return JSON.parse(readText(path));
}

function sectionOf(file)
{
    return SECTIONS.find((section) => section.file === file);
}

function rowOf(rows, id)
{
    return rows.find((row) => row.id === id);
}

function fieldOf(section, path)
{
    return section.fields.find((field) => field.path === path);
}

// The repo's own files behind the editor's store, as the content API serves them.
function diskApi()
{
    return {
        ReadFile: async (path) => readText(path),
        ListFolder: async (folder) =>
        {
            const names = readdirSync(new URL(`../${folder}`, import.meta.url));
            return names.filter((name) => name.endsWith(JSON_EXTENSION));
        },
    };
}

// The Statuses check context with the files its featureLinks check reads already open.
async function statusCheckContext()
{
    const section = sectionOf(FIXTURE.statusesFile);
    const store = new ContentStore(diskApi(), UI_CONFIG.sizes.jsonIndent, () => {});
    const context = {
        kit: UI_CONFIG.formKit,
        sectionId: section.id,
        section,
        sections: SECTIONS,
        store,
    };
    await LoadFieldChecks(section.fieldChecks, context);
    return context;
}

// Types `typed` into one shown field of `row`, as the form's field line writes it.
function typeInto(section, row, path, typed)
{
    const field = fieldOf(section, path);
    assert.ok(FieldShown(field, row), path);
    SetFieldWithMirrors(row, field, typed);
}

test('an edited unlinked status saves and projects with its new name and tooltip', () =>
{
    const section = sectionOf(FIXTURE.statusesFile);
    const statuses = readJson(FIXTURE.statusesFile);
    const plain = rowOf(statuses, FIXTURE.plainStatus);
    for (const [path, typed] of Object.entries(FIXTURE.edits))
    {
        typeInto(section, plain, path, typed);
    }
    const projected = ProjectFeatureParts(statuses, catalog, FIXTURE.statusesFile);
    const built = rowOf(projected, FIXTURE.plainStatus);
    for (const [path, typed] of Object.entries(FIXTURE.edits))
    {
        assert.equal(built[path], typed, path);
    }
});

test('an edited keyword saves and projects with its new tooltip, with no feature link', () =>
{
    const section = sectionOf(FIXTURE.keywordsFile);
    const keywords = readJson(FIXTURE.keywordsFile);
    assert.ok(!fieldOf(section, FIXTURE.featureKey));
    const keyword = rowOf(keywords, FIXTURE.keyword);
    typeInto(section, keyword, FIXTURE.keywordEdit.path, FIXTURE.keywordEdit.text);
    const projected = ProjectFeatureParts(keywords, catalog, FIXTURE.keywordsFile);
    const built = rowOf(projected, FIXTURE.keyword);
    assert.equal(built[FIXTURE.keywordEdit.path], FIXTURE.keywordEdit.text);
});

test('a status feature link is read-only, locked from JSON edits, and shows no Name', () =>
{
    const section = sectionOf(FIXTURE.statusesFile);
    const linked = rowOf(readJson(FIXTURE.statusesFile), FIXTURE.linkedStatus);
    for (const path of FIXTURE.linkKeys)
    {
        assert.equal(fieldOf(section, path).readOnly, true, path);
        assert.ok(section.lockedKeys.includes(path), path);
    }
    for (const path of Object.keys(FIXTURE.edits))
    {
        assert.equal(FieldShown(fieldOf(section, path), linked), false, path);
    }
    assert.ok(section.fieldChecks.includes(FEATURE_LINKS_CHECK));
});

test('the link check passes every shipped status and flags a relink or a clashing prop', async () =>
{
    const context = await statusCheckContext();
    const statuses = readJson(FIXTURE.statusesFile);
    for (const row of statuses)
    {
        assert.deepEqual(FeatureLinkProblems(row, context), [], row.id);
    }
    const relinked = structuredClone(rowOf(statuses, FIXTURE.linkedStatus));
    relinked[FIXTURE.featureKey] = FIXTURE.relinkTo;
    assert.equal(FeatureLinkProblems(relinked, context).length, 1);
    const clashing = structuredClone(rowOf(statuses, FIXTURE.linkedStatus));
    clashing.name = FIXTURE.edits.name;
    assert.equal(FeatureLinkProblems(clashing, context).length, 1);
});

test('a linked status is offered only features with its part once templates merge', async () =>
{
    const context = await statusCheckContext();
    const section = sectionOf(FIXTURE.statusesFile);
    const linked = rowOf(readJson(FIXTURE.statusesFile), FIXTURE.linkedStatus);
    const offered = SourceOptions(fieldOf(section, FIXTURE.featureKey).from, {
        store: context.store,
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
        assert.ok(catalog.features[featureId].parts[linked.part], featureId);
    }
});

test('showWhen shows a field only while its path holds the wanted value', () =>
{
    const showing = { path: 'mode', equals: 'axis' };
    const either = { path: 'mode', in: ['axis', 'sides'] };

    assert.equal(FieldShown({ showWhen: showing }, { mode: 'axis' }), true);
    assert.equal(FieldShown({ showWhen: showing }, { mode: 'all' }), false);
    assert.equal(FieldShown({ showWhen: showing }, {}), false);
    assert.equal(FieldShown({ showWhen: either }, { mode: 'sides' }), true);
    assert.equal(FieldShown({ showWhen: either }, { mode: 'all' }), false);
    assert.equal(FieldShown({ showWhen: { path: 'mode', equals: '' } }, {}), true);
});
