// The feature runner: rules alone rebuild a family, play matches, JSON-only rule edits matter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentBundle } from '../src/content/index.js';
import { featureCatalog } from '../src/content/generated/featureCatalog.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { applyStatus } from '../src/engine/statuses.js';
import { CompileRuleFields, RunnerPart } from '../src/model/features/featureRunner.js';
import {
    BuildFeatureCatalog,
    FeatureProblemCodes,
    ProjectFeatureParts,
} from '../src/model/features/featureCatalog.js';
import { LoadFeatureCatalog } from '../tools/lib/featureSources.mjs';

const CASES = JSON.parse(
    readFileSync(new URL('./fixtures/feature-runner-cases.json', import.meta.url)),
);
const SOURCE_PATH = fileURLToPath(new URL('../games/ashenspire/content/', import.meta.url));
const STATUSES_FILE = 'statuses.json';
const RUNNER_PART = featureCatalog.parent.runner.part;
const END_TURN = Object.freeze({
    type: 'endTurn',
});

function readSource(relativePath)
{
    return JSON.parse(readFileSync(join(SOURCE_PATH, relativePath)));
}

function withFamilyOn(catalog, family)
{
    const copy = structuredClone(catalog);
    copy.parent.runner.families[family] = true;
    return copy;
}

function familyFeatures(catalog, family)
{
    return Object.values(catalog.features).filter(feature => feature.family === family);
}

// The catalog with every runner-written field taken out of the family's parts: only rules remain.
function rulesOnly(catalog, family)
{
    const copy = withFamilyOn(catalog, family);
    for (const feature of familyFeatures(copy, family))
    {
        const part = feature.parts[RUNNER_PART];
        const compiled = CompileRuleFields(feature, copy);
        const handWritten = Object.keys(part).filter(key => !Object.hasOwn(compiled, key));
        feature.parts[RUNNER_PART] = Object.fromEntries(handWritten.map(key => [
            key,
            part[key],
        ]));
    }
    return copy;
}

function featureForStatus(catalog, statusId)
{
    return Object.values(catalog.features).find(feature => feature.statusId === statusId);
}

// The game's status rows with the runner's fields for every feature `catalog` puts on the runner.
function runnerRegistries(catalog)
{
    const statuses = contentBundle.statuses.map(row =>
    {
        const feature = featureForStatus(catalog, row.id);
        return feature
            ? RunnerPart(
                feature,
                RUNNER_PART,
                row,
                catalog,
            )
            : row;
    });
    return createRegistries({
        ...contentBundle,
        statuses,
    });
}

function startFight(
    registries,
    seed,
    variant,
)
{
    const fight = CASES.fight;
    const combat = createCombat({
        ...variant,
        registries,
        rng: createRng(seed),
        enemyIds: [fight.enemyId],
        player: structuredClone(fight.player),
    });
    const enemy = combat.enemies[0];
    Object.assign(
        enemy,
        structuredClone(fight.enemy),
        {
            persistentWard: structuredClone(fight.ward),
        },
    );
    combat.player.persistentWard = structuredClone(fight.ward);
    return {
        combat,
        enemy,
    };
}

function applyStacks(
    combat,
    entity,
    stacks,
)
{
    for (const [statusId, amount] of Object.entries(stacks))
    {
        applyStatus(
            combat,
            entity,
            statusId,
            amount,
        );
    }
}

function fightRecord(
    registries,
    seed,
    variant,
)
{
    const { combat, enemy } = startFight(
        registries,
        seed,
        variant,
    );
    applyStacks(
        combat,
        enemy,
        CASES.fight.enemyStacks,
    );
    applyStacks(
        combat,
        combat.player,
        CASES.fight.playerStacks,
    );
    for (let turn = 0; turn < CASES.fight.turns && !combat.result; turn += 1)
    {
        dispatch(combat, END_TURN);
    }
    return JSON.stringify({
        log: combat.eventLog,
        player: combat.player,
        enemy,
    });
}

function editedCatalog(edit, family)
{
    const loaded = LoadFeatureCatalog(SOURCE_PATH);
    const raw = loaded.files.map(path => readSource(path));
    const target = raw.find(feature => feature.id === edit.feature);
    for (const rule of target.rules)
    {
        rule.do = rule.do
            .filter(step => step.method !== edit.removeMethod)
            .map(step =>
                step.method === edit.setStep?.method
                    ? {
                        ...step,
                        ...edit.setStep,
                    }
                    : step
            );
    }
    const built = BuildFeatureCatalog({
        parent: readSource('features/features.json'),
        templates: readSource('features/templates.json'),
        methods: readSource('features/methods.json'),
        features: raw,
    });
    return withFamilyOn(built.catalog, family);
}

const MEASURES = Object.freeze({
    hpLost: (before, after) => before.hp - after.hp,
    stacksLost: (
        before,
        after,
        statusId,
    ) => before.statuses[statusId].stacks
        - (after.statuses[statusId]?.stacks ?? 0),
    wardLost: (before, after) => before.persistentWard.value - after.persistentWard.value,
});

function measureOneTurn(catalog, edit)
{
    const registries = runnerRegistries(catalog);
    const { combat, enemy } = startFight(
        registries,
        CASES.fight.seeds[0],
        edit.variant,
    );
    applyStatus(
        combat,
        enemy,
        edit.feature,
        edit.stacks,
    );
    const before = structuredClone(enemy);
    dispatch(combat, END_TURN);
    return MEASURES[edit.measure](
        before,
        enemy,
        edit.feature,
    );
}

