// Score Studio's Mechanics sections: the feature field builders, the panels' pure helpers and the
// option source of a folder section. No browser; words and files come from the repo's JSON.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { ReadRepoText } from './helpers/keyed-repo.mjs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { GetFieldValue } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { CreateFieldRenderers } from '../tools/score-studio/contentEditor/fieldRenderers.js';
import { FeaturePanels } from '../tools/score-studio/contentEditor/mechanics/featurePanels.js';
import {
    FieldProblems,
    ProblemSlots,
} from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';
import {
    Choices,
    KeepsShape,
    ParamInputs,
    PartInputType,
    PartLines,
    StepFor,
    ValueLines,
} from '../tools/score-studio/contentEditor/mechanics/featureForm.js';
import {
    FeatureFieldProblems,
} from '../tools/score-studio/contentEditor/mechanics/featureCatalogCheck.js';
import {
    BuildSectionCatalog,
    CatalogFeatures,
    FamilyFolders,
    FeatureMistakes,
    FilledPartLines,
    NEW_ID_PROBLEMS,
    NeededBy,
    NewFeatureFile,
    NewIdProblem,
} from '../tools/score-studio/contentEditor/mechanics/featurePanelData.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';
import { installDom } from './helpers/dom.mjs';

const FOLDER = 'games/ashenspire/content/features/defense';
const FEATURES_FOLDER = 'games/ashenspire/content/features';
const VALUES_PATH = 'values';
const PARTS_PATH = 'parts';
const SPECS_PATH = 'fields';
// A rule step's amount: the bad-token test edits the first Ward step that has one.
const AMOUNT_KEY = 'amount';
const RULES_TYPE = 'featureRules';
const PARTS_TYPE = 'featureParts';
const LIST_PART_PATH = 'parts.combat.mitigationStances';
const ROWS_SELECTOR = `.${UI_CONFIG.classes.rows.split(' ')[0]}`;
const ROW_SELECTOR = `.${UI_CONFIG.classes.row.split(' ')[0]}`;

function readRepoJson(path)
{
    return JSON.parse(ReadRepoText(REPO_ROOT, path));
}

const WARD = readRepoJson(`${FOLDER}/ward.json`);
const PARENT = readRepoJson(`${FEATURES_FOLDER}/features.json`);
const METHODS = readRepoJson(`${FEATURES_FOLDER}/methods.json`);
const TEMPLATES = readRepoJson(`${FEATURES_FOLDER}/templates.json`);
const FEATURE_FILES = readdirSync(join(REPO_ROOT, FOLDER)).filter((name) => name.endsWith('.json'));
const POISE_ID = 'poise';
const STATUSES_FILE = 'games/ashenspire/content/statuses.json';
const CARD_TYPES_FILE = 'games/ashenspire/content/settings/advanced-ui.json#balanceUi';
const CARD_TYPES_PATH = 'cardTypes';
const NON_FEATURE_STATUSES = [
    'bleed',
    'starstoneCharge',
];
const NOTE_KEY = '$note';
const TOOLTIP_PATH = 'status.tooltip';
const COMBAT_HP_PATH = 'combat.hpPerStack';
const HP_TOKEN = '{values.hpPerStack}';
const MECHANICS_SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.featureFiles);
const RULES_FIELD = MECHANICS_SECTION.fields.find((field) => field.type === RULES_TYPE);
const FOLDER_SECTION = {
    id: 'mechanicsTest',
    folder: FOLDER,
};
const JSON_INDENT = 2;
const MECHANICS_TEMPLATE = 'mechanicsFolder';
const RULES_PATH = 'rules';
const DEFENSE_FAMILY = 'defense';
const MODIFIERS_FAMILY = 'modifiers';
const INPUT_EVENT = 'input';
const NUMBER_INPUT = UI_CONFIG.formKit.numberInput;
const COMMIT_EVENT = NUMBER_INPUT.events.blur;
const ARIA_ATTRIBUTE = 'aria-label';
const ARIA_SELECTOR = `[${ARIA_ATTRIBUTE}]`;

function storeWith(files)
{
    const store = new ContentStore(null, JSON_INDENT, () =>
    {});
    for (const [path, value] of Object.entries(files))
    {
        store.File(path).Reset(JSON.stringify(value));
    }
    return store;
}

