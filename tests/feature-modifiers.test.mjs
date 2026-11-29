// The modifier statuses live in content/source/features/modifiers/; their old homes hold
// placeholders that the content build fills from the feature files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    LoadFeatureCatalog,
    ReadComposedSource,
} from '../tools/lib/featureSources.mjs';
import { ProjectFeatureParts } from '../src/model/features/featureCatalog.js';
import { RuleSentences } from '../src/model/features/ruleText.js';
import { fixCoreStatusDefinition } from '../src/model/fixCoreMechanics.js';
import { fixCoreMechanics } from '../src/content/generated/fixCoreMechanics.js';
import {
    FeatureCoreStatusParts,
    TurnStartStackLosses,
} from '../src/model/features/featureValues.js';

const SOURCE_DIR = fileURLToPath(new URL('../content/source/', import.meta.url));
const MECHANICS_DIR = fileURLToPath(new URL('../engine/mechanics/', import.meta.url));
const MODIFIER_FAMILY = 'modifiers';
const PORTABLE = 'portable';
const CORE_EXPANSION_VERSION = 2;
const loaded = LoadFeatureCatalog(SOURCE_DIR);
const catalog = loaded.catalog;

function readJson(path)
{
    return JSON.parse(readFileSync(path, 'utf8'));
}

function modifierFeatures()
{
    return Object.values(catalog.features).filter(feature => feature.family === MODIFIER_FAMILY);
}

function projectedStatusRow(statusId)
{
    const rows = ReadComposedSource(SOURCE_DIR, 'statuses.json');
    return rows.find(row => row.id === statusId);
}

function projectedCoreStatuses()
{
    return ReadComposedSource(SOURCE_DIR, 'fixCoreMechanics.json').statuses;
}

test('every modifier feature fills its status row with no token left', () =>
{
    for (const feature of modifierFeatures())
    {
        const row = projectedStatusRow(feature.statusId);
        assert.ok(row, feature.id);
        assert.doesNotMatch(JSON.stringify(row), /\{(?:values|derived)\./, feature.id);
    }
});

test('Vulnerable feeds its row, its Core override and the Core multiplier from one value', () =>
{
    const value = catalog.features.vulnerable.values.damageTakenMult;
    const core = projectedCoreStatuses();
    assert.equal(projectedStatusRow('vulnerable').modifiers.damageTakenMult, value);
    assert.equal(core.overrides.vulnerable.modifiers.damageTakenMult, value);
    assert.equal(core.vulnerabilityMultiplier, value);
});

test('Weak feeds the Core attack rating multiplier', () =>
{
    const core = projectedCoreStatuses();
    assert.equal(core.weakARMultiplier, catalog.features.weak.values.attackRatingMult);
    assert.deepEqual(core.overrides.weak, catalog.features.weak.parts.coreOverride);
});

test('a value placeholder keeps the keys around it in order', () =>
{
    const projected = ProjectFeatureParts({
        before: 1,
        picked: {
            $feature: 'strength',
            value: 'values.damagePerStack',
        },
        after: 2,
    }, catalog);
    assert.deepEqual(Object.keys(projected), [
        'before',
        'picked',
        'after',
    ]);
    assert.equal(projected.picked, catalog.features.strength.values.damagePerStack);
});

test('a value placeholder naming a missing value is refused', () =>
{
    const placeholder = {
        $feature: 'strength',
        value: 'values.noSuchValue',
    };
    assert.throws(() => ProjectFeatureParts(placeholder, catalog), /unknownValue/);
});

test('a portable feature keeps its JSON runtime rules', () =>
{
    const portable = modifierFeatures().filter(feature => feature.runtime === PORTABLE);
    assert.ok(portable.length > 0);
    for (const feature of portable)
    {
        const folder = join(MECHANICS_DIR, `status.${feature.statusId}`);
        assert.equal(readJson(join(folder, 'mechanic.json')).portability, PORTABLE, feature.id);
        assert.ok(readJson(join(folder, 'service.json')).handlers.length > 0, feature.id);
    }
});

test('modifier rules read as plain sentences with quantity words', () =>
{
    const [sentence] = RuleSentences(catalog, catalog.features.strength);
    assert.match(sentence, /attack damage dealt \+1 for each stack/);
    const modifierIds = modifierFeatures().map(feature => feature.id);
    const problems = loaded.problems.filter(entry => modifierIds.includes(entry.feature));
    assert.deepEqual(problems, []);
});

test('Core wording comes from a coreStatus part, and only a feature with one is reworded', () =>
{
    const parts = FeatureCoreStatusParts(catalog);
    const weak = catalog.features.weak;
    assert.match(parts.get('weak').tooltip, new RegExp(`×${weak.values.attackRatingMult} `));
    assert.ok(!parts.has('strength'));
});

test('a turn-start loss in the wording is the loss the rule takes', () =>
{
    for (const id of [
        'weak',
        'vulnerable',
    ])
    {
        const feature = catalog.features[id];
        const loss = TurnStartStackLosses(catalog).get(id);
        assert.equal(loss, feature.values.turnStartLoss);
        assert.match(feature.parts.coreStatus.tooltip, new RegExp(`Lose ${loss} stack`));
    }
});

// A Core fight's status wording: only a feature with a coreStatus part is reworded.
test('Core wording in a fight follows the coreStatus parts', () =>
{
    const rows = ReadComposedSource(SOURCE_DIR, 'statuses.json');
    const ctx = {
        combatExpansionVersion: CORE_EXPANSION_VERSION,
        fixCoreRules: fixCoreMechanics,
    };
    const rowOf = id => rows.find(row => row.id === id);
    const weak = fixCoreStatusDefinition(ctx, 'weak', rowOf('weak'));
    const strength = fixCoreStatusDefinition(ctx, 'strength', rowOf('strength'));
    assert.equal(weak.tooltip, catalog.features.weak.parts.coreStatus.tooltip);
    assert.equal(weak.description, weak.tooltip);
    assert.equal(strength.tooltip, rowOf('strength').tooltip);
    assert.equal(strength.description, undefined);
});
