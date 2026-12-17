// Score Studio's save steps: a saved-model edit, the step old saves need, and Write step.
// Features and templates come from the repo's JSON.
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
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import { BuildFeatureCatalog } from '../src/model/features/featureCatalog.js';
import {
    FeatureMigrationProblems,
    MigrateRunFeatures,
} from '../src/model/features/featureMigrations.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';
import { FieldProblems } from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import { RunFieldChecks } from '../tools/score-studio/contentEditor/formKit/fieldChecks.js';
import { SAVE_STEP_CHECK } from '../tools/score-studio/contentEditor/mechanics/saveStepCheck.js';

const FEATURES_FOLDER = 'games/ashenspire/content/features';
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
const METHODS = readRepoJson(`${FEATURES_FOLDER}/methods.json`);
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

// Shipped Ward without its own saved step or version, as a file nobody has written a step for.
function bareWard()
{
    const ward = structuredClone(WARD);
    delete ward.migrations;
    delete ward.modelVersion;
    return ward;
}

// Ward as a feature that owns its model, so a field can be renamed or removed.
function ownModelWard()
{
    const ward = bareWard();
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

function change(
    saved,
    edited,
    choices = {},
)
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

const STEP_OPTIONS = {
    templates: TEMPLATES,
    scope: SCOPE,
};

function needsStep(found, edited)
{
    return NeedsStep(
        found,
        edited,
        STEP_OPTIONS,
    );
}

function writeFound(edited, found)
{
    WriteStep(
        edited,
        StepForChange(found, SCOPE),
        TEMPLATES,
    );
}

// One saved fighter holding `status` as Ward, loaded through the catalog's steps.
function loadedStatus(catalog, status)
{
    const run = {
        combatEntered: {
            snapshot: {
                player: {
                    statuses: {
                        [WARD.statusId]: structuredClone(status),
                    },
                },
                enemies: [],
            },
        },
    };
    MigrateRunFeatures(run, catalog);
    return run.combatEntered.snapshot.player.statuses[WARD.statusId];
}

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
    const found = change(
        saved,
        renamed(saved),
        choices,
    );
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
    assert.equal(
        NeedsStep(
            found,
            edited,
            { templates: TEMPLATES, scope: SCOPE },
        ),
        false,
    );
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
    const first = change(saved, edited);
    assert.equal(needsStep(first, edited), true);
    writeFound(edited, first);
    assert.equal(edited.modelVersion, first.fromVersion + 1);
    assert.deepEqual(FeatureSteps(edited, TEMPLATES), [
        {
            from: first.fromVersion,
            to: first.fromVersion + 1,
            scope: SCOPE,
            ops: [RENAME_OP],
        },
    ]);
    assert.equal(needsStep(change(saved, edited), edited), false);
    edited.model[NEW_NAME].type = OTHER_TYPE;
    const second = change(saved, edited);
    assert.equal(needsStep(second, edited), true);
    writeFound(edited, second);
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
    const store = new ContentStore(
        null,
        JSON_INDENT,
        () =>
        {},
    );
    for (const file of Object.values(config.featureFiles))
    {
        store.File(file).Reset(JSON.stringify(readRepoJson(file)));
    }
    // Shipped Ward carries its own saved step; the panel tests start from one with none.
    store.File(WARD_FILE).Reset(JSON.stringify(bareWard()));
    const entry = {
        key: WARD_FILE,
        file: WARD_FILE,
        Read: () => store.Root(WARD_FILE),
    };
    const section = {
        config,
        store,
        ui: UI_CONFIG,
        entries: [entry],
        selected: entry,
        showJson: false,
        AfterChange: () => panels.Update(),
        RenderForm: () => panels.Update(),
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
        const {
            panels,
            entry,
            store,
        } = wardPanels();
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

test('a written step changes only when Rewrite step is clicked, and is replaced whole', () =>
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
        assert.deepEqual(entry.Read().migrations[0].ops, [RENAME_OP]);
        assert.ok(textsOf(panels.host).includes(SAVES_TEXT.rewriteButton));
        panels.saves.Rewrite(entry);
        const ward = entry.Read();
        assert.equal(ward.migrations.length, 1);
        assert.equal(ward.modelVersion, FIRST_VERSION + 1);
        assert.deepEqual(ward.migrations[0].ops, [
            {
                ...RENAME_OP,
                to: otherSavedAt,
            },
        ]);
        assert.ok(!textsOf(panels.host).includes(SAVES_TEXT.rewriteButton));
    }
    finally
    {
        restore();
    }
});