test("value lines follow the entry's own keys and take words from its fields", () =>
{
    const lines = ValueLines(WARD, VALUES_PATH, SPECS_PATH);
    assert.deepEqual(lines.map((line) => line.relativePath), Object.keys(WARD.values));
    for (const line of lines)
    {
        const spec = WARD.fields[line.path];
        assert.equal(line.label, spec.label);
        assert.equal(line.hint, spec.hint);
        assert.equal(line.value, WARD.values[line.relativePath]);
    }
    assert.deepEqual(ValueLines({}, VALUES_PATH, SPECS_PATH), []);
});

test('part lines list the fields under parts, typed by options or the stored value', () =>
{
    const lines = PartLines(WARD, PARTS_PATH, SPECS_PATH);
    const expected = Object.keys(WARD.fields).filter((path) => path.startsWith(`${PARTS_PATH}.`));
    assert.deepEqual(lines.map((line) => line.path), expected);
    for (const line of lines)
    {
        const value = GetFieldValue(WARD, line.path);
        assert.equal(line.type, PartInputType(WARD.fields[line.path], value), line.path);
        assert.equal(line.value, value);
    }
    assert.equal(PartInputType({ options: [] }, 1), 'select');
    assert.equal(PartInputType({}, true), 'boolean');
    assert.equal(PartInputType({}, 2), 'number');
    assert.equal(PartInputType({}, 'x'), 'text');
});

test('event and method choices come from the feature JSON words', () =>
{
    const events = Choices(PARENT.events);
    assert.deepEqual(events.map((choice) => choice.value), Object.keys(PARENT.events));
    assert.deepEqual(events.map((choice) => choice.text), Object.values(PARENT.events));
    const methods = Choices(METHODS.methods, RULES_FIELD.methods.labelKey);
    for (const choice of methods)
    {
        assert.equal(choice.text, METHODS.methods[choice.value].label);
    }
});

test('each method setting gets the input its type names in config', () =>
{
    const { paramInputs, defaultParamInput } = RULES_FIELD;
    for (const method of Object.values(METHODS.methods))
    {
        const inputs = ParamInputs(method, paramInputs, defaultParamInput);
        assert.deepEqual(inputs.map((input) => input.name), Object.keys(method.params || {}));
        for (const input of inputs)
        {
            const expected = paramInputs[method.params[input.name]] || defaultParamInput;
            assert.equal(input.field.type, expected.type);
        }
    }
});

test('a new method keeps only the settings it still has', () =>
{
    const [withAmount] = Object.entries(METHODS.methods).filter(([, method]) =>
    {
        return Object.keys(method.params || {}).length > 0;
    });
    const [methodId, method] = withAmount;
    const [paramName] = Object.keys(method.params);
    const oldStep = {
        method: 'old',
        [paramName]: 3,
        stale: 1,
    };
    assert.deepEqual(StepFor(methodId, method, oldStep), {
        method: methodId,
        [paramName]: 3,
    });
});

function defenseFeatures(change = (feature) => feature)
{
    return FEATURE_FILES.map((name) => change(structuredClone(readRepoJson(`${FOLDER}/${name}`))));
}

function catalogInputs(features)
{
    return {
        parent: PARENT,
        templates: TEMPLATES,
        methods: METHODS,
        features,
        warningCodes: MECHANICS_SECTION.warningCodes,
    };
}

function withWard(change)
{
    return defenseFeatures((feature) =>
    {
        if (feature.id === WARD.id)
        {
            change(feature);
        }
        return feature;
    });
}

test('the shipped defense features build with no blocking mistakes', () =>
{
    const inputs = catalogInputs(defenseFeatures());
    for (const feature of inputs.features)
    {
        assert.deepEqual(FeatureFieldProblems(feature, inputs), [], feature.id);
    }
});

test('Try it shows a changed value filled into the engine parts', () =>
{
    const changedValue = WARD.values.hpPerStack + 1;
    const features = withWard((ward) =>
    {
        ward.values.hpPerStack = changedValue;
    });
    const built = BuildSectionCatalog(catalogInputs(features));
    const lines = FilledPartLines(built.catalog.features[WARD.id].parts);
    const tooltip = lines.find((line) => line.path === TOOLTIP_PATH);
    const compiled = built.catalog.features[WARD.id];
    const scope = {
        values: compiled.values,
        derived: compiled.derived,
    };
    assert.equal(compiled.values.hpPerStack, changedValue);
    assert.equal(tooltip.value, FillTemplate(GetFieldValue(WARD.parts, TOOLTIP_PATH), scope));
    assert.ok(GetFieldValue(WARD.parts, TOOLTIP_PATH).includes(HP_TOKEN));
    const combat = lines.find((line) => line.path === COMBAT_HP_PATH);
    assert.equal(combat.value, changedValue);
});

