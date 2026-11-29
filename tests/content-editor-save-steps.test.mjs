// Score Studio's save steps: an edit to a feature's saved model, the step old saves need, and
// that step written into the feature. Features and templates come from the repo's JSON.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
    FeatureSteps,
    HAND_WORK,
    MODEL_OPS,
    ModelChange,
    NeedsStep,
    PAIR_CHOICES,
    PairKey,
    StepForChange,
    WriteStep,
} from '../tools/score-studio/contentEditor/mechanics/modelChange.js';
import { FeaturePanels } from '../tools/score-studio/contentEditor/mechanics/featurePanels.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const FEATURES_FOLDER = 'content/source/features';
const WARD_FILE = `${FEATURES_FOLDER}/defense/ward.json`;
const JSON_INDENT = 2;
const SAVES_TEXT = UI_CONFIG.mechanics.saves.text;

function readRepoJson(path)
{
    return JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8'));
}

const WARD = readRepoJson(WARD_FILE);
const PARENT = readRepoJson(`${FEATURES_FOLDER}/features.json`);
const TEMPLATES = readRepoJson(`${FEATURES_FOLDER}/templates.json`);
const SHAPE_KEYS = PARENT.runtimeHistory.savedShapeKeys;
const SCOPE = PARENT.migrations.defaultScope;
const STATUS_TEMPLATE = 'statusBase';
const BASE_TEMPLATE = TEMPLATES[STATUS_TEMPLATE].extends;
const [STACKS_NAME] = Object.keys(TEMPLATES[STATUS_TEMPLATE].model);
const STACKS_FIELD = TEMPLATES[STATUS_TEMPLATE].model[STACKS_NAME];
const FIRST_VERSION = TEMPLATES[BASE_TEMPLATE].modelVersion;
const NEW_NAME = 'count';
const NEW_SAVED_AT = STACKS_FIELD.savedAt.replace(STACKS_NAME, NEW_NAME);
const OTHER_TYPE = 'number';
const NEW_LABEL = 'layer';

// Ward as a feature that owns its model, so a field can be renamed or removed.
function ownModelWard()
{
    const ward = structuredClone(WARD);
    ward.extends = BASE_TEMPLATE;
    ward.model = {
        [STACKS_NAME]: structuredClone(STACKS_FIELD),
    };
    return ward;
}

function renamed(feature)
{
    const edited = structuredClone(feature);
    edited.model = {
        [NEW_NAME]: {
            ...STACKS_FIELD,
            savedAt: NEW_SAVED_AT,
        },
    };
    return edited;
}

function change(saved, edited, choices = {})
{
    return ModelChange({
        saved,
        edited,
        templates: TEMPLATES,
        shapeKeys: SHAPE_KEYS,
        choices,
    });
}

const RENAME_OP = {
    op: MODEL_OPS.rename,
    from: STACKS_FIELD.savedAt,
    to: NEW_SAVED_AT,
};

test('a field renamed with the same type proposes renameField from old to new savedAt', () =>
{
    const saved = ownModelWard();
    const found = change(saved, renamed(saved));
    assert.equal(found.changed, true);
    assert.deepEqual(found.ops, [RENAME_OP]);
    assert.deepEqual(found.pairs.map((pair) => pair.choice), [PAIR_CHOICES.rename]);
});

test('a renamed pair the owner marks remove and add drops the old field and adds the new', () =>
{
    const saved = ownModelWard();
    const choices = {
        [PairKey(STACKS_NAME, NEW_NAME)]: PAIR_CHOICES.replace,
    };
    const found = change(saved, renamed(saved), choices);
    assert.deepEqual(found.ops, [
        {
            op: MODEL_OPS.remove,
            path: STACKS_FIELD.savedAt,
        },
        {
            op: MODEL_OPS.add,
            path: NEW_SAVED_AT,
            default: STACKS_FIELD.default,
        },
    ]);
});

test('an added field proposes addField at its savedAt with its default', () =>
{
    const saved = ownModelWard();
    const edited = structuredClone(saved);
    edited.model[NEW_NAME] = {
        ...STACKS_FIELD,
        type: OTHER_TYPE,
        savedAt: NEW_SAVED_AT,
    };
    assert.deepEqual(change(saved, edited).ops, [
        {
            op: MODEL_OPS.add,
            path: NEW_SAVED_AT,
            default: STACKS_FIELD.default,
        },
    ]);
});

test('a removed field proposes removeField at its savedAt', () =>
{
    const saved = ownModelWard();
    const edited = structuredClone(saved);
    edited.model = {};
    assert.deepEqual(change(saved, edited).ops, [
        {
            op: MODEL_OPS.remove,
            path: STACKS_FIELD.savedAt,
        },
    ]);
});

test('a moved savedAt on an inherited field proposes renameField', () =>
{
    const edited = structuredClone(WARD);
    edited.model = {
        [STACKS_NAME]: {
            savedAt: NEW_SAVED_AT,
        },
    };
    const found = change(WARD, edited);
    assert.deepEqual(found.ops, [RENAME_OP]);
    assert.deepEqual(found.pairs, []);
});

test('a label, hint or default change needs no step', () =>
{
    const edited = structuredClone(WARD);
    edited.model = {
        [STACKS_NAME]: {
            label: NEW_LABEL,
            default: STACKS_FIELD.default + 1,
        },
    };
    const found = change(WARD, edited);
    assert.equal(found.changed, false);
    assert.equal(NeedsStep(found, edited, { templates: TEMPLATES, scope: SCOPE }), false);
});