const OTHER_STATUS_ID = 'guard';
const OTHER_PARENT_SAVED_AT = `${NEW_NAME}.${STACKS_NAME}`;

// The written step's problems as the content build finds them, from the real catalog.
function writtenStepProblems(saved, edited)
{
    const found = change(saved, edited);
    WriteStep(
        edited,
        StepForChange(found, SCOPE),
        TEMPLATES,
    );
    const { catalog } = BuildFeatureCatalog({
        parent: PARENT,
        templates: TEMPLATES,
        methods: METHODS,
        features: [edited],
    });
    return FeatureMigrationProblems(catalog.features[edited.id], PARENT);
}

function withStacksAt(feature, savedAt)
{
    const edited = structuredClone(feature);
    edited.model = {
        [STACKS_NAME]: {
            ...edited.model?.[STACKS_NAME],
            savedAt,
        },
    };
    return edited;
}

test('a changed status id is hand work, never a step op', () =>
{
    const edited = structuredClone(WARD);
    edited.statusId = OTHER_STATUS_ID;
    const found = change(WARD, edited);
    assert.equal(found.changed, true);
    assert.deepEqual(found.ops, []);
    assert.deepEqual(found.handWork, [
        {
            field: STACKS_NAME,
            reason: HAND_WORK.saveKey,
        },
    ]);
});

test('a move into another object drops the old field and adds the new, never a rename', () =>
{
    const edited = withStacksAt(WARD, OTHER_PARENT_SAVED_AT);
    assert.deepEqual(change(WARD, edited).ops, [
        {
            op: MODEL_OPS.remove,
            path: STACKS_FIELD.savedAt,
        },
        {
            op: MODEL_OPS.add,
            path: OTHER_PARENT_SAVED_AT,
            default: STACKS_FIELD.default,
        },
    ]);
    assert.deepEqual(change(WARD, edited).handWork, [
        {
            field: STACKS_NAME,
            reason: HAND_WORK.valueReset,
        },
    ]);
    assert.deepEqual(writtenStepProblems(WARD, edited), []);
});

test('a field key renamed with the same savedAt needs a step with no ops', () =>
{
    const saved = ownModelWard();
    const edited = structuredClone(saved);
    edited.model = {
        [NEW_NAME]: structuredClone(STACKS_FIELD),
    };
    const found = change(saved, edited);
    assert.equal(found.changed, true);
    assert.deepEqual(found.ops, []);
    assert.deepEqual(writtenStepProblems(saved, edited), []);
});

test('every op Write step writes passes the content build checks', () =>
{
    const saved = ownModelWard();
    const replaceChoice = {
        [PairKey(STACKS_NAME, NEW_NAME)]: PAIR_CHOICES.replace,
    };
    assert.deepEqual(writtenStepProblems(WARD, withStacksAt(WARD, NEW_SAVED_AT)), []);
    assert.deepEqual(writtenStepProblems(saved, renamed(saved)), []);
    const removed = structuredClone(saved);
    removed.model = {};
    assert.deepEqual(writtenStepProblems(saved, removed), []);
    const added = structuredClone(saved);
    added.model[NEW_NAME] = {
        ...STACKS_FIELD,
        type: OTHER_TYPE,
        savedAt: NEW_SAVED_AT,
    };
    assert.deepEqual(writtenStepProblems(saved, added), []);
    const replaced = renamed(saved);
    const found = change(
        saved,
        replaced,
        replaceChoice,
    );
    WriteStep(
        replaced,
        StepForChange(found, SCOPE),
        TEMPLATES,
    );
    const { catalog } = BuildFeatureCatalog({
        parent: PARENT,
        templates: TEMPLATES,
        methods: METHODS,
        features: [replaced],
    });
    assert.deepEqual(FeatureMigrationProblems(catalog.features[replaced.id], PARENT), []);
});

test('an added default is a copy, never the model object itself', () =>
{
    const saved = ownModelWard();
    const edited = structuredClone(saved);
    const listDefault = [];
    edited.model[NEW_NAME] = {
        ...STACKS_FIELD,
        type: OTHER_TYPE,
        default: listDefault,
        savedAt: NEW_SAVED_AT,
    };
    const [op] = change(saved, edited).ops;
    assert.deepEqual(op.default, listDefault);
    assert.notEqual(op.default, listDefault);
});

