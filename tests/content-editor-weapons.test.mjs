// The Weapons section over the real game files: a new weapon lands in every file the engine
// reads one from, with the shipped template's values. Nothing is written to disk.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-weapons.json' with { type: 'json' };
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
const SECTION = (await ExpandedSections()).find((section) => section.id === fixture.sectionId);

async function open()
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
        SECTION,
        NO_FIELD_SETS,
        store,
    );
    return {
        store,
        entries,
    };
}

function make(opened, made)
{
    return CreateJoined({
        section: SECTION,
        store: opened.store,
        templates: new EntryTemplates(
            TEMPLATES.kinds[fixture.kindId],
            TEMPLATES.messages,
            TEMPLATES.idPattern,
        ),
        entries: opened.entries,
        templateId: made.templateId,
        id: made.id,
        values: { name: made.name },
    });
}

function homeValue(opened, homeId, id)
{
    return opened.store.Root(SECTION.join.homes[homeId].file);
}

test('every shipped weapon reads as one record with a row, a gear entry and a package', async () =>
{
    const { entries } = await open();
    assert.ok(entries.length > 0);
    const incomplete = entries.filter((entry) => entry.MissingHomes().length > 0);
    assert.deepEqual(incomplete.map((entry) => entry.key), []);
});

test('a two-handed weapon is written to the row, the gear list, the package and the type', async () =>
{
    const opened = await open();
    const result = await make(opened, fixture.newWeapon);
    assert.equal(result.key, fixture.newWeapon.id);
    const { expected } = fixture;
    const table = homeValue(opened, 'piece');
    const row = table.rows.find((cells) => cells[0] === fixture.newWeapon.id);
    const record = CsvRecord(table, row);
    for (const [column, value] of Object.entries(expected.csvColumns))
    {
        assert.equal(record[column], value, column);
    }
    const gear = homeValue(opened, 'gear').find((item) => item.id === fixture.newWeapon.id);
    assert.equal(gear.name, expected.gearName);
    const packaged = homeValue(opened, 'package')
        .find((item) => item.weaponId === fixture.newWeapon.id);
    assert.equal(packaged.package.handsRequired, expected.handsRequired);
    assert.equal(packaged.package.compatibility, expected.compatibility);
    assert.equal(
        homeValue(opened, 'type').items[fixture.newWeapon.id],
        expected.weaponType,
    );
});

test('a one-handed weapon states one hand in its package', async () =>
{
    const opened = await open();
    await make(opened, fixture.oneHander);
    const packaged = homeValue(opened, 'package')
        .find((item) => item.weaponId === fixture.oneHander.id);
    assert.equal(packaged.package.handsRequired, fixture.expected.oneHandsRequired);
});

test('an id that differs from a shipped weapon only in letter case is refused', async () =>
{
    const opened = await open();
    const result = await make(
        opened,
        {
            ...fixture.oneHander,
            id: fixture.clashId,
        },
    );
    assert.equal(Boolean(result.problem), true);
});
