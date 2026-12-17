// Build-up statuses and the resistances their bursts leave live in features/buildup/.
// The content build fills their status rows from those files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import {
    AssertExactMembers,
    AssertPlaceholdersResolve,
    AssertRowsFilled,
    AssertRulesRead,
    AssertStudioSection,
    catalog,
    ComposedRow,
    ReadFixture,
    RuleLines,
} from './helpers/featureFamily.mjs';

const BUILDUP_FIXTURE = 'feature-buildup.json';
const fixture = ReadFixture(BUILDUP_FIXTURE);
const FAMILY = fixture.family;
const IDS = fixture.ids;
const WORDS = fixture.words;
const BURST_IDS = Object.freeze(fixture.burstIds);
const RESIST_IDS = Object.freeze(fixture.resistIds);
const MEMBER_IDS = Object.freeze([
    ...BURST_IDS,
    ...RESIST_IDS,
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
        for (const key of fixture.burstValueKeys)
        {
            assert.equal(proc[key], valuesOf(id)[key], `${id}.${key}`);
        }
    }
    assert.equal(engineRow(IDS.bleed).proc.poiseDamage, valuesOf(IDS.bleed).poiseDamage);
    assert.equal(engineRow(IDS.insanity).proc.poiseDamage, valuesOf(IDS.insanity).poiseDamage);
    const frostStacks = engineRow(IDS.frost).proc.effects.map(effect => effect.stacks);
    assert.deepEqual(frostStacks, [
        valuesOf(IDS.frost).weakStacks,
        valuesOf(IDS.frost).exposedStacks,
    ]);
    const insanityStacks = engineRow(IDS.insanity).proc.effects.map(effect => effect.stacks);
    assert.deepEqual(insanityStacks, [valuesOf(IDS.insanity).exposedStacks]);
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
        assert.equal(
            catalog.features[id].model[fixture.buildupField].savedAt,
            fixture.buildupSavedAt,
        );
    }
});

test('member rules read as plain sentences with no token or problem left', () =>
{
    AssertRulesRead(FAMILY, MEMBER_IDS);
    const [bleedFill] = RuleLines(IDS.bleed);
    const burstsAt = FillTemplate(WORDS.bleedBurst, valuesOf(IDS.bleed));
    assert.ok(bleedFill.includes(burstsAt), bleedFill);
    const [frostResist] = RuleLines(IDS.frostResist);
    const percent = valuesOf(IDS.frostResist).resistPercent;
    const blocked = FillTemplate(WORDS.frostResist, { percent });
    assert.ok(frostResist.includes(blocked), frostResist);
});

// Frost-Exposed and Unraveled have no feature file, so the rules word them by their row names.
test('a status with no feature file is worded by its status row name', () =>
{
    for (const { featureId, statusId } of fixture.exposedStatuses)
    {
        const burst = RuleLines(featureId).join(fixture.lineJoin);
        assert.ok(burst.includes(ComposedRow(statusId).name), featureId);
        assert.ok(!burst.includes(statusId), featureId);
    }
});

test('Score Studio has a Mechanics section for the family folder', () =>
{
    AssertStudioSection(FAMILY);
});