test('a bad token is a blocking mistake on the rules; a switched-off need only warns', () =>
{
    const badToken = '{values.noSuchValue}';
    const features = withWard((ward) =>
    {
        const steps = ward.rules.flatMap((rule) => rule.do ?? []);
        const withAmount = steps.find((step) => AMOUNT_KEY in step);
        withAmount[AMOUNT_KEY] = badToken;
    });
    const inputs = catalogInputs(features);
    const ward = features.find((feature) => feature.id === WARD.id);
    const problems = FeatureFieldProblems(ward, inputs);
    assert.equal(problems.length, 1);
    assert.ok(problems[0].message.includes(badToken.slice(1, -1)), problems[0].message);
    const offPoise = defenseFeatures((feature) =>
    {
        feature.enabled = feature.id !== POISE_ID;
        return feature;
    });
    const offInputs = catalogInputs(offPoise);
    const needsPoise = offPoise.filter((feature) => (feature.requires || []).includes(POISE_ID));
    assert.ok(needsPoise.length > 0);
    for (const feature of needsPoise)
    {
        assert.deepEqual(FeatureFieldProblems(feature, offInputs), [], feature.id);
        const built = BuildSectionCatalog(offInputs);
        const mistakes = FeatureMistakes(built, feature, offInputs.warningCodes);
        assert.ok(mistakes.length > 0 && mistakes.every((mistake) => mistake.warning));
    }
});

test('a missing template blocks Save on the feature that extends it', () =>
{
    const missing = 'noSuchTemplate';
    const features = withWard((ward) =>
    {
        ward.extends = missing;
    });
    const inputs = catalogInputs(features);
    const ward = features.find((feature) => feature.id === WARD.id);
    const problems = FeatureFieldProblems(ward, inputs);
    assert.ok(problems.some((found) => found.path === 'extends'), JSON.stringify(problems));
    const others = features.filter((feature) => feature.id !== WARD.id);
    for (const feature of others)
    {
        assert.deepEqual(FeatureFieldProblems(feature, inputs), [], feature.id);
    }
});

test('a build that throws blocks Save on every feature', () =>
{
    const inputs = {
        ...catalogInputs(defenseFeatures()),
        templates: null,
    };
    const built = BuildSectionCatalog(inputs);
    assert.equal(built.catalog, null);
    for (const feature of inputs.features)
    {
        const problems = FeatureFieldProblems(feature, inputs);
        assert.equal(problems.length, 1, feature.id);
        assert.equal(problems[0].message, built.error);
    }
});

test('New refuses a bad or taken id and makes a file from a template', () =>
{
    const pattern = MECHANICS_SECTION.newIdPattern;
    const existing = defenseFeatures().map((feature) => feature.id);
    assert.equal(NewIdProblem('Bad id', pattern, existing), NEW_ID_PROBLEMS.badId);
    assert.equal(NewIdProblem(WARD.id, pattern, existing), NEW_ID_PROBLEMS.exists);
    assert.equal(NewIdProblem('shield', pattern, existing), null);
    const [templateName] = Object.keys(TEMPLATES).filter((key) => key !== NOTE_KEY);
    const made = NewFeatureFile({
        folder: MECHANICS_SECTION.folder,
        extension: MECHANICS_SECTION.fileExtension,
        featureId: 'shield',
        templateName,
    });
    assert.equal(made.file, `${MECHANICS_SECTION.folder}/shield${MECHANICS_SECTION.fileExtension}`);
    assert.deepEqual(made.value, {
        id: 'shield',
        name: 'shield',
        extends: templateName,
    });
    for (const code of Object.values(NEW_ID_PROBLEMS))
    {
        assert.ok(UI_CONFIG.mechanics.text[code], code);
    }
    const status = NewFeatureFile({
        folder: MECHANICS_SECTION.folder,
        extension: MECHANICS_SECTION.fileExtension,
        featureId: 'shield',
        templateName: 'statusBase',
        templates: TEMPLATES,
    });
    assert.equal(status.value.statusId, 'shield', 'a status made by New names its status');
});

