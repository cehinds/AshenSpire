// Each stock class's Signature, Ability and special card fields draw with no problem.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-stock-classes.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { RegisterRecordSource } from '../tools/score-studio/contentEditor/formKit/recordSources.js';
import {
    FieldProblems,
    ProblemSlots,
} from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import {
    SourceFiles,
    SourceItems,
    SourceOptions,
} from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { ExpandedSections, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const SECTIONS = await ExpandedSections();

function readJson(path)
{
    return JSON.parse(readFileSync(join(REPO_ROOT, path), fixture.encoding));
}

test(fixture.title, async () =>
{
    RegisterRecordSource(fixture.recordsName, () => []);
    const section = SECTIONS.find((entry) => entry.id === fixture.sectionId);
    const store = new ContentStore(
        { ReadFile: async (path) => readFileSync(join(REPO_ROOT, path), fixture.encoding) },
        UI_CONFIG.sizes.jsonIndent,
        () => {},
    );
    const classes = readJson(fixture.classesFile);
    const specials = readJson(fixture.starterFile)[fixture.specialsKey];
    assert.equal(classes.length, fixture.classCount);
    const restore = installDom();
    try
    {
        const renderers = CreateFieldRenderers(UI_CONFIG);
        for (const field of fixture.fields)
        {
            const configured = section.fields.find((candidate) => candidate.path === field.path);
            const files = SourceFiles(configured.from, SECTIONS);
            await Promise.all(files.map((file) => store.Load(file)));
            for (const record of classes)
            {
                const stored = field.specialOf
                    ? specials[record.id]
                    : record[field.storedKey];
                const problems = new FieldProblems();
                const context = {
                    path: field.path,
                    onChange: () => {},
                    refresh: () => {},
                    listId: () => '',
                    options: (source) => SourceOptions(source, { store, sections: SECTIONS }),
                    items: (source) => SourceItems(source, { store, sections: SECTIONS }),
                    entryValue: () => record,
                    kit: UI_CONFIG.formKit,
                    problems: problems.Scope(fixture.scopeKey),
                    slots: new ProblemSlots(UI_CONFIG.formKit),
                };
                renderers.select.Control(configured, stored, context);
                assert.equal(problems.Count(), 0, [record.id, field.path, stored].join(fixture.joiner));
            }
        }
    }
    finally
    {
        restore();
    }
});
