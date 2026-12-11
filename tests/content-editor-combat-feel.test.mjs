// Score Studio's Combat feel section: one entry per hit reaction rule, blocks edited through
// the catalog's own settings, problems from the game's validator, saves that rebuild content.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import CASES from './fixtures/combat-feel-editor.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { LoadEntries } from '../tools/score-studio/contentEditor/contentEntries.js';
import {
    CreateFromTemplate,
} from '../tools/score-studio/contentEditor/newEntry.js';
import { LoadEntryTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import {
    FieldProblems,
    ProblemSlots,
} from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import { HitReactionProblems } from '../tools/score-studio/contentEditor/formKit/hitReactionCheck.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import {
    API_CONFIG,
    EDITOR_CONFIG,
    ExpandedSections,
    UI_CONFIG,
} from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const { titles: TITLES } = CASES;
const SECTIONS = await ExpandedSections();
const SECTION = SECTIONS.find((section) => section.id === CASES.sectionId);
const CATALOG_SECTION = SECTIONS.find((section) => section.id === CASES.catalogSectionId);
const INDENT = UI_CONFIG.sizes[CASES.jsonIndentKey];

function readRepoText(path)
{
    const root = REPO_ROOT.replaceAll(CASES.backslash, CASES.slash);
    const base = `${CASES.fileUrlStart}${root}${CASES.slash}`;
    return readFileSync(new URL(path, base), CASES.textEncoding);
}

function diskApi()
{
    const api = {
        saved: {},
        ReadFile: async (path) => readRepoText(path),
        SaveFile: async (path, text) =>
        {
            api.saved[path] = text;
            return {};
        },
    };
    return api;
}

function openStore()
{
    const api = diskApi();
    return {
        api,
        store: new ContentStore(api, INDENT, () =>
        {}),
    };
}

const ruleOf = (id) => JSON.parse(readRepoText(CASES.rulesFile))[CASES.rulesKey]
    .find((rule) => rule[CASES.idKey] === id);

test(TITLES.entries, async () =>
{
    const { store } = openStore();
    const entries = await LoadEntries(SECTION, EDITOR_CONFIG.fieldSets, store);
    const rules = JSON.parse(readRepoText(CASES.rulesFile))[CASES.rulesKey];
    assert.deepEqual(
        entries.map((entry) => entry.key),
        [
            CASES.sizesEntryKey,
            ...rules.map((rule) => rule[CASES.idKey]),
        ],
    );
});

test(TITLES.types, () =>
{
    const blocks = SECTION.fields.find((field) => field.type === CASES.blockListType);
    const catalog = JSON.parse(readRepoText(CASES.catalogFile))[CASES.catalogPath];
    const types = new Set(
        Object.values(catalog.kinds).flatMap((kind) => Object.values(kind.params))
            .map((param) => param.type),
    );
    for (const type of types)
    {
        assert.ok(blocks.paramInputs[type], type);
    }
});

test(TITLES.save, async () =>
{
    const { api, store } = openStore();
    const entries = await LoadEntries(SECTION, EDITOR_CONFIG.fieldSets, store);
    const entry = entries.find((candidate) => candidate.key === CASES.editedRule);
    const block = entry.Read()[CASES.blocksKey]
        .find((candidate) => candidate[CASES.kindKey] === CASES.editedKind);
    block[CASES.editedParam] = CASES.editedValue;
    entry.Write(entry.Read());
    const result = await store.SaveAll();
    assert.deepEqual(result.saved, [CASES.rulesFile]);
    const saved = JSON.parse(api.saved[CASES.rulesFile]);
    const before = JSON.parse(readRepoText(CASES.rulesFile));
    const savedBlock = saved[CASES.rulesKey]
        .find((rule) => rule[CASES.idKey] === CASES.editedRule)[CASES.blocksKey]
        .find((candidate) => candidate[CASES.kindKey] === CASES.editedKind);
    assert.equal(savedBlock[CASES.editedParam], CASES.editedValue);
    savedBlock[CASES.editedParam] = ruleOf(CASES.editedRule)[CASES.blocksKey]
        .find((candidate) => candidate[CASES.kindKey] === CASES.editedKind)[CASES.editedParam];
    assert.deepEqual(saved, before);
});