test('hand work stays in the Saves panel after Write step', () =>
{
    const restore = installDom();
    try
    {
        const { panels, entry } = wardPanels();
        entry.Read().model = {
            [STACKS_NAME]: {
                type: OTHER_TYPE,
            },
        };
        panels.Update();
        const handWorkText = FillTemplate(UI_CONFIG.mechanics.saves.handWork.valueMap, {
            field: STACKS_NAME,
        });
        assert.ok(textsOf(panels.host).includes(handWorkText));
        panels.saves.Write(entry);
        const texts = textsOf(panels.host);
        assert.ok(!texts.includes(SAVES_TEXT.needsStep));
        assert.ok(texts.includes(handWorkText));
    }
    finally
    {
        restore();
    }
});

const EXTRA_NAME = 'extra';
const SAVED_STACKS = 3;
const SAVED_EXTRA = 9;

// Ward owning stacks and a second field saved where the edit moves stacks to.
function crowdedWard()
{
    const saved = ownModelWard();
    saved.model[EXTRA_NAME] = {
        ...structuredClone(STACKS_FIELD),
        savedAt: NEW_SAVED_AT,
    };
    return saved;
}

function stepCatalog(edited)
{
    return BuildFeatureCatalog({
        parent: PARENT,
        templates: TEMPLATES,
        methods: METHODS,
        features: [edited],
    }).catalog;
}

test('a field removed from a path runs before the rename that moves into it', () =>
{
    const saved = crowdedWard();
    const edited = withStacksAt(saved, NEW_SAVED_AT);
    delete edited.model[EXTRA_NAME];
    const found = change(saved, edited);
    assert.deepEqual(found.ops.map((op) => op.op), [
        MODEL_OPS.remove,
        MODEL_OPS.rename,
    ]);
    writeFound(edited, found);
    const catalog = stepCatalog(edited);
    assert.deepEqual(FeatureMigrationProblems(catalog.features[edited.id], PARENT), []);
    const status = {
        [STACKS_NAME]: SAVED_STACKS,
        [NEW_NAME]: SAVED_EXTRA,
    };
    assert.deepEqual(loadedStatus(catalog, status), {
        [NEW_NAME]: SAVED_STACKS,
    });
});

test('two fields that swap saved places are hand work, not a rename ring', () =>
{
    const saved = crowdedWard();
    const edited = withStacksAt(saved, NEW_SAVED_AT);
    edited.model[EXTRA_NAME] = {
        ...saved.model[EXTRA_NAME],
        savedAt: STACKS_FIELD.savedAt,
    };
    const found = change(saved, edited);
    assert.deepEqual(found.ops, []);
    assert.deepEqual(found.handWork.map((item) => item.reason), [
        HAND_WORK.renameCycle,
        HAND_WORK.renameCycle,
    ]);
});

test('undoing the edit offers Remove step, which puts the saved file back', () =>
{
    const restore = installDom();
    try
    {
        const {
            panels,
            entry,
            store,
        } = wardPanels();
        moveStacks(entry.Read(), NEW_SAVED_AT);
        panels.saves.Write(entry);
        delete entry.Read().model;
        panels.Update();
        assert.equal(entry.Read().migrations.length, 1);
        const texts = textsOf(panels.host);
        assert.ok(texts.includes(SAVES_TEXT.stepUndone));
        assert.ok(texts.includes(SAVES_TEXT.removeStepButton));
        panels.saves.RemoveStep(entry);
        assert.deepEqual(entry.Read(), store.File(WARD_FILE).SavedValue());
        assert.ok(!textsOf(panels.host).includes(SAVES_TEXT.stepUndone));
    }
    finally
    {
        restore();
    }
});

const CHAIN_FIELDS = {
    alpha: [
        'a',
        'b',
    ],
    beta: [
        'b',
        'c',
    ],
};
const TOKEN_STATUS_PATH = 'statuses.{statusId}';

test('renames chain on filled paths, and a fighter holding both loads with both moved', () =>
{
    const saved = ownModelWard();
    saved.model = {};
    const edited = structuredClone(saved);
    const concreteStatusPath = FillTemplate(TOKEN_STATUS_PATH, WARD);
    const fighterStatus = {};
    for (const [fieldName, [from, to]] of Object.entries(CHAIN_FIELDS))
    {
        saved.model[fieldName] = {
            ...structuredClone(STACKS_FIELD),
            savedAt: `${TOKEN_STATUS_PATH}.${from}`,
        };
        edited.model[fieldName] = {
            ...structuredClone(STACKS_FIELD),
            savedAt: `${concreteStatusPath}.${to}`,
        };
        fighterStatus[from] = fieldName.length;
    }
    const found = change(saved, edited);
    assert.deepEqual(found.ops.map((op) => op.to), [
        `${concreteStatusPath}.c`,
        `${concreteStatusPath}.b`,
    ]);
    writeFound(edited, found);
    const catalog = stepCatalog(edited);
    assert.deepEqual(FeatureMigrationProblems(catalog.features[edited.id], PARENT), []);
    assert.deepEqual(loadedStatus(catalog, fighterStatus), {
        b: fighterStatus.a,
        c: fighterStatus.b,
    });
});