test('Remove names the features that need this one', () =>
{
    const needed = NeededBy(defenseFeatures(), POISE_ID);
    const expected = defenseFeatures()
        .filter((feature) => (feature.requires || []).includes(POISE_ID))
        .map((feature) => feature.name);
    assert.deepEqual(needed, expected);
    assert.deepEqual(NeededBy(defenseFeatures(), WARD.id), []);
});

// A render context like ContentSection.FieldContext builds, recording every onChange value.
function renderContext(entryValue, path)
{
    const changes = [];
    const context = {
        path,
        onChange: (value) => changes.push(value),
        refresh: () =>
        {},
        listId: () => '',
        options: () => [],
        entryValue: () => entryValue,
        root: (file) => readRepoJson(file),
        kit: UI_CONFIG.formKit,
        problems: new FieldProblems().Scope(path),
        slots: new ProblemSlots(UI_CONFIG.formKit),
    };
    return {
        changes,
        context,
    };
}

function withRenderers(run)
{
    const restore = installDom();
    try
    {
        run(CreateFieldRenderers(UI_CONFIG));
    }
    finally
    {
        restore();
    }
}

test('a list part draws one row per item and is never overwritten by a non-list', () =>
{
    const poise = readRepoJson(`${FOLDER}/${POISE_ID}.json`);
    const stored = GetFieldValue(poise, LIST_PART_PATH);
    assert.ok(Array.isArray(stored));
    const lines = PartLines(poise, PARTS_PATH, SPECS_PATH);
    const line = lines.find((part) => part.path === LIST_PART_PATH);
    assert.equal(line.type, 'list');
    assert.equal(line.itemType, 'text');
    assert.equal(KeepsShape(stored, 'counter'), false);
    assert.equal(KeepsShape(stored, ['counter']), true);
    assert.equal(KeepsShape(1, 2), true);
    const partsField = MECHANICS_SECTION.fields.find((field) => field.type === PARTS_TYPE);
    withRenderers((renderers) =>
    {
        const { changes, context } = renderContext(poise, PARTS_PATH);
        const control = renderers[PARTS_TYPE].Control(partsField, poise.parts, context);
        const rows = control.querySelector(ROWS_SELECTOR).querySelectorAll(ROW_SELECTOR);
        assert.equal(rows.length, stored.length);
        assert.deepEqual(changes, []);
    });
});

test('drawing a rule with no steps leaves the rule unchanged', () =>
{
    const rule = {
        on: Object.keys(PARENT.events)[0],
    };
    const before = structuredClone(rule);
    withRenderers((renderers) =>
    {
        const { changes, context } = renderContext(WARD, 'rules');
        renderers[RULES_TYPE].Control(RULES_FIELD, [rule], context);
        assert.deepEqual(rule, before);
        assert.deepEqual(changes, []);
    });
});

test('a folder section source lists the ids of its open files in path order', () =>
{
    const store = storeWith({
        [`${FOLDER}/ward.json`]: { id: 'ward' },
        [`${FOLDER}/block.json`]: { id: 'block' },
        'games/ashenspire/content/other/poise.json': { id: 'poise' },
    });
    const options = SourceOptions(
        { section: FOLDER_SECTION.id },
        {
            store,
            sections: [FOLDER_SECTION],
            entryValue: {},
        },
    );
    assert.deepEqual(options, [
        'block',
        'ward',
    ]);
});

function familyFiles(folder)
{
    const names = readdirSync(join(REPO_ROOT, folder)).filter((name) => name.endsWith('.json'));
    return names.map((name) => `${folder}/${name}`);
}