test(TITLES.template, async () =>
{
    const { store } = openStore();
    const entries = await LoadEntries(SECTION, EDITOR_CONFIG.fieldSets, store);
    const templates = await LoadEntryTemplates(SECTION, EDITOR_CONFIG.templates, store);
    assert.ok(templates.TemplateIds().includes(CASES.newTemplate));
    const made = CreateFromTemplate({
        section: SECTION,
        store,
        templates,
        entries,
        templateId: CASES.newTemplate,
        id: CASES.newId,
        extension: CASES.noExtension,
    });
    assert.equal(made.id, CASES.newId);
    const rules = store.Root(CASES.rulesFile)[CASES.rulesKey];
    const created = rules.find((rule) => rule[CASES.idKey] === CASES.newId);
    assert.ok(Array.isArray(created[CASES.blocksKey]));
    assert.equal(Object.hasOwn(created, CASES.extendsKey), false);
    assert.ok(created[CASES.whenKey]);
});

test(TITLES.problems, async () =>
{
    const { store } = openStore();
    await store.Load(CASES.catalogFile);
    const catalog = store.Root(CASES.catalogFile)[CASES.catalogPath];
    const problems = HitReactionProblems(CASES.badRule, catalog);
    assert.deepEqual(problems.map((problem) => problem.path), CASES.expectProblemPaths);
    for (const problem of problems)
    {
        assert.ok(problem.message.length > 0);
    }
    await store.Load(CASES.rulesFile);
    for (const rule of store.Root(CASES.rulesFile)[CASES.rulesKey])
    {
        assert.deepEqual(HitReactionProblems(rule, catalog), [], rule[CASES.idKey]);
    }
});

test(TITLES.tri, () =>
{
    const restore = installDom();
    try
    {
        const renderers = CreateFieldRenderers(UI_CONFIG);
        const changes = [];
        const context = {
            path: CASES.triStateField.path,
            onChange: (value) => changes.push(value),
            refresh: () =>
            {},
            kit: UI_CONFIG.formKit,
            problems: new FieldProblems().Scope(CASES.triStateField.path),
            slots: new ProblemSlots(UI_CONFIG.formKit),
        };
        const select = renderers[CASES.triStateType].Control(
            CASES.triStateField,
            true,
            context,
        );
        assert.equal(select.value, CASES.triStates.yes);
        for (const shown of [
            CASES.triStates.no,
            CASES.triStates.yes,
            CASES.triStates.any,
        ])
        {
            select.value = shown;
            select.dispatchEvent(new Event(CASES.changeEvent));
        }
        assert.deepEqual(changes, [
            false,
            true,
            undefined,
        ]);
    }
    finally
    {
        restore();
    }
});

test(TITLES.catalog, async () =>
{
    const { store } = openStore();
    const entries = await LoadEntries(CATALOG_SECTION, EDITOR_CONFIG.fieldSets, store);
    const catalog = JSON.parse(readRepoText(CASES.catalogFile))[CASES.catalogPath];
    assert.equal(entries.length, Object.keys(catalog.kinds).length + 1);
    assert.ok(entries.every((entry) => !entry.Remove));
});

test(TITLES.rebuild, () =>
{
    const rules = [
        API_CONFIG.rebuild.pathPattern,
        ...API_CONFIG.rebuild.rules.map((rule) => rule.pathPattern),
    ];
    for (const file of [
        CASES.rulesFile,
        CASES.catalogFile,
    ])
    {
        assert.ok(rules.some((pattern) => new RegExp(pattern).test(file)), file);
    }
});
