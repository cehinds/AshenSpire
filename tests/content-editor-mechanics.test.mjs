// Score Studio's Mechanics sections: the feature field builders, the panels' pure helpers and the
// option source of a folder section. No browser; words and files come from the repo's JSON.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { GetFieldValue } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import {
    Choices,
    ParamInputs,
    PartInputType,
    PartLines,
    StepFor,
    ValueLines,
} from '../tools/score-studio/contentEditor/mechanics/featureForm.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';

const FOLDER = 'content/source/features/defense';
const FEATURES_FOLDER = 'content/source/features';
const VALUES_PATH = 'values';
const PARTS_PATH = 'parts';
const SPECS_PATH = 'fields';
const RULES_TYPE = 'featureRules';

function readRepoJson(path)
{
    return JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8'));
}

const WARD = readRepoJson(`${FOLDER}/ward.json`);
const PARENT = readRepoJson(`${FEATURES_FOLDER}/features.json`);
const METHODS = readRepoJson(`${FEATURES_FOLDER}/methods.json`);
const MECHANICS_SECTION = ResolveSections(EDITOR_CONFIG).find((section) => section.featureFiles);
const RULES_FIELD = MECHANICS_SECTION.fields.find((field) => field.type === RULES_TYPE);
const FOLDER_SECTION = {
    id: 'mechanicsTest',
    folder: FOLDER,
};
const JSON_INDENT = 2;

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

test('value lines follow the entry\'s own keys and take words from its fields', () =>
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

test('a folder section source lists the ids of its open files in path order', () =>
{
    const store = storeWith({
        [`${FOLDER}/ward.json`]: { id: 'ward' },
        [`${FOLDER}/block.json`]: { id: 'block' },
        'content/source/other/poise.json': { id: 'poise' },
    });
    const options = SourceOptions({ section: FOLDER_SECTION.id }, {
        store,
        sections: [FOLDER_SECTION],
        entryValue: {},
    });
    assert.deepEqual(options, [
        'block',
        'ward',
    ]);
});
