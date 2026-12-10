// The modifier statuses live in games/ashenspire/content/features/modifiers/.
// Their old homes hold placeholders that the content build fills from the feature files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LoadFeatureCatalog, ReadComposedSource } from '../tools/lib/featureSources.mjs';
import { ProjectFeatureParts } from '../src/model/features/featureCatalog.js';
import { RuleSentences } from '../src/model/features/ruleText.js';
import { fixCoreStatusDefinition } from '../src/model/fixCoreMechanics.js';
import { fixCoreMechanics } from '../src/content/generated/fixCoreMechanics.js';
import {
    FeatureCoreStatusParts,
    TurnStartStackLosses,
} from '../src/model/features/featureValues.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { decayAtTurnStart } from '../src/engine/statuses.js';
import { statusLifecycleText } from '../src/ui/statusLifecycle.js';
import { FillTemplate } from '../src/model/textTemplate.js';

const SOURCE_DIR = fileURLToPath(new URL('../games/ashenspire/content/', import.meta.url));
const MECHANICS_DIR = fileURLToPath(new URL('../engine/mechanics/', import.meta.url));
const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/feature-modifiers.json', import.meta.url));
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const MODIFIER_FAMILY = FIXTURE.family;
const PORTABLE = FIXTURE.portable;
const CORE_EXPANSION_VERSION = FIXTURE.coreExpansionVersion;
const SHARED_DECAY_AMOUNT = FIXTURE.sharedDecayAmount;
const CUSTOM_MULTIPLIER = FIXTURE.customMultiplier;
const EXTRA_STACKS = FIXTURE.extraStacks;
const FIRST_TURN = FIXTURE.firstTurn;
const DECAY_FADING_STATUSES = FIXTURE.decayFadingStatuses;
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
        assert.doesNotMatch(
            JSON.stringify(row),
            /\{(?:values|derived)\./,
            feature.id,
        );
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
    const placeholder = FIXTURE.valuePlaceholder;
    const projected = ProjectFeatureParts(placeholder, catalog);
    const picked = placeholder.picked;
    const pickedPath = picked.value.split('.');
    const expected = pickedPath.reduce(
        (value, key) => value[key],
        catalog.features[picked.$feature],
    );
    assert.deepEqual(Object.keys(projected), Object.keys(placeholder));
    assert.equal(projected.picked, expected);
});

test('a value placeholder naming a missing value is refused', () =>
{
    const placeholder = FIXTURE.missingValuePlaceholder;
    assert.throws(() => ProjectFeatureParts(placeholder, catalog), /unknownValue/);
});

