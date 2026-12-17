// The Armour (composite class + id key) and Classes sections over the real game files: a new
// record lands in every file the engine reads one from. Nothing is written to disk.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-gear-sections.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { EntryTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { CreateJoined } from '../tools/score-studio/contentEditor/joinedCreate.js';
import { CsvRecord } from '../tools/score-studio/contentEditor/csvRecords.js';
import { GetFieldValue } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ExpandedSections, EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const TEXT = fixture.encoding;
const NO_FIELD_SETS = {};
const TEMPLATES = JSON.parse(readFileSync(join(REPO_ROOT, EDITOR_CONFIG.templates.file), TEXT));
const SECTIONS = await ExpandedSections();

function sectionOf(id)
{
    return SECTIONS.find((section) => section.id === id);
}

async function open(section)
{
    const store = new ContentStore(
        {
            ReadFile: async (path) => readFileSync(join(REPO_ROOT, path), TEXT),
            ListFolder: async () => [],
        },
        UI_CONFIG.sizes.jsonIndent,
        () => {},
    );
    const entries = await LoadEntries(
        section,
        NO_FIELD_SETS,
        store,
    );
    return {
        store,
        entries,
    };
}

function make({
    section,
    opened,
    kindId,
    made,
})
{
    return CreateJoined({
        section,
        store: opened.store,
        templates: new EntryTemplates(
            TEMPLATES.kinds[kindId],
            TEMPLATES.messages,
            TEMPLATES.idPattern,
        ),
        entries: opened.entries,
        templateId: made.templateId,
        id: made.id,
        values: {
            ...made.values,
            name: made.name,
        },
    });
}

function rootOf(opened, section, homeId)
{
    return opened.store.Root(section.join.homes[homeId].file);
}

function csvRecordWhere(table, test)
{
    return table.rows
        .map((cells) => CsvRecord(table, cells))
        .find(test);
}

test(fixture.titles.keyed, async () =>
{
    const section = sectionOf(fixture.armour.sectionId);
    const { entries } = await open(section);
    const keys = entries.map((entry) => entry.key);
    assert.equal(new Set(keys).size, keys.length);
    for (const sharedKey of fixture.armour.sharedKeys)
    {
        assert.ok(keys.includes(sharedKey));
    }
});

test(fixture.titles.heavy, async () =>
{
    const section = sectionOf(fixture.armour.sectionId);
    const opened = await open(section);
    const armour = fixture.armour;
    const result = await make({
        section,
        opened,
        kindId: armour.kindId,
        made: armour,
    });
    assert.equal(result.key, armour.key);
    const row = csvRecordWhere(
        rootOf(opened, section, fixture.homes.piece),
        (record) => record.id === armour.id && record.classId === armour.values.classId,
    );
    assert.equal(row.name, armour.name);
    assert.equal(rootOf(opened, section, fixture.homes.group).armourItems[armour.id], armour.groupHome);
    assert.deepEqual(rootOf(opened, section, fixture.homes.typed).armour[armour.key].flat, armour.flat);
    const gear = rootOf(opened, section, fixture.homes.gear).find((item) => item.id === armour.gearId);
    assert.equal(gear.name, armour.gearName);
    assert.deepEqual(gear.tags, armour.gearTags);
    const reloaded = await LoadEntries(section, NO_FIELD_SETS, opened.store);
    const entry = reloaded.find((candidate) => candidate.key === armour.key);
    const tagsField = section.fields.find((field) => field.kind === fixture.tagsKind);
    assert.deepEqual(GetFieldValue(entry.Read(), tagsField.path), armour.gearTags);
});

test(fixture.titles.needsClass, async () =>
{
    const section = sectionOf(fixture.armour.sectionId);
    const opened = await open(section);
    const armour = fixture.armour;
    const withoutClass = await make({
        section,
        opened,
        kindId: armour.kindId,
        made: {
            ...armour,
            values: {},
        },
    });
    assert.equal(Boolean(withoutClass.problem), true);
});

test(fixture.titles.newClass, async () =>
{
    const section = sectionOf(fixture.classes.sectionId);
    const opened = await open(section);
    const made = fixture.classes;
    const result = await make({
        section,
        opened,
        kindId: made.kindId,
        made,
    });
    assert.equal(result.key, made.id);
    const classRow = rootOf(opened, section, fixture.homes.class).find((item) => item.id === made.id);
    assert.equal(classRow.maxHp, made.maxHp);
    const kit = csvRecordWhere(
        rootOf(opened, section, fixture.homes.kit),
        (record) => record.id === made.kitKey,
    );
    assert.equal(kit.classId, made.id);
    assert.ok(rootOf(opened, section, fixture.homes.creation).classes[made.id]);
    const outfit = csvRecordWhere(
        rootOf(opened, section, fixture.homes.outfit),
        (record) => record.classId === made.id,
    );
    assert.equal(outfit.id, fixture.armour.sharedId);
});
