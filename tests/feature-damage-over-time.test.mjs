// Damage-over-time statuses live in games/ashenspire/content/features/damageOverTime/.
// Their old homes hold placeholders that the content build fills from the feature files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    LoadFeatureCatalog,
    ReadComposedSource,
} from '../tools/lib/featureSources.mjs';
import {
    BuildFeatureCatalog,
    ProjectFeatureParts,
} from '../src/model/features/featureCatalog.js';
import { RuleSentences } from '../src/model/features/ruleText.js';
import { RunnerPart } from '../src/model/features/featureRunner.js';
import { TurnStartStackLosses } from '../src/model/features/featureValues.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';

const SOURCE_DIR = fileURLToPath(new URL('../games/ashenspire/content/', import.meta.url));
const FAMILY = 'damageOverTime';
const FAMILY_FOLDER = `games/ashenspire/content/features/${FAMILY}`;
const STATUSES_FILE = 'statuses.json';
const CORE_FILE = 'fixCoreMechanics.json';
const STATUS_PART = 'status';
const PLACEHOLDER_KEY = '$feature';
const UNFILLED_TOKEN = /\{(?:values|derived)\./;
const ANY_TOKEN = /\{[\w.]+\}/;
const MEMBER_IDS = Object.freeze([
    'burn',
    'venom',
    'crimsonBlight',
    'necroticBlight',
    'regen',
]);
const FADING_IDS = Object.freeze([
    'burn',
    'venom',
]);
const FADE_METHOD = 'fadeByDecay';
const BURN_TURN_WORDS = /lose Burn by the shared decay amount, then .*lose HP equal to its Burn/;
const CAP_PATH = 'parts.coreElement.cap';
const FEATURES_DIR = 'features';
const BAD_FIELD_VALUE = 'badFieldValue';
const loaded = LoadFeatureCatalog(SOURCE_DIR);
const catalog = loaded.catalog;

function readSource(name)
{
    return JSON.parse(readFileSync(join(SOURCE_DIR, name), 'utf8'));
}

function familyFeatures()
{
    return Object.values(catalog.features).filter(feature => feature.family === FAMILY);
}

function composedRow(statusId)
{
    return ReadComposedSource(SOURCE_DIR, STATUSES_FILE).find(row => row.id === statusId);
}

// Every placeholder object inside `value` that names a feature of this family.
function familyPlaceholders(value, found = [])
{
    if (Array.isArray(value))
    {
        value.forEach(item => familyPlaceholders(item, found));
        return found;
    }
    if (value === null || typeof value !== 'object')
    {
        return found;
    }
    if (MEMBER_IDS.includes(value[PLACEHOLDER_KEY]))
    {
        found.push(value);
        return found;
    }
    Object.values(value).forEach(item => familyPlaceholders(item, found));
    return found;
}

test('the family holds exactly the damage-over-time members', () =>
{
    const ids = familyFeatures().map(feature => feature.id).sort();
    assert.deepEqual(ids, [...MEMBER_IDS].sort());
});

test('every member fills its status row with no token left', () =>
{
    for (const feature of familyFeatures())
    {
        const row = composedRow(feature.statusId);
        assert.ok(row, feature.id);
        assert.doesNotMatch(JSON.stringify(row), UNFILLED_TOKEN, feature.id);
        const part = RunnerPart(
            feature,
            STATUS_PART,
            feature.parts[STATUS_PART],
            catalog,
        );
        assert.deepEqual(row, {
            id: feature.statusId,
            ...part,
        });
    }
});

test('each placeholder in the old homes resolves to a filled part', () =>
{
    const homes = [
        STATUSES_FILE,
        CORE_FILE,
    ];
    const placeholders = homes.flatMap(name => familyPlaceholders(readSource(name)));
    assert.equal(placeholders.length, MEMBER_IDS.length + 1);
    for (const placeholder of placeholders)
    {
        const projected = ProjectFeatureParts(placeholder, catalog);
        assert.equal(familyPlaceholders(projected).length, 0, placeholder[PLACEHOLDER_KEY]);
        assert.doesNotMatch(JSON.stringify(projected), UNFILLED_TOKEN);
    }
});

test('Core Burn element numbers come from the Burn feature values', () =>
{
    const burn = catalog.features.burn;
    const coreBurn = ReadComposedSource(SOURCE_DIR, CORE_FILE).elements.burn;
    assert.equal(coreBurn.damageTakenPerStack, burn.values.damageTakenPerStack);
    assert.equal(coreBurn.explodeChancePerStack, burn.values.explodeChancePerStack);
    assert.equal(composedRow('burn').fluxPerTurn, burn.values.wardDamagePerTurn);
    const blight = catalog.features.crimsonBlight;
    assert.equal(composedRow('crimsonBlight').decay.duration, blight.values.turns);
});

test('member rules read as plain sentences with no token or problem left', () =>
{
    for (const feature of familyFeatures())
    {
        const sentences = RuleSentences(catalog, feature);
        assert.ok(sentences.length > 0, feature.id);
        for (const sentence of sentences)
        {
            assert.doesNotMatch(sentence, ANY_TOKEN, feature.id);
        }
    }
    const [burnTurn] = RuleSentences(catalog, catalog.features.burn);
    assert.match(burnTurn, BURN_TURN_WORDS);
    const [regenTurn] = RuleSentences(catalog, catalog.features.regen);
    assert.match(regenTurn, /heal HP equal to its Regen stacks/);
    const problems = loaded.problems.filter(entry => MEMBER_IDS.includes(entry.feature));
    assert.deepEqual(problems, []);
});

// A run's custom Core decay amount must still reach Burn and Venom, so no member pins its own loss.
test('members fade by the shared decay amount, not a pinned loss', () =>
{
    const losses = TurnStartStackLosses(catalog);
    for (const id of MEMBER_IDS)
    {
        assert.ok(!losses.has(id), id);
    }
    for (const id of FADING_IDS)
    {
        const steps = catalog.features[id].rules.flatMap(rule => rule.do);
        const methods = steps.map(step => step.method);
        assert.ok(methods.includes(FADE_METHOD), id);
    }
});

test('Score Studio has a Mechanics section for the family folder', () =>
{
    const sections = ResolveSections(EDITOR_CONFIG).filter(section => section.featureFiles);
    const section = sections.find(entry => entry.folder === FAMILY_FOLDER);
    assert.ok(section);
});

// Burn's cap field is a number that may be left blank (null, no limit); a typed string is refused.
test('a number field holding text is a mistake, and its blankIs value is not', () =>
{
    const burn = readSource(join(FEATURES_DIR, FAMILY, 'burn.json'));
    const inputs = {
        parent: readSource(join(FEATURES_DIR, 'features.json')),
        templates: readSource(join(FEATURES_DIR, 'templates.json')),
        methods: readSource(join(FEATURES_DIR, 'methods.json')),
    };
    const codesFor = cap =>
    {
        const edited = structuredClone(burn);
        edited.parts.coreElement.cap = cap;
        const { problems } = BuildFeatureCatalog({
            ...inputs,
            features: [edited],
        });
        return problems.filter(entry => entry.path === CAP_PATH).map(entry => entry.code);
    };
    assert.deepEqual(codesFor(null), []);
    assert.deepEqual(codesFor(3), []);
    assert.deepEqual(codesFor('3'), [BAD_FIELD_VALUE]);
    assert.ok(inputs.parent.problems[BAD_FIELD_VALUE]);
});