test('a portable feature keeps its JSON runtime rules', () =>
{
    const portable = modifierFeatures().filter(feature => feature.runtime === PORTABLE);
    assert.ok(portable.length > 0);
    for (const feature of portable)
    {
        const folder = join(MECHANICS_DIR, `status.${feature.statusId}`);
        assert.equal(
            readJson(join(folder, 'mechanic.json')).portability,
            PORTABLE,
            feature.id,
        );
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
    assert.match(parts.get('weak').tooltip, /×\{rules\.statuses\.weakARMultiplier\} /);
    assert.ok(!parts.has('strength'));
});

// The Core wording names the run's own rules, so a custom fight says what it plays.
test('Core wording fills its multiplier and loss from the run rules', () =>
{
    const rules = structuredClone(fixCoreMechanics);
    rules.statuses.decayAmount = SHARED_DECAY_AMOUNT;
    rules.statuses.weakARMultiplier = CUSTOM_MULTIPLIER;
    rules.statuses.vulnerabilityMultiplier = CUSTOM_MULTIPLIER;
    const ctx = {
        combatExpansionVersion: CORE_EXPANSION_VERSION,
        fixCoreRules: rules,
    };
    const rows = ReadComposedSource(SOURCE_DIR, 'statuses.json');
    for (const id of FIXTURE.coreWordingStatuses)
    {
        const row = rows.find(entry => entry.id === id);
        const tooltip = fixCoreStatusDefinition(
            ctx,
            id,
            row,
        ).tooltip;
        assert.match(
            tooltip,
            new RegExp(`×${CUSTOM_MULTIPLIER} while active`),
            id,
        );
        assert.match(
            tooltip,
            new RegExp(`Lose ${SHARED_DECAY_AMOUNT} stack`),
            id,
        );
        assert.doesNotMatch(
            tooltip,
            /\{/,
            id,
        );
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
    const weak = fixCoreStatusDefinition(
        ctx,
        'weak',
        rowOf('weak'),
    );
    const strength = fixCoreStatusDefinition(
        ctx,
        'strength',
        rowOf('strength'),
    );
    const template = catalog.features.weak.parts.coreStatus.tooltip;
    assert.equal(weak.tooltip, FillTemplate(template, { rules: fixCoreMechanics }));
    assert.equal(weak.description, weak.tooltip);
    assert.equal(strength.tooltip, rowOf('strength').tooltip);
    assert.equal(strength.description, undefined);
});

// A Core fight holding one entity, enough for the owner's turn-start loss.
function turnStartFight(statuses, rules = structuredClone(fixCoreMechanics))
{
    const ctx = {
        combatExpansionVersion: CORE_EXPANSION_VERSION,
        fixCoreRules: rules,
        registries: createRegistries(contentBundle),
        turn: FIRST_TURN,
        emit()
        {
        },
        enqueue()
        {
        },
    };
    const entity = {
        ...FIXTURE.turnStartHolder,
        statuses,
    };
    decayAtTurnStart(ctx, entity);
    return entity.statuses;
}

test('Precision loses the stacks its own feature value names, and play takes that many', () =>
{
    const loss = TurnStartStackLosses(catalog).get('precision');
    assert.equal(loss, catalog.features.precision.values.turnStartLoss);
    assert.equal(TurnStartStackLosses().get('precision'), loss);
    const statuses = turnStartFight({
        precision: {
            stacks: loss + EXTRA_STACKS,
        },
    });
    assert.equal(statuses.precision.stacks, EXTRA_STACKS);
});

// A run's own decayAmount sets the fade of these four; Precision keeps its own loss.
test('the fading modifiers lose the run decay amount, and Precision its own loss', () =>
{
    const rules = structuredClone(fixCoreMechanics);
    rules.statuses.decayAmount = SHARED_DECAY_AMOUNT;
    const precisionLoss = TurnStartStackLosses(catalog).get('precision');
    const held = {
        precision: {
            stacks: precisionLoss + EXTRA_STACKS,
        },
    };
    for (const id of DECAY_FADING_STATUSES)
    {
        assert.equal(
            TurnStartStackLosses(catalog).has(id),
            false,
            id,
        );
        held[id] = {
            stacks: SHARED_DECAY_AMOUNT + EXTRA_STACKS,
        };
    }
    const statuses = turnStartFight(held, rules);
    for (const id of DECAY_FADING_STATUSES)
    {
        assert.equal(
            statuses[id].stacks,
            EXTRA_STACKS,
            id,
        );
    }
    assert.equal(statuses.precision.stacks, EXTRA_STACKS);
});

test('Persistent stacks stay through the turn-start loss of any status', () =>
{
    const statuses = turnStartFight({
        precision: {
            stacks: EXTRA_STACKS + 1,
            persistentStacks: EXTRA_STACKS,
        },
        weak: {
            stacks: EXTRA_STACKS,
            persistentStacks: EXTRA_STACKS,
        },
    });
    assert.equal(statuses.precision.stacks, EXTRA_STACKS);
    assert.equal(statuses.weak.stacks, EXTRA_STACKS);
});

test('the lifecycle wording names the run decay amount for a shared-clock status', () =>
{
    const rules = structuredClone(fixCoreMechanics);
    rules.statuses.decayAmount = SHARED_DECAY_AMOUNT;
    const context = {
        combatExpansionVersion: CORE_EXPANSION_VERSION,
        fixCoreRules: rules,
    };
    const weak = createRegistries(contentBundle).statuses.get('weak');
    const text = statusLifecycleText(weak, context);
    assert.match(text, new RegExp(`decreases by ${SHARED_DECAY_AMOUNT} at the start`));
});
