// Shared checks for a feature family whose members fill old homes through placeholders.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog, ReadComposedSource } from '../../tools/lib/featureSources.mjs';
import { ProjectFeatureParts } from '../../src/model/features/featureCatalog.js';
import { RuleSentences } from '../../src/model/features/ruleText.js';
import { RunnerPart } from '../../src/model/features/featureRunner.js';
import { ResolveSections } from '../../tools/score-studio/contentEditor/contentConfig.js';
import { EDITOR_CONFIG } from './content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURES_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));
const FAMILIES_FIXTURE = 'feature-families.json';
const checks = readFixtureFile(FAMILIES_FIXTURE);
const UNFILLED_TOKEN = new RegExp(checks.unfilledToken);
const ANY_TOKEN = new RegExp(checks.anyToken);

export const SOURCE_DIR = fileURLToPath(new URL('../../games/ashenspire/content/', import.meta.url));
export const CORE_FILE = checks.coreFile;

const loaded = LoadFeatureCatalog(SOURCE_DIR);

export const catalog = loaded.catalog;
export const statusNames = loaded.statusNames;
export const STATUSES_FILE = catalog.parent.statusNames.file;

function readFixtureFile(name)
{
    return JSON.parse(readFileSync(join(FIXTURES_DIR, name), TEXT_ENCODING));
}

// A JSON file under tests/fixtures/, parsed.
export function ReadFixture(name)
{
    return readFixtureFile(name);
}

export function ReadSource(name)
{
    return JSON.parse(readFileSync(join(SOURCE_DIR, name), TEXT_ENCODING));
}

export function FamilyFeatures(family)
{
    return Object.values(catalog.features).filter(feature => feature.family === family);
}

export function ComposedRow(statusId)
{
    return ReadComposedSource(SOURCE_DIR, STATUSES_FILE).find(row => row.id === statusId);
}

// Every placeholder object inside `value` that names one of `memberIds`.
function placeholdersOf(value, memberIds, found = [])
{
    if (Array.isArray(value))
    {
        value.forEach(item => placeholdersOf(item, memberIds, found));
        return found;
    }
    if (value === null || typeof value !== 'object')
    {
        return found;
    }
    if (memberIds.includes(value[checks.placeholderKey]))
    {
        found.push(value);
        return found;
    }
    Object.values(value).forEach(item => placeholdersOf(item, memberIds, found));
    return found;
}

export function AssertExactMembers(family, memberIds)
{
    const ids = FamilyFeatures(family).map(feature => feature.id).sort();
    assert.deepEqual(ids, [...memberIds].sort());
}

export function AssertRowsFilled(family)
{
    for (const feature of FamilyFeatures(family))
    {
        const row = ComposedRow(feature.statusId);
        assert.ok(row, feature.id);
        assert.doesNotMatch(JSON.stringify(row), UNFILLED_TOKEN, feature.id);
        const part = RunnerPart(
            feature,
            checks.statusPart,
            feature.parts[checks.statusPart],
            catalog,
        );
        assert.deepEqual(row, {
            id: feature.statusId,
            ...part,
        });
    }
}

// The old homes hold `expectedCount` placeholders for the members, and each fills completely.
export function AssertPlaceholdersResolve(memberIds, expectedCount)
{
    const homes = [
        STATUSES_FILE,
        CORE_FILE,
    ];
    const placeholders = homes.flatMap(name => placeholdersOf(ReadSource(name), memberIds));
    assert.equal(placeholders.length, expectedCount);
    for (const placeholder of placeholders)
    {
        const projected = ProjectFeatureParts(placeholder, catalog);
        assert.equal(
            placeholdersOf(projected, memberIds).length,
            0,
            placeholder[checks.placeholderKey],
        );
        assert.doesNotMatch(JSON.stringify(projected), UNFILLED_TOKEN);
    }
}

export function AssertRulesRead(family, memberIds)
{
    for (const feature of FamilyFeatures(family))
    {
        const sentences = RuleSentences(catalog, feature, statusNames);
        assert.ok(sentences.length > 0, feature.id);
        for (const sentence of sentences)
        {
            assert.doesNotMatch(sentence, ANY_TOKEN, feature.id);
        }
    }
    const problems = loaded.problems.filter(entry => memberIds.includes(entry.feature));
    assert.deepEqual(problems, []);
}

// The rule lines of feature `featureId`, worded as the guides and Studio word them.
export function RuleLines(featureId)
{
    return RuleSentences(catalog, catalog.features[featureId], statusNames);
}

export function AssertStudioSection(family)
{
    const sections = ResolveSections(EDITOR_CONFIG).filter(section => section.featureFiles);
    const section = sections.find(entry => entry.folder === `${checks.featuresFolder}/${family}`);
    assert.ok(section, family);
}