test('a type change asks for a step with no ops, as a value map cannot be guessed', () =>
{
    const edited = structuredClone(WARD);
    edited.model = {
        [STACKS_NAME]: {
            type: OTHER_TYPE,
        },
    };
    const found = change(WARD, edited);
    assert.equal(found.changed, true);
    assert.deepEqual(found.ops, []);
    assert.deepEqual(found.handWork, [
        {
            field: STACKS_NAME,
            reason: HAND_WORK.valueMap,
        },
    ]);
});

test('writing the step raises modelVersion, and writing again updates the same step', () =>
{
    const saved = ownModelWard();
    const edited = renamed(saved);
    const options = {
        templates: TEMPLATES,
        scope: SCOPE,
    };
    const first = change(saved, edited);
    assert.equal(NeedsStep(first, edited, options), true);
    WriteStep(edited, StepForChange(first, SCOPE), TEMPLATES);
    assert.equal(edited.modelVersion, first.fromVersion + 1);
    assert.deepEqual(FeatureSteps(edited, TEMPLATES), [
        {
            from: first.fromVersion,
            to: first.fromVersion + 1,
            scope: SCOPE,
            ops: [RENAME_OP],
        },
    ]);
    assert.equal(NeedsStep(change(saved, edited), edited, options), false);
    edited.model[NEW_NAME].type = OTHER_TYPE;
    const second = change(saved, edited);
    assert.equal(NeedsStep(second, edited, options), true);
    WriteStep(edited, StepForChange(second, SCOPE), TEMPLATES);
    assert.equal(FeatureSteps(edited, TEMPLATES).length, 1);
    assert.equal(edited.modelVersion, first.fromVersion + 1);
});

// Every text in a drawn fake-DOM tree, depth first.
function textsOf(element)
{
    return [
        element.textContent,
        ...element.children.flatMap(textsOf),
    ].filter(Boolean);
}

// FeaturePanels over the Defense section with Ward open as an unsaved, editable file.
function wardPanels()
{
    const ownFolder = WARD_FILE.slice(0, WARD_FILE.lastIndexOf('/'));
    const config = ResolveSections(EDITOR_CONFIG).find((section) => section.folder === ownFolder);
    const store = new ContentStore(null, JSON_INDENT, () =>
    {});
    for (const file of [...Object.values(config.featureFiles), WARD_FILE])
    {
        store.File(file).Reset(JSON.stringify(readRepoJson(file)));
    }
    const entry = {
        file: WARD_FILE,
        Read: () => store.Root(WARD_FILE),
    };
    const section = {
        config,
        store,
        ui: UI_CONFIG,
        entries: [entry],
        selected: entry,
        AfterChange: () => panels.Update(),
    };
    const panels = new FeaturePanels(section);
    panels.Render();
    return {
        panels,
        entry,
        store,
    };
}

function moveStacks(ward, savedAt)
{
    ward.model = {
        [STACKS_NAME]: {
            savedAt,
        },
    };
}

test('the Saves panel asks for a step, and Write step adds it and raises modelVersion', () =>
{
    const restore = installDom();
    try
    {
        const { panels, entry, store } = wardPanels();
        panels.Update();
        assert.ok(!textsOf(panels.host).includes(SAVES_TEXT.needsStep));
        moveStacks(entry.Read(), NEW_SAVED_AT);
        store.MarkChanged(WARD_FILE);
        panels.Update();
        assert.ok(textsOf(panels.host).includes(SAVES_TEXT.needsStep));
        panels.saves.Write(entry);
        const ward = entry.Read();
        assert.equal(ward.modelVersion, FIRST_VERSION + 1);
        assert.deepEqual(ward.migrations, [
            {
                from: FIRST_VERSION,
                to: FIRST_VERSION + 1,
                scope: SCOPE,
                ops: [RENAME_OP],
            },
        ]);
        const texts = textsOf(panels.host);
        assert.ok(!texts.includes(SAVES_TEXT.needsStep));
        assert.ok(texts.includes(FillTemplate(SAVES_TEXT.stepLabel, ward.migrations[0])));
        assert.equal(panels.message, FillTemplate(SAVES_TEXT.written, ward.migrations[0]));
        assert.equal(store.File(WARD_FILE).dirty, true);
    }
    finally
    {
        restore();
    }
});

test('a second Write step in one edit updates the step instead of adding one', () =>
{
    const restore = installDom();
    try
    {
        const { panels, entry } = wardPanels();
        moveStacks(entry.Read(), NEW_SAVED_AT);
        panels.saves.Write(entry);
        const otherSavedAt = NEW_SAVED_AT.replace(NEW_NAME, NEW_LABEL);
        moveStacks(entry.Read(), otherSavedAt);
        panels.Update();
        assert.ok(textsOf(panels.host).includes(SAVES_TEXT.needsStep));
        panels.saves.Write(entry);
        const ward = entry.Read();
        assert.equal(ward.migrations.length, 1);
        assert.equal(ward.modelVersion, FIRST_VERSION + 1);
        assert.equal(ward.migrations[0].ops[0].to, otherSavedAt);
    }
    finally
    {
        restore();
    }
});
