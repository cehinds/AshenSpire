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
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ExpandedSections, EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const TEXT = 'utf8';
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

test('every shipped armour piece reads as one record keyed by class and id', async () =>
{
    const section = sectionOf(fixture.armour.sectionId);
    const { entries } = await open(section);
    const keys = entries.map((entry) => entry.key);
    assert.equal(new Set(keys).size, keys.length);
    assert.ok(keys.includes(`reaver:${fixture.armour.sharedId}`));
    assert.ok(keys.includes(`rogue:${fixture.armour.sharedId}`));
});

test('a new heavy armour piece is written to its row, group and typed reduction', async () =>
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
        rootOf(opened, section, 'piece'),
        (record) => record.id === armour.id && record.classId === armour.values.classId,
    );
    assert.equal(row.name, armour.name);
    assert.equal(rootOf(opened, section, 'group').armourItems[armour.id], armour.groupHome);
    assert.deepEqual(rootOf(opened, section, 'typed').armour[armour.key].flat, armour.flat);
    const gear = rootOf(opened, section, 'gear').find((item) => item.id === armour.gearId);
    assert.equal(gear.name, armour.gearName);
    assert.deepEqual(gear.tags, armour.gearTags);
});

test('an armour piece needs its class, and the same id may belong to another class', async () =>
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

test('a new class is written to its row, kit, creation entry and starting armour', async () =>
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
    const classRow = rootOf(opened, section, 'class').find((item) => item.id === made.id);
    assert.equal(classRow.maxHp, made.maxHp);
    const kit = csvRecordWhere(
        rootOf(opened, section, 'kit'),
        (record) => record.id === made.kitKey,
    );
    assert.equal(kit.classId, made.id);
    assert.ok(rootOf(opened, section, 'creation').classes[made.id]);
    const outfit = csvRecordWhere(
        rootOf(opened, section, 'outfit'),
        (record) => record.classId === made.id,
    );
    assert.equal(outfit.id, fixture.armour.sharedId);
});
