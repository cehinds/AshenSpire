// New from template in the Game content tab: id rules, the written shape, the resolved view,
// and the inherited or own state of each field with Override. Words come from templates.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import {
    ApplyTemplates,
    EntryTemplates,
} from '../tools/score-studio/contentEditor/entryTemplates.js';
import {
    InheritedFieldState,
    SetOverride,
} from '../tools/score-studio/contentEditor/inheritedValue.js';
import { CreateFromTemplate } from '../tools/score-studio/contentEditor/newEntry.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { API_CONFIG, EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const TEMPLATES_FILE = JSON.parse(readFileSync(join(REPO_ROOT, EDITOR_CONFIG.templates.file)));
const MESSAGES = TEMPLATES_FILE.messages;
const SECTIONS = ResolveSections(EDITOR_CONFIG);
const EXTENSION = API_CONFIG.listExtension;
const INDENT = UI_CONFIG.sizes.jsonIndent;
const NEW_ID = 'qa.newEntry';
const TAKEN_ID = 'core.strike';
const PATH_LIKE_ID = '../outside';
const HIDDEN_ID = '_boss';
const TAKEN_SHEET = 'huskBrute';

function section(sectionId)
{
    return SECTIONS.find((candidate) => candidate.id === sectionId);
}

function templatesFor(sectionConfig)
{
    return new EntryTemplates(
        TEMPLATES_FILE.kinds[sectionConfig.templates],
        MESSAGES,
        TEMPLATES_FILE.idPattern,
    );
}

function firstTemplate(templates)
{
    return templates.TemplateIds()[0];
}

// A store whose files are already open with the given values, so nothing is read from disk.
function openStore(files)
{
    const store = new ContentStore({}, INDENT, () => {});
    for (const [path, value] of Object.entries(files))
    {
        store.File(path).Reset(`${JSON.stringify(value)}\n`);
    }
    return store;
}

function create(sectionConfig, store, entries, id)
{
    const templates = templatesFor(sectionConfig);
    return CreateFromTemplate({
        section: sectionConfig,
        store,
        templates,
        entries,
        templateId: firstTemplate(templates),
        id,
        extension: EXTENSION,
    });
}

test('every templated section names a kind the templates file has', () =>
{
    const templated = SECTIONS.filter((candidate) => candidate.templates);
    assert.ok(templated.length > 0);
    for (const sectionConfig of templated)
    {
        const kind = TEMPLATES_FILE.kinds[sectionConfig.templates];
        assert.ok(kind, sectionConfig.id);
        assert.ok(templatesFor(sectionConfig).TemplateIds().length > 0, sectionConfig.id);
    }
});

test('an empty id is refused with the configured message', () =>
{
    const cards = section('cards');
    const store = openStore({ [cards.file]: [] });
    const result = create(cards, store, [], '   ');
    assert.equal(result.problem, MESSAGES.emptyId);
    assert.deepEqual(store.DirtyPaths(), []);
});

test('an id with a path character is refused with the configured message', () =>
{
    const enemies = section('enemies');
    const store = openStore({});
    const result = create(enemies, store, [], PATH_LIKE_ID);
    assert.equal(result.problem, FillTemplate(MESSAGES.badId, { id: PATH_LIKE_ID }));
    assert.deepEqual(store.DirtyPaths(), []);
});

test('an id an array file already has is a clash', () =>
{
    const cards = section('cards');
    const store = openStore({ [cards.file]: [{ id: TAKEN_ID }] });
    const result = create(cards, store, [{ key: TAKEN_ID }], TAKEN_ID);
    assert.equal(result.problem, FillTemplate(MESSAGES.idClash, { id: TAKEN_ID }));
    assert.equal(store.Root(cards.file).length, 1);
});

test('an id whose file a folder already has is a clash', () =>
{
    const enemies = section('enemies');
    const store = openStore({});
    const entries = [{ key: `${TAKEN_SHEET}${EXTENSION}` }];
    const result = create(enemies, store, entries, TAKEN_SHEET);
    assert.equal(result.problem, FillTemplate(MESSAGES.idClash, { id: TAKEN_SHEET }));
    assert.deepEqual(store.DirtyPaths(), []);
});

test('a new card is pushed as just its id and template, and the file is unsaved', () =>
{
    const cards = section('cards');
    const store = openStore({ [cards.file]: [{ id: TAKEN_ID }] });
    const templates = templatesFor(cards);
    const result = create(cards, store, [{ key: TAKEN_ID }], ` ${NEW_ID} `);
    assert.equal(result.key, NEW_ID);
    assert.deepEqual(store.Root(cards.file)[1], {
        id: NEW_ID,
        extends: firstTemplate(templates),
    });
    assert.deepEqual(store.DirtyPaths(), [cards.file]);
});

