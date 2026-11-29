// Build-up statuses and the resistance their bursts leave live in content/source/features/buildup/.
// Their status rows are placeholders the content build fills from the files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    AssertExactMembers,
    AssertPlaceholdersResolve,
    AssertRowsFilled,
    AssertRulesRead,
    AssertStudioSection,
    catalog,
    ComposedRow,
    RuleLines,
} from './helpers/featureFamily.mjs';

const FAMILY = 'buildup';
const BURST_IDS = Object.freeze([
    'bleed',
    'frost',
    'insanity',
]);
const RESIST_IDS = Object.freeze([
    'bleedResist',
    'frostResist',
    'insanityResist',
]);
const MEMBER_IDS = Object.freeze([
    ...BURST_IDS,
    ...RESIST_IDS,
]);
const BURST_VALUE_KEYS = Object.freeze([
    'threshold',
    'burstPercent',
    'burstMin',
    'burstMax',
]);
const BUILDUP_FIELD = 'buildup';
const BUILDUP_SAVED_AT = 'statuses.{statusId}.meter.value';
const LINE_JOIN = ' ';
const EXPOSED_STATUSES = Object.freeze([
    [
        'frost',
        'frostExposed',
    ],
    [
        'insanity',
        'insanityExposed',
    ],
]);
const registries = createRegistries(contentBundle);

function engineRow(statusId)
{
    return registries.statuses.get(statusId);
}

function valuesOf(featureId)
{
    return catalog.features[featureId].values;
}

test('the family holds exactly the build-up members', () =>
{
    AssertExactMembers(FAMILY, MEMBER_IDS);
});

test('every member fills its status row with no token left', () =>
{
    AssertRowsFilled(FAMILY);
});

test('each placeholder in the old homes resolves to a filled part', () =>
{
    AssertPlaceholdersResolve(MEMBER_IDS, MEMBER_IDS.length);
});

test('burst values reach the status rows the engine reads', () =>
{
    for (const id of BURST_IDS)
    {
        const proc = engineRow(id).proc;
        for (const key of BURST_VALUE_KEYS)
        {
            assert.equal(proc[key], valuesOf(id)[key], `${id}.${key}`);
        }
    }
    assert.equal(engineRow('bleed').proc.poiseDamage, valuesOf('bleed').poiseDamage);
    assert.equal(engineRow('insanity').proc.poiseDamage, valuesOf('insanity').poiseDamage);
    const frostStacks = engineRow('frost').proc.effects.map(effect => effect.stacks);
    assert.deepEqual(frostStacks, [
        valuesOf('frost').weakStacks,
        valuesOf('frost').exposedStacks,
    ]);
    const insanityStacks = engineRow('insanity').proc.effects.map(effect => effect.stacks);
    assert.deepEqual(insanityStacks, [valuesOf('insanity').exposedStacks]);
});

test('resistance values reach the status rows the engine reads', () =>
{
    for (const id of RESIST_IDS)
    {
        const row = engineRow(id);
        assert.equal(row.resists.percent, valuesOf(id).resistPercent, id);
        assert.equal(row.decay.duration, valuesOf(id).turns, id);
    }
});

test('a burst names the resistance status it leaves, and that status resists it', () =>
{
    for (const id of BURST_IDS)
    {
        const resistId = engineRow(id).proc.resistance.status;
        assert.equal(engineRow(resistId).resists.status, id);
        assert.equal(catalog.features[resistId].family, FAMILY);
    }
});

test('build-up statuses save their meter, not stacks', () =>
{
    for (const id of BURST_IDS)
    {
        assert.equal(catalog.features[id].model[BUILDUP_FIELD].savedAt, BUILDUP_SAVED_AT);
    }
});

test('member rules read as plain sentences with no token or problem left', () =>
{
    AssertRulesRead(FAMILY, MEMBER_IDS);
    const [bleedFill] = RuleLines('bleed');
    assert.ok(bleedFill.includes(`at ${valuesOf('bleed').threshold} it bursts`), bleedFill);
    const [frostResist] = RuleLines('frostResist');
    const blocked = `${valuesOf('frostResist').resistPercent}% of each Frost it gains`;
    assert.ok(frostResist.includes(blocked), frostResist);
});

// Frost-Exposed and Unraveled have no feature file, so the rules word them by their row names.
test('a status with no feature file is worded by its status row name', () =>
{
    for (const [featureId, statusId] of EXPOSED_STATUSES)
    {
        const burst = RuleLines(featureId).join(LINE_JOIN);
        assert.ok(burst.includes(ComposedRow(statusId).name), featureId);
        assert.ok(!burst.includes(statusId), featureId);
    }
});

test('Score Studio has a Mechanics section for the family folder', () =>
{
    AssertStudioSection(FAMILY);
});