const HAND_MAP_VALUE = {
    op: 'mapValue',
    path: NEW_SAVED_AT,
    map: {
        [SAVED_STACKS]: SAVED_EXTRA,
    },
};

// Ward with a written step that the owner then gave a mapValue ahead of its rename.
function handEditedWard()
{
    const drawn = wardPanels();
    moveStacks(drawn.entry.Read(), NEW_SAVED_AT);
    drawn.panels.saves.Write(drawn.entry);
    drawn.entry.Read().migrations[0].ops.unshift(structuredClone(HAND_MAP_VALUE));
    drawn.panels.Update();
    return drawn;
}

test('a step edited by hand is left alone by an unrelated edit and says so', () =>
{
    const restore = installDom();
    try
    {
        const { panels, entry } = handEditedWard();
        entry.Read().model[STACKS_NAME].label = NEW_LABEL;
        panels.Update();
        assert.deepEqual(entry.Read().migrations[0].ops, [
            HAND_MAP_VALUE,
            RENAME_OP,
        ]);
        const texts = textsOf(panels.host);
        assert.ok(texts.includes(SAVES_TEXT.handEdited));
        assert.ok(!texts.includes(SAVES_TEXT.needsStep));
    }
    finally
    {
        restore();
    }
});

test('a hand-edited step offers no Rewrite or Remove, only the edited-by-hand line', () =>
{
    const restore = installDom();
    try
    {
        const { panels, entry } = handEditedWard();
        const otherSavedAt = NEW_SAVED_AT.replace(NEW_NAME, NEW_LABEL);
        moveStacks(entry.Read(), otherSavedAt);
        panels.Update();
        assert.deepEqual(entry.Read().migrations[0].ops, [
            HAND_MAP_VALUE,
            RENAME_OP,
        ]);
        let texts = textsOf(panels.host);
        assert.ok(texts.includes(SAVES_TEXT.handEdited));
        assert.ok(!texts.includes(SAVES_TEXT.rewriteButton));
        delete entry.Read().model;
        panels.Update();
        texts = textsOf(panels.host);
        assert.ok(texts.includes(SAVES_TEXT.handEdited));
        assert.ok(!texts.includes(SAVES_TEXT.removeStepButton));
        assert.equal(entry.Read().migrations.length, 1);
    }
    finally
    {
        restore();
    }
});

test('after Revert drops a written step, the same edit offers Write step again', () =>
{
    const restore = installDom();
    try
    {
        const {
            panels,
            entry,
            store,
        } = wardPanels();
        moveStacks(entry.Read(), NEW_SAVED_AT);
        panels.saves.Write(entry);
        store.File(WARD_FILE).SetValue(store.File(WARD_FILE).SavedValue());
        panels.Update();
        moveStacks(entry.Read(), NEW_SAVED_AT);
        panels.Update();
        const texts = textsOf(panels.host);
        assert.ok(texts.includes(SAVES_TEXT.needsStep));
        assert.ok(!texts.includes(SAVES_TEXT.handEdited));
    }
    finally
    {
        restore();
    }
});

// Ward with its JSON view open: each form draw copies the entry, as FormFields does.
// A JSON edit applies that copy through ContentSection.ApplyJson.
function wardJsonView()
{
    const drawn = wardPanels();
    const {
        panels,
        entry,
        store,
    } = drawn;
    const section = panels.section;
    entry.Write = (value) => store.SetRoot(WARD_FILE, value);
    entry.lockedKeys = [];
    section.showJson = true;
    section.RenderForm = () =>
    {
        drawn.shownJson = structuredClone(entry.Read());
        panels.Update();
    };
    section.RenderForm();
    drawn.EditJson = (edit) =>
    {
        const edited = structuredClone(drawn.shownJson);
        edit(edited);
        ContentSection.prototype.ApplyJson.call(section, edited);
    };
    return drawn;
}

