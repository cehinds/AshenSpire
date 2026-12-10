// Class-buff statuses live in games/ashenspire/content/features/classBuffs/.
// Their statuses.json rows are placeholders that the content build fills from the feature files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog, ReadComposedSource } from '../tools/lib/featureSources.mjs';
import { BuildFeatureCatalog } from '../src/model/features/featureCatalog.js';
import { SwitchedOffStatusIds } from '../src/model/features/featureValues.js';
import { RuleSentences } from '../src/model/features/ruleText.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';

const SOURCE_DIR = fileURLToPath(new URL('../games/ashenspire/content/', import.meta.url));
const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/feature-class-buffs.json', import.meta.url));
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const FAMILY = FIXTURE.family;
const FEATURES_DIR = FIXTURE.featuresDir;
const FAMILY_FOLDER = `games/ashenspire/content/${FEATURES_DIR}/${FAMILY}`;
const STATUSES_FILE = FIXTURE.statusesFile;
const STATUS_PART = 'status';
const TOOLTIP_KEY = 'tooltip';
const HOOKS_KEY = 'hooks';
const OPEN_BRACE = '{';
const UNFILLED_TOKEN = /\{(?:values|derived)\./;
const ANY_TOKEN = /\{[\w.]+\}/;
const PROBE_VALUE = FIXTURE.probeValue;
const MEMBER_IDS = Object.freeze(FIXTURE.memberIds);
const loaded = LoadFeatureCatalog(SOURCE_DIR);
const catalog = loaded.catalog;

function readSource(relativePath)
{
    return JSON.parse(readFileSync(join(SOURCE_DIR, relativePath), 'utf8'));
}

function familyFeatures()
{
    return Object.values(catalog.features).filter(feature => feature.family === FAMILY);
}

function composedRow(statusId)
{
    return ReadComposedSource(SOURCE_DIR, STATUSES_FILE).find(row => row.id === statusId);
}

function catalogInputs()
{
    const entries = Object.entries(FIXTURE.featureFiles).map(([key, file]) => [
        key,
        readSource(join(FEATURES_DIR, file)),
    ]);
    return Object.fromEntries(entries);
}

// Every shipped feature file, with `change` applied to the file of feature `featureId`.
function featuresWith(featureId, change)
{
    return loaded.files.map(path =>
    {
        const feature = readSource(path);
        if (feature.id === featureId)
        {
            change(feature);
        }
        return feature;
    });
}

test('the family holds exactly the class-buff members', () =>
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
        assert.doesNotMatch(
            JSON.stringify(row),
            UNFILLED_TOKEN,
            feature.id,
        );
        assert.ok(!row[TOOLTIP_KEY].includes(OPEN_BRACE), feature.id);
        assert.deepEqual(row, {
            id: feature.statusId,
            ...feature.parts[STATUS_PART],
        });
    }
});

// Changing one value in the file moves the hook number and, where it names it, the tooltip.
test('one value feeds both its hook and its tooltip', () =>
{
    for (const id of MEMBER_IDS)
    {
        const source = readSource(join(
            FEATURES_DIR,
            FAMILY,
            `${id}.json`,
        ));
        for (const name of Object.keys(source.values ?? {}))
        {
            const token = `{values.${name}}`;
            const sourcePart = source.parts[STATUS_PART];
            assert.ok(JSON.stringify(sourcePart[HOOKS_KEY]).includes(token), `${id}.${name}`);
            const { catalog: probed } = BuildFeatureCatalog({
                ...catalogInputs(),
                features: featuresWith(id, feature =>
                {
                    feature.values[name] = PROBE_VALUE;
                }),
            });
            const part = probed.features[id].parts[STATUS_PART];
            assert.ok(
                JSON.stringify(part[HOOKS_KEY]).includes(String(PROBE_VALUE)),
                `${id}.${name}`,
            );
            if (sourcePart[TOOLTIP_KEY].includes(token))
            {
                assert.ok(part[TOOLTIP_KEY].includes(String(PROBE_VALUE)), `${id}.${name}`);
            }
        }
    }
});

test('member rules read as plain sentences with no token or problem left', () =>
{
    for (const feature of familyFeatures())
    {
        const sentences = RuleSentences(catalog, feature);
        assert.ok(sentences.length > 0, feature.id);
        for (const sentence of sentences)
        {
            assert.doesNotMatch(
                sentence,
                ANY_TOKEN,
                feature.id,
            );
        }
    }
    const problems = loaded.problems.filter(entry => MEMBER_IDS.includes(entry.feature));
    assert.deepEqual(problems, []);
});

test('switching a member off removes its status, and the shipped members are on', () =>
{
    const shippedOff = SwitchedOffStatusIds(catalog);
    for (const id of MEMBER_IDS)
    {
        assert.ok(!shippedOff.has(id), id);
        const { catalog: switched } = BuildFeatureCatalog({
            ...catalogInputs(),
            features: featuresWith(id, feature =>
            {
                feature.enabled = false;
            }),
        });
        assert.ok(SwitchedOffStatusIds(switched).has(id), id);
    }
});

test('Score Studio has a Mechanics section for the family folder', () =>
{
    const sections = ResolveSections(EDITOR_CONFIG).filter(section => section.featureFiles);
    const section = sections.find(entry => entry.folder === FAMILY_FOLDER);
    assert.ok(section);
});