test('a new enemy is a new unsaved file named after its id', () =>
{
    const enemies = section('enemies');
    const store = openStore({});
    const templates = templatesFor(enemies);
    const result = create(enemies, store, [], NEW_ID);
    const path = `${enemies.folder}/${NEW_ID}${EXTENSION}`;
    assert.equal(result.key, `${NEW_ID}${EXTENSION}`);
    assert.deepEqual(store.Root(path), {
        id: NEW_ID,
        extends: firstTemplate(templates),
    });
    assert.deepEqual(store.DirtyPaths(), [path]);
});

test('the list view of a templated entry is resolved; the raw entry is left alone', () =>
{
    const templates = templatesFor(section('cards'));
    const raw = templates.NewEntry(NEW_ID, firstTemplate(templates));
    const entry = {
        key: NEW_ID,
        Read: () => raw,
    };
    ApplyTemplates([entry], templates);
    const resolved = templates.Inherited(raw);
    assert.equal(entry.View().name, resolved.name);
    assert.equal(raw.name, undefined);
});

test('an unknown template shows its plain message', () =>
{
    const templates = templatesFor(section('cards'));
    const raw = {
        id: NEW_ID,
        extends: 'noSuchTemplate',
    };
    const expected = FillTemplate(MESSAGES.unknownTemplate, {
        id: NEW_ID,
        template: 'noSuchTemplate',
    });
    assert.deepEqual(templates.Problems(raw, NEW_ID), [expected]);
});

test('a field the entry does not set is inherited; one it sets is its own', () =>
{
    const inherited = {
        name: 'New Card',
        stats: {
            levelProfile: {
                min: 1,
                max: 3,
            },
        },
    };
    const raw = {
        id: NEW_ID,
        stats: {
            levelProfile: {
                max: 5,
            },
        },
    };
    assert.deepEqual(InheritedFieldState(raw, inherited, 'name'), {
        own: false,
        value: 'New Card',
        canOverride: true,
    });
    assert.equal(InheritedFieldState(raw, inherited, 'stats.levelProfile.min').own, false);
    assert.equal(InheritedFieldState(raw, inherited, 'stats.levelProfile.max').value, 5);
    assert.equal(InheritedFieldState(raw, inherited, 'flavor').canOverride, false);
});

test('override copies the inherited value; un-override removes it and its empty parents', () =>
{
    const inherited = {
        effects: [{ op: 'damage', amount: 6 }],
        stats: {
            levelProfile: {
                min: 1,
            },
        },
    };
    const raw = {
        id: NEW_ID,
    };
    SetOverride(raw, inherited, 'effects', true);
    assert.deepEqual(raw.effects, inherited.effects);
    raw.effects[0].amount = 9;
    assert.equal(inherited.effects[0].amount, 6);
    SetOverride(raw, inherited, 'stats.levelProfile.min', true);
    assert.equal(raw.stats.levelProfile.min, 1);
    SetOverride(raw, inherited, 'stats.levelProfile.min', false);
    SetOverride(raw, inherited, 'effects', false);
    assert.deepEqual(raw, { id: NEW_ID });
});

test('an id that differs from a used one only in case is a clash', () =>
{
    const enemies = section('enemies');
    const store = openStore({});
    const entries = [{ key: `${TAKEN_SHEET}${EXTENSION}` }];
    const shouted = TAKEN_SHEET.toUpperCase();
    const result = create(enemies, store, entries, shouted);
    assert.equal(result.problem, FillTemplate(MESSAGES.idClash, { id: shouted }));
});

test('an id that starts with an underscore is refused', () =>
{
    const enemies = section('enemies');
    const store = openStore({});
    const result = create(enemies, store, [], HIDDEN_ID);
    assert.equal(result.problem, FillTemplate(MESSAGES.badId, { id: HIDDEN_ID }));
});

test('Duplicate As copies authored fields, changes only id, and refuses a taken id', () =>
{
    const config = section('cards');
    const templates = templatesFor(config);
    const store = openStore({ [config.file]: [] });
    const value = { id: 'qa.original', name: 'Authored', extends: firstTemplate(templates),
        effects: [{ op: 'block', amount: 3 }] };
    const createCopy = (id, entries = []) => CreateFromTemplate({ section: config, store,
        templates, entries, templateId: firstTemplate(templates), id, extension: EXTENSION, value });
    assert.equal(createCopy(NEW_ID).key, NEW_ID);
    assert.deepEqual(store.Root(config.file)[0], { ...value, id: NEW_ID });
    assert.ok(createCopy(NEW_ID, [{ key: NEW_ID }]).problem);
    assert.equal(store.Root(config.file).length, 1);
    assert.equal(value.id, 'qa.original');
});