test('with the JSON view open, a step Write step adds survives the next JSON edit', () =>
{
    const restore = installDom();
    try
    {
        const drawn = wardJsonView();
        drawn.EditJson((ward) => moveStacks(ward, NEW_SAVED_AT));
        drawn.panels.saves.Write(drawn.entry);
        drawn.EditJson((ward) =>
        {
            ward.name = NEW_LABEL;
        });
        const ward = drawn.entry.Read();
        assert.equal(ward.name, NEW_LABEL);
        assert.equal(ward.modelVersion, FIRST_VERSION + 1);
        assert.deepEqual(ward.migrations[0].ops, [RENAME_OP]);
        const otherSavedAt = NEW_SAVED_AT.replace(NEW_NAME, NEW_LABEL);
        drawn.EditJson((edited) => moveStacks(edited, otherSavedAt));
        assert.deepEqual(drawn.entry.Read().migrations[0].ops, [RENAME_OP]);
        drawn.panels.saves.Rewrite(drawn.entry);
        drawn.EditJson((edited) =>
        {
            edited.name = WARD.name;
        });
        assert.equal(drawn.entry.Read().migrations[0].ops[0].to, otherSavedAt);
    }
    finally
    {
        restore();
    }
});

const BAD_SAVED_ATS = [
    null,
    SAVED_EXTRA,
];
const BROKEN_WORDS = 'broken on purpose';

test('a savedAt that is not a path is hand work and never throws', () =>
{
    for (const savedAt of BAD_SAVED_ATS)
    {
        const edited = withStacksAt(WARD, savedAt);
        const found = change(WARD, edited);
        assert.deepEqual(
            found.ops,
            [],
            String(savedAt),
        );
        assert.deepEqual(found.handWork, [
            {
                field: STACKS_NAME,
                reason: HAND_WORK.badPath,
            },
        ]);
    }
});

test('the Saves panel shows one line on an error and the other panels still draw', () =>
{
    const restore = installDom();
    try
    {
        const { panels, entry } = wardPanels();
        moveStacks(entry.Read(), null);
        panels.Update();
        const badPath = FillTemplate(UI_CONFIG.mechanics.saves.handWork.badPath, {
            field: STACKS_NAME,
        });
        assert.ok(textsOf(panels.host).includes(badPath));
        panels.saves.Lines = () =>
        {
            throw new Error(BROKEN_WORDS);
        };
        panels.Update();
        const texts = textsOf(panels.host);
        assert.ok(texts.includes(FillTemplate(SAVES_TEXT.failed, { message: BROKEN_WORDS })));
        assert.ok(texts.includes(UI_CONFIG.mechanics.text.rulesTitle));
    }
    finally
    {
        restore();
    }
});

test('a JSON edit never redraws the form; only a button click does', () =>
{
    const restore = installDom();
    try
    {
        const drawn = wardJsonView();
        let redraws = 0;
        const renderForm = drawn.panels.section.RenderForm;
        drawn.panels.section.RenderForm = () =>
        {
            redraws += 1;
            renderForm();
        };
        drawn.EditJson((ward) => moveStacks(ward, NEW_SAVED_AT));
        assert.equal(redraws, 0);
        drawn.panels.saves.Write(drawn.entry);
        assert.equal(redraws, 1);
        drawn.EditJson((ward) => moveStacks(ward, NEW_SAVED_AT.replace(NEW_NAME, NEW_LABEL)));
        drawn.EditJson((ward) =>
        {
            delete ward.model;
        });
        assert.equal(redraws, 1);
    }
    finally
    {
        restore();
    }
});

const OTHER_SCOPE = PARENT.migrations.scopes.find((scope) => scope !== SCOPE);

test('a written step whose scope was changed by hand counts as edited by hand', () =>
{
    const restore = installDom();
    try
    {
        const { panels, entry } = wardPanels();
        moveStacks(entry.Read(), NEW_SAVED_AT);
        panels.saves.Write(entry);
        entry.Read().migrations[0].scope = OTHER_SCOPE;
        moveStacks(entry.Read(), NEW_SAVED_AT.replace(NEW_NAME, NEW_LABEL));
        panels.Update();
        const texts = textsOf(panels.host);
        assert.ok(texts.includes(SAVES_TEXT.handEdited));
        assert.ok(!texts.includes(SAVES_TEXT.rewriteButton));
        assert.equal(entry.Read().migrations[0].scope, OTHER_SCOPE);
    }
    finally
    {
        restore();
    }
});