test('the feature-id source lists every status, then the features of every family folder', () =>
{
    const families = FamilyFolders(PARENT, MECHANICS_SECTION.featuresFolder);
    const expectedFolders = Object.keys(PARENT.families).map((id) => `${FEATURES_FOLDER}/${id}`);
    assert.deepEqual(families, expectedFolders);
    const sharedFiles = Object.values(MECHANICS_SECTION.featureFiles);
    const featureFiles = families.flatMap(familyFiles);
    const loadedFiles = [
        ...sharedFiles,
        ...featureFiles,
        STATUSES_FILE,
    ];
    const store = storeWith(Object.fromEntries(loadedFiles.map((file) =>
    {
        return [file, readRepoJson(file)];
    })));
    const source = RULES_FIELD.paramInputs.featureId.from;
    const options = SourceOptions(source, {
        store,
        sections: [],
        entryValue: {},
    });
    const statusIds = readRepoJson(STATUSES_FILE).map((status) => status.id);
    const featureIds = [...featureFiles].sort().map((file) => readRepoJson(file).id);
    const expected = [...new Set([
        ...statusIds,
        ...featureIds,
    ])];
    assert.deepEqual(options, expected);
    for (const statusId of NON_FEATURE_STATUSES)
    {
        assert.ok(options.includes(statusId), statusId);
    }
    for (const folder of families)
    {
        assert.ok(options.includes(readRepoJson(familyFiles(folder)[0]).id), folder);
    }
});

test('the card-type source lists the card types the game defines', () =>
{
    const store = storeWith({
        [CARD_TYPES_FILE]: readRepoJson(CARD_TYPES_FILE),
    });
    const options = SourceOptions(RULES_FIELD.paramInputs.cardType.from, {
        store,
        sections: [],
        entryValue: {},
    });
    const cardTypes = GetFieldValue(readRepoJson(CARD_TYPES_FILE), CARD_TYPES_PATH);
    assert.deepEqual(options, Object.keys(cardTypes));
});

function familyStore()
{
    const files = FamilyFolders(PARENT, FEATURES_FOLDER).flatMap(familyFiles);
    return storeWith(Object.fromEntries(files.map((file) => [file, readRepoJson(file)])));
}

