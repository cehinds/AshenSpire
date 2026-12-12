// A record made without its tagging rows gets them when the project opens; shipped ones do not.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-tag-rows-backfill.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import { EntryTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { CreateJoined } from '../tools/score-studio/contentEditor/joinedCreate.js';
import { CreateFromTemplate } from '../tools/score-studio/contentEditor/newEntry.js';
import { BackfillRows } from '../tools/score-studio/contentEditor/tagRowsBackfill.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ExpandedSections, EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const TEXT = fixture.encoding;
const TEMPLATES = JSON.parse(readFileSync(join(REPO_ROOT, EDITOR_CONFIG.templates.file), TEXT));
const SECTIONS = await ExpandedSections();

function newStore()
{
    return new ContentStore(
        {
            ReadFile: async (path) => readFileSync(join(REPO_ROOT, path), TEXT),
            ListFolder: async () => [],
        },
        UI_CONFIG.sizes.jsonIndent,
        () => {},
    );
}

async function createWithoutHooks(store, made)
{
    const section = SECTIONS.find((candidate) => candidate.id === made.sectionId);
    const entries = await LoadEntries(section, {}, store);
    const create = section.join
        ? CreateJoined
        : CreateFromTemplate;
    const result = await create({
        section,
        store,
        templates: new EntryTemplates(
            TEMPLATES.kinds[made.kindId],
            TEMPLATES.messages,
            TEMPLATES.idPattern,
        ),
        entries,
        templateId: made.templateId,
        id: made.id,
        values: {
            ...made.values,
            name: made.name,
        },
        extension: fixture.extension,
    });
    assert.equal(result.problem, undefined);
}

function holds(store, wanted)
{
    const table = store.Root(fixture.taggingFile);
    return table.rows.some((cells) => wanted.every(
        (value, index) => cells[table.columns.indexOf(fixture.columns[index])] === value,
    ));
}

for (const made of fixture.cases)
{
    test(made.title, async () =>
    {
        const store = newStore();
        await createWithoutHooks(store, made);
        const context = {
            sections: SECTIONS,
            fieldSets: {},
            store,
        };
        await store.Load(fixture.taggingFile);
        assert.equal(holds(store, made.rows[0]), false);
        const written = await BackfillRows(context);
        assert.equal(written, made.written);
        for (const wanted of made.rows)
        {
            assert.equal(holds(store, wanted), true, wanted.join());
        }
        assert.equal(await BackfillRows(context), 0);
    });
}

test(fixture.shipped.title, async () =>
{
    const store = newStore();
    const written = await BackfillRows({
        sections: SECTIONS,
        fieldSets: {},
        store,
    });
    assert.equal(written, 0);
});
