// tests/runtime-state-v2-evaluator.test.mjs - the mechanics runtime on runtime.state v2.
// Every case is data in tests/fixtures/runtime-state-v2-evaluator.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/runtime-state-v2-evaluator.json' with { type: 'json' };
import { createRuntime } from '../engine/runtime/interpreter.mjs';
import { WritePath } from '../engine/runtime/statePaths.js';

const NAME = cases.testName;
const QUERY = cases.names;

function deepFreeze(value)
{
    if (value !== null && typeof value === typeof cases)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function runtime(options = {})
{
    return createRuntime({
        mechanics: new Map([[cases.slug, cases.mechanic]]),
        stateVersion: cases.versions.generic,
        ...options,
    });
}

function messagePattern(text)
{
    return {
        message: new RegExp(text),
    };
}

function invalidInput()
{
    return WritePath(
        cases.state,
        cases.invalidInput.path,
        cases.invalidInput.value,
    );
}

test(NAME.readsComponents, () =>
{
    const generic = runtime();

    assert.equal(
        generic.query(cases.state, QUERY.hp),
        cases.hp,
    );
    assert.equal(
        generic.query(cases.state, QUERY.heldHp, cases.holderParams),
        cases.hp,
    );
    assert.equal(
        generic.query(cases.state, QUERY.namedHp, cases.holderParams),
        cases.hp,
    );
    assert.equal(
        generic.query(cases.state, QUERY.tagged),
        true,
    );
});

test(NAME.aliases, () =>
{
    const aliased = runtime({
        stateAliases: cases.aliases,
    });

    assert.equal(
        aliased.query(cases.state, QUERY.aliasHp),
        cases.hp,
    );
    assert.throws(
        () =>
        {
            runtime().query(cases.state, QUERY.aliasHp);
        },
        messagePattern(cases.message.unresolved),
    );
});

test(NAME.unresolved, () =>
{
    const generic = runtime();

    assert.throws(
        () =>
        {
            generic.query(cases.state, QUERY.missing);
        },
        messagePattern(cases.message.unresolved),
    );
    assert.throws(
        () =>
        {
            generic.query(cases.state, QUERY.ghost);
        },
        messagePattern(cases.message.unknownEntity),
    );
});

test(NAME.setCopies, () =>
{
    const input = deepFreeze(structuredClone(cases.state));
    const result = runtime().command(
        input,
        QUERY.remember,
    );

    assert.deepEqual(
        result.state.mechanics[cases.slug],
        cases.remembered,
    );
    assert.deepEqual(
        input,
        cases.state,
    );
    assert.equal(
        result.state.globals,
        input.globals,
    );
});

test(NAME.checksInput, () =>
{
    const broken = invalidInput();

    cases.environments.checked.forEach((environment) =>
    {
        assert.throws(
            () =>
            {
                runtime({ environment }).command(broken, QUERY.remember);
            },
            messagePattern(cases.message.invalidState),
            environment,
        );
    });
    cases.environments.skipped.forEach((environment) =>
    {
        runtime({ environment }).command(broken, QUERY.remember);
    });
});

test(NAME.checksOutput, () =>
{
    cases.environments.checked.forEach((environment) =>
    {
        assert.throws(
            () =>
            {
                runtime({
                    environment,
                    stateAliases: cases.armourAliases,
                }).command(cases.state, QUERY.armour);
            },
            messagePattern(cases.message.invalidState),
            environment,
        );
    });
    cases.environments.skipped.forEach((environment) =>
    {
        runtime({
            environment,
            stateAliases: cases.armourAliases,
        }).command(cases.state, QUERY.armour);
    });
});

test(NAME.linkedRefs, () =>
{
    const generic = runtime();

    assert.equal(
        generic.query(cases.state, QUERY.linkedHp, cases.holderParams),
        cases.linkedHp,
    );
    assert.equal(
        generic.query(cases.state, QUERY.namedLinkedHp),
        cases.linkedHp,
    );
});

test(NAME.queryDetached, () =>
{
    const combat = runtime().query(
        cases.state,
        QUERY.combat,
    );

    assert.deepEqual(
        combat,
        cases.state.entities.player.components.combat,
    );
    assert.notEqual(
        combat,
        cases.state.entities.player.components.combat,
    );
});

test(NAME.refusesUnknown, () =>
{
    assert.throws(
        () =>
        {
            runtime({
                stateVersion: cases.versions.unknown,
            });
        },
        messagePattern(cases.message.unknownVersion),
    );
    assert.throws(
        () =>
        {
            runtime({
                environment: cases.environments.unknown,
            });
        },
        messagePattern(cases.message.unknownEnvironment),
    );
});

test(NAME.legacyDefault, () =>
{
    const legacy = createRuntime({
        mechanics: new Map([[cases.slug, cases.mechanic]]),
    });
    const explicit = runtime({
        stateVersion: cases.versions.legacy,
    });

    [legacy, explicit].forEach((legacyRuntime) =>
    {
        assert.throws(
            () =>
            {
                legacyRuntime.query(cases.v1State, QUERY.hp);
            },
            messagePattern(cases.message.unresolved),
        );

        const result = legacyRuntime.command(
            cases.v1State,
            QUERY.count,
        );

        assert.equal(
            result.state.version,
            undefined,
        );
    });
});
