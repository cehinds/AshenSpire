// tests/runtime-v1-adapter.test.mjs - v1 state through the combat-stats and zones modules.
// Every case is data in tests/fixtures/runtime-v1-adapter.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/runtime-v1-adapter.json' with { type: 'json' };
import combatManifest from '../engine/modules/combat-stats/module.json' with { type: 'json' };
import combatSchema from '../engine/modules/combat-stats/components.schema.json' with {
    type: 'json',
};
import zonesManifest from '../engine/modules/zones/module.json' with { type: 'json' };
import {
    createRuntime,
    createState,
    loadMechanics,
    runCases,
} from '../engine/runtime/interpreter.mjs';
import { CreateStateV2, ValidateStateV2 } from '../engine/runtime/stateV2.js';
import * as Adapter from '../engine/runtime/adapters/v1State.mjs';
import { ModuleComponentDefaults } from '../engine/runtime/adapters/moduleComponents.mjs';

const NAME = cases.testName;
const MECHANICS = loadMechanics();
const DEFAULTS = ModuleComponentDefaults();

function deepFreeze(value)
{
    if (value !== null && typeof value === typeof cases)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function givenStates()
{
    return [...MECHANICS.values()].flatMap((mechanic) =>
    {
        return mechanic.cases.map((testCase) =>
        {
            return testCase.given ?? {};
        });
    });
}

function probeRuntime(options = {})
{
    return createRuntime({
        mechanics: new Map([[cases.slug, cases.mechanic]]),
        ...options,
    });
}

function v2Runtime(mechanics)
{
    return createRuntime({
        mechanics,
        ...Adapter.V1RuntimeOptions(DEFAULTS),
    });
}

test(NAME.modulesDeclare, () =>
{
    const combat = combatSchema.properties[cases.combatComponent];

    assert.deepEqual(
        combatManifest.components,
        [cases.combatComponent, cases.statusesComponent],
    );
    cases.combatFields.forEach((field) =>
    {
        assert.ok(Object.hasOwn(combat.properties, field), field);
    });
    assert.deepEqual(zonesManifest.globals, [cases.zonesGlobal]);
    assert.deepEqual(
        Object.keys(DEFAULTS[cases.zonesGlobal]),
        cases.zoneNames,
    );
});

test(NAME.roundTrip, () =>
{
    givenStates().forEach((given) =>
    {
        assert.deepEqual(Adapter.ToV1(Adapter.ToV2(given)), given);

        const filled = createState(given);

        assert.deepEqual(Adapter.ToV1(Adapter.ToV2(filled)), filled);
    });
});

test(NAME.validV2, () =>
{
    givenStates().forEach((given) =>
    {
        const stateV2 = Adapter.ToV2(createState(given));

        ValidateStateV2(CreateStateV2(stateV2, DEFAULTS));
    });
});

test(NAME.casesOnV2, () =>
{
    const runtime = v2Runtime(MECHANICS);
    const portable = [...MECHANICS.values()].filter((mechanic) =>
    {
        return mechanic.manifest.portability === cases.portability;
    });

    assert.ok(portable.length > 0);
    portable.forEach((mechanic) =>
    {
        const failed = runCases(
            mechanic,
            runtime,
            Adapter,
        ).filter((result) =>
        {
            return !result.ok;
        });

        assert.deepEqual(
            failed,
            [],
            mechanic.manifest.id,
        );
    });
});

test(NAME.randomParity, () =>
{
    const legacy = probeRuntime().command(cases.randomState, cases.commands.shuffle);
    const generic = probeRuntime(Adapter.V1RuntimeOptions(DEFAULTS)).command(
        Adapter.ToV2(createState(cases.randomState)),
        cases.commands.shuffle,
    );

    assert.deepEqual(Adapter.ToV1(generic.state), legacy.state);
});

test(NAME.fillsDefaults, () =>
{
    const result = probeRuntime(Adapter.V1RuntimeOptions(DEFAULTS)).command(
        cases.bareState,
        cases.commands.guard,
    );
    const player = result.state.entities[cases.playerRef];

    assert.deepEqual(
        player.components[cases.statusesComponent],
        cases.bareExpected.player.components[cases.statusesComponent],
    );
    assert.equal(
        player.components[cases.combatComponent].block,
        cases.bareExpected.player.components[cases.combatComponent].block,
    );
    assert.deepEqual(
        result.state.globals[cases.zonesGlobal],
        cases.bareExpected.zones,
    );
});

test(NAME.inputUntouched, () =>
{
    const input = deepFreeze(Adapter.ToV2(createState(cases.randomState)));
    const runtime = probeRuntime(Adapter.V1RuntimeOptions(DEFAULTS));

    runtime.command(input, cases.commands.shuffle);
    runtime.command(input, cases.commands.guard);
});

test(NAME.unmapped, () =>
{
    const bare = probeRuntime({
        stateVersion: Adapter.V1RuntimeOptions(DEFAULTS).stateVersion,
    });

    assert.throws(
        () =>
        {
            bare.command(cases.bareState, cases.commands.guard);
        },
        {
            message: new RegExp(cases.unmappedMessage),
        },
    );
});

test(NAME.valuePathDefaults, () =>
{
    const runtime = probeRuntime(Adapter.V1RuntimeOptions(DEFAULTS));
    const stateV2 = Adapter.ToV2(cases.emptyEntityState);

    assert.equal(
        runtime.query(
            stateV2,
            cases.commands.targetHp,
            cases.targetParams,
        ),
        cases.emptyHp,
    );
    assert.equal(
        runtime.query(stateV2, cases.commands.playerHp),
        cases.emptyHp,
    );
});