// How many problems hold Save for Ward, as the section's field checks report them.
function heldProblems(panels, entry)
{
    const problems = new FieldProblems();
    RunFieldChecks({
        names: panels.config.fieldChecks.filter((name) => name === SAVE_STEP_CHECK),
        entryValue: entry.Read(),
        scope: problems.Scope(entry.key),
        context: {
            kit: UI_CONFIG.formKit,
            entryKey: entry.key,
            sectionId: panels.config.id,
        },
    });
    return problems.Count();
}

test('a step the edit moved past or undid holds Save until it is rewritten or removed', () =>
{
    const restore = installDom();
    try
    {
        const { panels, entry } = wardPanels();
        assert.ok(panels.config.fieldChecks.includes(SAVE_STEP_CHECK));
        moveStacks(entry.Read(), NEW_SAVED_AT);
        panels.saves.Write(entry);
        assert.equal(heldProblems(panels, entry), 0);
        moveStacks(entry.Read(), NEW_SAVED_AT.replace(NEW_NAME, NEW_LABEL));
        assert.equal(heldProblems(panels, entry), 1);
        panels.saves.Rewrite(entry);
        assert.equal(heldProblems(panels, entry), 0);
        delete entry.Read().model;
        assert.equal(heldProblems(panels, entry), 1);
        panels.saves.RemoveStep(entry);
        assert.equal(heldProblems(panels, entry), 0);
    }
    finally
    {
        restore();
    }
});

test('Write step never replaces a step already in the saved file', () =>
{
    const restore = installDom();
    try
    {
        const {
            panels,
            entry,
            store,
        } = wardPanels();
        const handStep = {
            from: FIRST_VERSION,
            to: FIRST_VERSION + 1,
            scope: SCOPE,
            ops: [structuredClone(HAND_MAP_VALUE)],
        };
        const saved = bareWard();
        saved.migrations = [handStep];
        store.File(WARD_FILE).Reset(JSON.stringify(saved));
        moveStacks(entry.Read(), NEW_SAVED_AT);
        panels.Update();
        const texts = textsOf(panels.host);
        assert.ok(texts.includes(SAVES_TEXT.handEdited));
        assert.ok(!texts.includes(SAVES_TEXT.writeButton));
        panels.saves.Write(entry);
        assert.deepEqual(entry.Read().migrations, [handStep]);
    }
    finally
    {
        restore();
    }
});

const BROKEN_STEPS = [
    null,
    'not a step',
];

test('a step list holding a non-object never throws from the panel or the Save check', () =>
{
    const restore = installDom();
    try
    {
        for (const brokenStep of BROKEN_STEPS)
        {
            const { panels, entry } = wardPanels();
            entry.Read().migrations = [brokenStep];
            moveStacks(entry.Read(), NEW_SAVED_AT);
            panels.Update();
            assert.equal(
                heldProblems(panels, entry),
                0,
                String(brokenStep),
            );
            panels.saves.Write(entry);
            assert.equal(entry.Read().migrations[0], brokenStep);
            assert.equal(
                heldProblems(panels, entry),
                0,
                String(brokenStep),
            );
        }
    }
    finally
    {
        restore();
    }
});

const CHANGE_EVENT = 'change';

// Every element in a drawn fake-DOM tree, depth first.
function elementsOf(element)
{
    return [
        element,
        ...element.children.flatMap(elementsOf),
    ];
}

test('a pair choice reruns the section checks with the panels, not the panels alone', () =>
{
    const restore = installDom();
    try
    {
        const {
            panels,
            entry,
            store,
        } = wardPanels();
        const saved = ownModelWard();
        store.File(WARD_FILE).Reset(JSON.stringify(saved));
        store.File(WARD_FILE).SetValue(renamed(saved));
        let afterChanges = 0;
        panels.section.AfterChange = () =>
        {
            afterChanges += 1;
            panels.Update();
        };
        panels.Update();
        const pairTitle = SAVES_TEXT.pairTitle;
        const select = elementsOf(panels.host)
            .find((element) => element.title === pairTitle);
        select.value = PAIR_CHOICES.replace;
        select.dispatchEvent({
            type: CHANGE_EVENT,
        });
        assert.equal(afterChanges, 1);
        const found = panels.saves.Change(entry, entry.Read());
        assert.deepEqual(found.pairs.map((pair) => pair.choice), [PAIR_CHOICES.replace]);
    }
    finally
    {
        restore();
    }
});