test('a feature may need one from another family; its own unsaved edit counts once', () =>
{
    const store = familyStore();
    const ownFolder = `${FEATURES_FOLDER}/${MODIFIERS_FAMILY}`;
    const ownFeatures = store.FolderValues(ownFolder).map((feature) => structuredClone(feature));
    const [edited] = ownFeatures;
    edited.requires = [WARD.id];
    const features = CatalogFeatures({
        ownFeatures,
        ownFolder,
        familyFolders: FamilyFolders(PARENT, FEATURES_FOLDER),
        store,
    });
    const ids = features.map((feature) => feature.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(features.includes(edited));
    const inputs = catalogInputs(features);
    for (const feature of features)
    {
        assert.deepEqual(
            FeatureFieldProblems(feature, inputs),
            [],
            feature.id,
        );
    }
    const alone = catalogInputs(ownFeatures);
    assert.notDeepEqual(FeatureFieldProblems(edited, alone), []);
});

test('a quantity setting picks from the methods.json quantities, never its note', () =>
{
    const source = RULES_FIELD.paramInputs.quantity.from;
    const store = storeWith({ [source.file]: METHODS });
    const options = SourceOptions(source, {
        store,
        sections: [],
        entryValue: {},
    });
    const quantityIds = Object.keys(METHODS.quantities).filter((key) => key !== NOTE_KEY);
    assert.deepEqual(options, quantityIds);
    assert.ok(options.every((option) => METHODS.quantities[option]));
});

test('every Mechanics family section is the template plus its own id, label and folder', () =>
{
    const template = EDITOR_CONFIG.sectionTemplates[MECHANICS_TEMPLATE];
    const ownKeys = [
        'id',
        'label',
        'folder',
    ];
    const sections = ResolveSections(EDITOR_CONFIG).filter((section) => section.featureFiles);
    const folders = sections.map((section) => section.folder);
    assert.deepEqual(folders, FamilyFolders(PARENT, FEATURES_FOLDER));
    for (const section of sections)
    {
        assert.deepEqual(
            section.fields,
            template.fields,
            section.id,
        );
        const extraKeys = Object.keys(section).filter((key) => !(key in template));
        assert.deepEqual(
            extraKeys.sort(),
            [...ownKeys].sort(),
            section.id,
        );
    }
});

test('a rule number takes a {derived.x} token of the entry as well as {values.x}', () =>
{
    const modifiersFolder = `${FEATURES_FOLDER}/${MODIFIERS_FAMILY}`;
    const fireVulnerable = readRepoJson(`${modifiersFolder}/fireVulnerable.json`);
    const numberField = RULES_FIELD.paramInputs.number;
    const [derivedKey] = Object.keys(fireVulnerable.derived);
    const [valueKey] = Object.keys(fireVulnerable.values);
    const derivedToken = `{derived.${derivedKey}}`;
    const valueToken = `{values.${valueKey}}`;
    const unknownToken = `{derived.${derivedKey}${derivedKey}}`;
    withRenderers((renderers) =>
    {
        const { changes, context } = renderContext(fireVulnerable, RULES_PATH);
        context.options = (source) => SourceOptions(source, {
            store: null,
            sections: [],
            entryValue: fireVulnerable,
        });
        const input = renderers[numberField.type].Control(
            numberField,
            derivedToken,
            context,
        );
        assert.deepEqual(context.problems.At(RULES_PATH), []);
        input.value = valueToken;
        input.dispatchEvent(new Event(INPUT_EVENT));
        input.value = derivedToken;
        input.dispatchEvent(new Event(INPUT_EVENT));
        input.value = unknownToken;
        input.dispatchEvent(new Event(INPUT_EVENT));
        assert.deepEqual(changes, [
            valueToken,
            derivedToken,
        ]);
        assert.equal(context.problems.At(RULES_PATH).length, 1);
    });
});

// FeaturePanels over one family section, with every family's files open and no file saves.
function familyPanels(familyId)
{
    const ownFolder = `${FEATURES_FOLDER}/${familyId}`;
    const config = ResolveSections(EDITOR_CONFIG).find((section) => section.folder === ownFolder);
    const store = familyStore();
    for (const file of Object.values(config.featureFiles))
    {
        store.File(file).Reset(JSON.stringify(readRepoJson(file)));
    }
    store.api = {
        SaveFile: () => Promise.reject(new Error(config.id)),
        WhereUsed: () => Promise.resolve([]),
    };
    const entries = store.FolderValues(ownFolder).map((value) =>
    {
        return { Read: () => value };
    });
    const section = {
        config,
        store,
        ui: UI_CONFIG,
        entries,
    };
    return new FeaturePanels(section);
}

test('New refuses an id that another family already uses', async () =>
{
    const panels = familyPanels(MODIFIERS_FAMILY);
    const [templateName] = Object.keys(TEMPLATES).filter((key) => key !== NOTE_KEY);
    await panels.New(WARD.id, templateName);
    const expected = FillTemplate(UI_CONFIG.mechanics.text.newExists, { id: WARD.id });
    assert.equal(panels.message, expected);
});

test('Remove refuses a feature that another family needs', async () =>
{
    const panels = familyPanels(DEFENSE_FAMILY);
    const [needer] = panels.store.FolderValues(`${FEATURES_FOLDER}/${MODIFIERS_FAMILY}`);
    needer.requires = [WARD.id];
    const ward = panels.Features().find((feature) => feature.id === WARD.id);
    await panels.Remove({ file: `${FOLDER}/ward.json` }, ward);
    const words = { names: needer.name ?? needer.id };
    const expected = FillTemplate(UI_CONFIG.mechanics.text.removeNeededBy, words);
    assert.equal(panels.message, expected);
});

test('a part field that names its type saves a number, and its blankIs when emptied', () =>
{
    const burn = readRepoJson(`${FEATURES_FOLDER}/damageOverTime/burn.json`);
    const capPath = 'parts.coreElement.cap';
    const capSpec = burn.fields[capPath];
    const partsField = MECHANICS_SECTION.fields.find((field) => field.type === PARTS_TYPE);
    withRenderers((renderers) =>
    {
        const { changes, context } = renderContext(burn, PARTS_PATH);
        const control = renderers[PARTS_TYPE].Control(partsField, burn.parts, context);
        const input = [...control.querySelectorAll(ARIA_SELECTOR)]
            .find((node) => node.getAttribute(ARIA_ATTRIBUTE) === capSpec.label);
        assert.equal(input.getAttribute(NUMBER_INPUT.inputModeAttribute), NUMBER_INPUT.inputMode);
        input.value = '3';
        input.dispatchEvent(new Event(COMMIT_EVENT));
        assert.equal(changes.at(-1).coreElement.cap, 3);
        input.value = '';
        input.dispatchEvent(new Event(COMMIT_EVENT));
        assert.equal(changes.at(-1).coreElement.cap, capSpec.blankIs);
    });
});
