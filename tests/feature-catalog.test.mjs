// The feature catalog (games/ashenspire/content/features/) builds clean, fills its tokens, works out
// switches from `requires`, and every feature's own `cases` hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';
import {
    BuildFeatureCatalog,
    FeatureProblemCodes,
    ProjectFeatureParts,
} from '../src/model/features/featureCatalog.js';
import { featureCatalog } from '../src/content/generated/featureCatalog.js';
import { LookUpPath } from '../src/model/valuePath.js';

const SOURCE_DIR = fileURLToPath(new URL('../games/ashenspire/content/', import.meta.url));
const PROTECTION_FILE = join(SOURCE_DIR, 'mechanics', 'protection.json');
const NOTE_KEY = '$note';
const loaded = LoadFeatureCatalog(SOURCE_DIR);

function readSourceJson(relativePath)
{
    return JSON.parse(readFileSync(join(SOURCE_DIR, relativePath), 'utf8'));
}

function withoutNotes(value)
{
    return JSON.parse(JSON.stringify(value, (key, item) =>
    {
        return key === NOTE_KEY
            ? undefined
            : item;
    }));
}

function catalogInput(changeFeature = feature => feature)
{
    return {
        parent: readSourceJson('features/features.json'),
        templates: readSourceJson('features/templates.json'),
        methods: readSourceJson('features/methods.json'),
        features: loaded.files.map(path => changeFeature(structuredClone(readSourceJson(path)))),
    };
}

function problemCodes(changeFeature)
{
    return BuildFeatureCatalog(catalogInput(changeFeature)).problems.map(entry => entry.code);
}

test('the shipped features build with nothing that stops the build', () =>
{
    const stopping = loaded.problems.filter(entry => entry.code !== FeatureProblemCodes.requirementOff);
    assert.deepEqual(stopping, []);
});

test('the compiled catalog is the one content-build wrote', () =>
{
    assert.deepEqual(withoutNotes(featureCatalog), withoutNotes(loaded.catalog));
});

test('a whole-string token keeps its type and an embedded token is filled', () =>
{
    const ward = loaded.catalog.features.ward;
    assert.equal(ward.parts.combat.hpPerStack, ward.values.hpPerStack);
    assert.match(ward.parts.status.tooltip, new RegExp(`adds ${ward.values.hpPerStack} Ward HP`));
});

test('a placeholder is replaced by the feature part, keeping its own keys first', () =>
{
    const projected = ProjectFeatureParts([
        {
            id: 'ward',
            $feature: 'ward',
            part: 'status',
        },
    ], loaded.catalog);
    assert.equal(Object.keys(projected[0])[0], 'id');
    assert.equal(projected[0].name, loaded.catalog.features.ward.parts.status.name);
});

test('switching a feature off turns off what requires it and applies whenOff values', () =>
{
    const built = BuildFeatureCatalog(catalogInput(feature =>
    {
        if (feature.id === 'barrier')
        {
            feature.whenOff = {
                values: {
                    poisePerStack: 0,
                },
            };
        }
        return feature.id === 'poise'
            ? {
                ...feature,
                enabled: false,
            }
            : feature;
    }));
    assert.equal(built.catalog.features.poise.on, false);
    assert.equal(built.catalog.features.barrier.on, false);
    assert.equal(built.catalog.features.barrier.values.poisePerStack, 0);
    assert.ok(built.problems.some(entry => entry.code === FeatureProblemCodes.requirementOff));
});

test('mistakes are named: unknown token, method and requirement', () =>
{
    const codes = problemCodes(feature =>
    {
        if (feature.id !== 'ward')
        {
            return feature;
        }
        feature.parts.combat.hpPerStack = '{values.hpPerStak}';
        feature.rules[0].do[0].method = 'wardHpp';
        feature.requires = ['nothing'];
        return feature;
    });
    assert.ok(codes.includes(FeatureProblemCodes.unknownToken));
    assert.ok(codes.includes(FeatureProblemCodes.unknownMethod));
    assert.ok(codes.includes(FeatureProblemCodes.unknownRequirement));
});

test('every damage stage in protection.json is a method in the catalog', () =>
{
    const pipelines = JSON.parse(readFileSync(PROTECTION_FILE, 'utf8'));
    const stages = Object.values(pipelines).flatMap(pipeline => pipeline.order ?? []);
    for (const stage of stages)
    {
        assert.ok(loaded.catalog.methods.methods[stage], stage);
    }
});

test('every feature case holds', () =>
{
    for (const [featureId, feature] of Object.entries(loaded.catalog.features))
    {
        for (const entry of feature.cases ?? [])
        {
            const built = BuildFeatureCatalog(catalogInput(raw =>
            {
                return raw.id === featureId
                    ? {
                        ...raw,
                        values: {
                            ...raw.values,
                            ...entry.values,
                        },
                    }
                    : raw;
            }));
            for (const [path, expected] of Object.entries(entry.expect))
            {
                const actual = LookUpPath(built.catalog.features[featureId], path).value;
                assert.deepEqual(actual, expected, `${featureId}: ${entry.name}`);
            }
        }
    }
});

test('two requirements that share a third keep a feature on', () =>
{
    const built = BuildFeatureCatalog(catalogInput(feature =>
    {
        if (feature.id === 'poise')
        {
            feature.enabled = true;
        }
        return feature.id === 'block'
            ? {
                ...feature,
                requires: [
                    'barrier',
                    'staggered',
                ],
            }
            : feature;
    }));
    assert.equal(built.catalog.features.block.on, true);
});

test('a requirement loop is named and stops the build', () =>
{
    const codes = problemCodes(feature =>
    {
        return feature.id === 'poise'
            ? {
                ...feature,
                requires: ['staggered'],
            }
            : feature;
    });
    assert.ok(codes.includes(FeatureProblemCodes.requirementCycle));
});

test('a broken derived formula is named, not thrown', () =>
{
    const codes = problemCodes(feature =>
    {
        if (feature.id === 'ward')
        {
            feature.derived.decayHp = {
                f: 'mull',
                args: [1],
            };
        }
        return feature;
    });
    assert.ok(codes.includes(FeatureProblemCodes.badFormula));
});

test('a placeholder key that the part also sets is refused', () =>
{
    const placeholder = {
        $feature: 'ward',
        part: 'combat',
        hpPerStack: 6,
    };
    assert.throws(() => ProjectFeatureParts(placeholder, loaded.catalog), /placeholderClash/);
});

test('a derived value can use an earlier derived value', () =>
{
    const built = BuildFeatureCatalog(catalogInput(feature =>
    {
        if (feature.id === 'ward')
        {
            feature.derived.doubleDecayHp = {
                f: 'mul',
                args: [
                    '{derived.decayHp}',
                    2,
                ],
            };
        }
        return feature;
    }));
    const ward = built.catalog.features.ward;
    assert.equal(ward.derived.doubleDecayHp, ward.derived.decayHp * 2);
});

test('a status feature without a statusId is named', () =>
{
    const codes = problemCodes(feature =>
    {
        if (feature.id === 'ward')
        {
            delete feature.statusId;
        }
        return feature;
    });
    assert.ok(codes.includes(FeatureProblemCodes.missingStatusId));
});