for (const family of CASES.parityFamilies)
{
    test(`${family}: its rules alone rebuild every status it defines`, () =>
    {
        const loaded = LoadFeatureCatalog(SOURCE_PATH);
        const statuses = readSource(STATUSES_FILE);
        const handWritten = ProjectFeatureParts(statuses, loaded.catalog);
        const fromRules = ProjectFeatureParts(statuses, rulesOnly(loaded.catalog, family));
        assert.ok(familyFeatures(loaded.catalog, family).length > 0, 'the family has features');
        assert.deepEqual(fromRules, handWritten);
    });

    test(`${family}: seeded fights play the same with the runner on and off`, () =>
    {
        const legacy = createRegistries(contentBundle);
        const runner = runnerRegistries(rulesOnly(featureCatalog, family));
        for (const seed of CASES.fight.seeds)
        {
            for (const variant of CASES.fight.variants)
            {
                assert.equal(
                    fightRecord(
                        runner,
                        seed,
                        variant,
                    ),
                    fightRecord(
                        legacy,
                        seed,
                        variant,
                    ),
                    `seed ${seed}, ${JSON.stringify(variant)}`,
                );
            }
        }
    });
}

// The row's fields that the pin or the feature's rules name, so a missing or an extra one shows.
function runnerFieldsOf(
    row,
    expected,
    feature,
)
{
    const keys = new Set([
        ...Object.keys(expected),
        ...Object.keys(CompileRuleFields(feature, featureCatalog)),
    ]);
    return Object.fromEntries([...keys].map(key => [
        key,
        row[key],
    ]));
}

for (const [family, pinned] of Object.entries(CASES.runnerFamilies))
{
    test(`${family}: runs on its rules, and each status gets the fields its rules set`, () =>
    {
        assert.equal(
            featureCatalog.parent.runner.families[family],
            true,
            'switched on',
        );
        const features = familyFeatures(featureCatalog, family).filter(feature => feature.statusId);
        const statusIds = features.map(feature => feature.statusId).sort();
        assert.deepEqual(
            statusIds,
            Object.keys(pinned.rows).sort(),
            'every status is pinned',
        );
        for (const feature of features)
        {
            const row = contentBundle.statuses.find(status => status.id === feature.statusId);
            const expected = pinned.rows[feature.statusId];
            const hasLegacyCode = feature.legacyCode !== undefined;
            assert.equal(
                hasLegacyCode,
                pinned.keepsLegacyCode,
                `${feature.id} legacy code`,
            );
            assert.deepEqual(
                runnerFieldsOf(
                    row,
                    expected,
                    feature,
                ),
                expected,
                feature.id,
            );
        }
    });
}

for (const edit of CASES.ruleEdits)
{
    test(`rule edit in JSON only: ${edit.name}`, () =>
    {
        const family = featureCatalog.features[edit.feature].family;
        const unchanged = withFamilyOn(featureCatalog, family);
        assert.equal(
            measureOneTurn(unchanged, edit),
            edit.before,
            'before the edit',
        );
        assert.equal(
            measureOneTurn(editedCatalog(edit, family), edit),
            edit.after,
            'after the edit',
        );
    });
}

test('every compiling method writes one hook, condition or named field', () =>
{
    for (const [name, method] of Object.entries(featureCatalog.methods.methods))
    {
        const compiles = method.compiles;
        if (!compiles)
        {
            continue;
        }
        const writes = [
            typeof compiles.hook?.op === 'string',
            typeof compiles.if?.p === 'string',
            typeof compiles.field === 'string' && Object.hasOwn(compiles, 'value'),
        ];
        assert.equal(
            writes.filter(Boolean).length,
            1,
            `${name} compiles to exactly one thing`,
        );
    }
});

test('condition steps make their rule hook conditional, joined under conditionAll', () =>
{
    const condition = CASES.conditionCase;
    const catalog = structuredClone(featureCatalog);
    Object.assign(catalog.methods.methods, condition.methods);
    const feature = {
        ...catalog.features[condition.feature],
        rules: [condition.rule],
    };
    assert.deepEqual(CompileRuleFields(feature, catalog).hooks, [condition.expectedHook]);
});

test('a family switched on with a hand-written runner field is a blocking mistake', () =>
{
    const guard = CASES.handWrittenGuard;
    const loaded = LoadFeatureCatalog(SOURCE_PATH);
    const raw = loaded.files.map(path => readSource(path));
    const target = raw.find(feature => feature.id === guard.feature);
    target.parts[RUNNER_PART][guard.field] = guard.value;
    const parent = readSource('features/features.json');
    parent.runner.families[featureCatalog.features[guard.feature].family] = true;
    const { problems } = BuildFeatureCatalog({
        parent,
        templates: readSource('features/templates.json'),
        methods: readSource('features/methods.json'),
        features: raw,
    });
    const mistakes = problems.filter(entry => entry.code === FeatureProblemCodes.runnerHandWritten);
    assert.ok(mistakes.some(entry =>
        entry.feature === guard.feature
        && entry.path === `parts.${RUNNER_PART}.${guard.field}`
    ));
});
