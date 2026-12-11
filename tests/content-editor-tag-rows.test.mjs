// A new record made through the Studio create path writes its own tagging rows.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-tag-rows.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { EntryTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { CreateJoined } from '../tools/score-studio/contentEditor/joinedCreate.js';
import { CreateFromTemplate } from '../tools/score-studio/contentEditor/newEntry.js';
import { RunCreateHooks } from '../tools/score-studio/contentEditor/createHooks.js';
import '../tools/score-studio/contentEditor/tagRowsHook.js';
import '../tools/score-studio/contentEditor/listRowsHook.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ExpandedSections, EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const TEXT = fixture.encoding;
const TEMPLATES = JSON.parse(readFileSync(join(REPO_ROOT, EDITOR_CONFIG.templates.file), TEXT));
const SECTIONS = await ExpandedSections();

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
    const entries = await LoadEntries(section, {}, store);
    return {
        store,
        entries,
    };
}

async function made(made)
{
    const section = SECTIONS.find((candidate) => candidate.id === made.sectionId);
    const opened = await open(section);
    const create = section.join
        ? CreateJoined
        : CreateFromTemplate;
    const result = await create({
        section,
        store: opened.store,
        templates: new EntryTemplates(
            TEMPLATES.kinds[made.kindId],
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
        extension: fixture.extension,
    });
    assert.equal(result.problem, undefined);
    const context = {
        id: result.id,
        key: result.key,
        fields: result.fields,
        values: made.values ?? {},
        section,
        store: opened.store,
    };
    await RunCreateHooks(section.onCreate, context);
    return {
        context,
        store: opened.store,
        section,
    };
}

function taggingRows(store)
{
    const table = store.Root(fixture.taggingFile);
    return table.rows.map((cells) => fixture.columns.map((column) =>
    {
        return cells[table.columns.indexOf(column)];
    }));
}

function holds(rows, wanted)
{
    return rows.some((row) => row.join() === wanted.join());
}

for (const made_ of Object.values(fixture.cases))
{
    test(made_.title, async () =>
    {
        const { store } = await made(made_);
        const rows = taggingRows(store);
        for (const wanted of made_.rows)
        {
            assert.equal(holds(rows, wanted), true, wanted.join());
        }
    });
}

test(fixture.relic.title, async () =>
{
    const { store } = await made(fixture.relic);
    const rows = taggingRows(store);
    for (const wanted of fixture.relic.rows)
    {
        assert.equal(holds(rows, wanted), true, wanted.join());
    }
});

test(fixture.repeat.title, async () =>
{
    const { store, context, section } = await made(fixture.cases[fixture.repeat.caseId]);
    await RunCreateHooks(section.onCreate, context);
    const rows = taggingRows(store);
    const wanted = fixture.cases[fixture.repeat.caseId].rows[0];
    assert.equal(rows.filter((row) => row.join() === wanted.join()).length, 1);
});

test(fixture.unlocks.title, async () =>
{
    const made_ = fixture.cases[fixture.unlocks.caseId];
    const { store, context, section } = await made(made_);
    await RunCreateHooks(section.onCreate, context);
    const list = store.Root(fixture.unlocks.file)[fixture.unlocks.list];
    assert.equal(list.filter((id) => id === made_.id).length, 1);
});
