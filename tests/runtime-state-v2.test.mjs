// tests/runtime-state-v2.test.mjs - runtime state v2: schema, module components, paths, hash.
// Every case is data in tests/fixtures/runtime-state-v2.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cases from './fixtures/runtime-state-v2.json' with { type: 'json' };
import moduleSchema from '../engine/contracts/module.schema.json' with { type: 'json' };
import { validateGameSchema } from '../engine/kernel/gameConfig.js';
import {
    ChecksState,
    CreateStateV2,
    DrawRandom,
    ValidateStateV2,
} from '../engine/runtime/stateV2.js';
import { ReadPath, WritePath } from '../engine/runtime/statePaths.js';
import { HashState } from '../engine/runtime/stateHash.js';
import { CanonicalJson, HashState as ParityHashState } from '../tools/mg/parity.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...cases.repoRootFromTests,
);
const NAME = cases.testName;

function deepFreeze(value)
{
    if (value !== null && typeof value === typeof cases)
    {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }

    return value;
}

function frozenExample()
{
    return deepFreeze(structuredClone(cases.example));
}

function shippedManifests()
{
    const modulesDir = join(
        ROOT,
        cases.modulesDir,
    );

    return readdirSync(modulesDir)
        .map((name) =>
        {
            return join(
                modulesDir,
                name,
                cases.moduleManifest,
            );
        })
        .filter(existsSync)
        .map((path) =>
        {
            return JSON.parse(readFileSync(path, cases.fileEncoding));
        });
}

test(NAME.exampleValid, () =>
{
    assert.equal(
        ValidateStateV2(cases.example),
        cases.example,
    );
});

test(NAME.invalidRejected, () =>
{
    cases.invalid.forEach((breakage) =>
    {
        const broken = WritePath(
            cases.example,
            breakage.path,
            breakage.value,
        );

        assert.throws(
            () =>
            {
                ValidateStateV2(broken);
            },
            {
                message: new RegExp(cases.invalidMessage),
            },
            breakage.path,
        );
    });
});

test(NAME.modulesValid, () =>
{
    const manifests = shippedManifests();

    assert.ok(manifests.length > 0);
    manifests.forEach((manifest) =>
    {
        validateGameSchema(
            manifest,
            moduleSchema,
        );
    });
});

test(NAME.componentsDeclared, () =>
{
    validateGameSchema(
        cases.declaringModule,
        moduleSchema,
    );

    const unknown = {
        ...cases.declaringModule,
        [cases.unknownManifestKey]: [],
    };

    assert.throws(() =>
    {
        validateGameSchema(
            unknown,
            moduleSchema,
        );
    });
});

test(NAME.readMissing, () =>
{
    assert.equal(
        ReadPath(cases.example, cases.paths.present),
        cases.paths.presentValue,
    );
    assert.equal(
        ReadPath(cases.example, cases.paths.missing),
        undefined,
    );
});

test(NAME.writeCopies, () =>
{
    const input = frozenExample();
    const written = WritePath(
        input,
        cases.paths.written,
        cases.paths.writtenValue,
    );

    assert.deepEqual(
        input,
        cases.example,
    );
    assert.equal(
        ReadPath(written, cases.paths.written),
        cases.paths.writtenValue,
    );
    cases.paths.untouched.forEach((path) =>
    {
        assert.equal(
            ReadPath(written, path),
            ReadPath(input, path),
            path,
        );
    });
});

test(NAME.writeArray, () =>
{
    const input = deepFreeze(structuredClone(cases.paths.arrayState));
    const written = WritePath(
        input,
        cases.paths.arrayWrite,
        cases.paths.arrayValue,
    );
    const hand = ReadPath(written, cases.paths.arrayBase);

    assert.ok(Array.isArray(hand));
    assert.equal(
        ReadPath(written, cases.paths.arrayWrite),
        cases.paths.arrayValue,
    );
    assert.deepEqual(
        input,
        cases.paths.arrayState,
    );
});

test(NAME.createFills, () =>
{
    const created = CreateStateV2(
        cases.create.partial,
        cases.create.componentDefaults,
    );

    assert.deepEqual(
        created,
        cases.create.expected,
    );
    ValidateStateV2(created);
});

test(NAME.createPure, () =>
{
    const partial = deepFreeze(structuredClone(cases.create.partial));

    CreateStateV2(
        partial,
        cases.create.componentDefaults,
    );
    assert.deepEqual(
        partial,
        cases.create.partial,
    );
});

test(NAME.environments, () =>
{
    cases.environments.checked.forEach((environment) =>
    {
        assert.equal(
            ChecksState(environment),
            true,
            environment,
        );
    });
    cases.environments.skipped.forEach((environment) =>
    {
        assert.equal(
            ChecksState(environment),
            false,
            environment,
        );
    });
    assert.equal(
        ChecksState(undefined),
        true,
    );
    assert.equal(
        ChecksState(cases.environments.unnamed),
        true,
    );
    assert.throws(
        () =>
        {
            ChecksState(cases.environments.unknown);
        },
        {
            message: new RegExp(cases.environments.unknownMessage),
        },
    );
});

test(NAME.draws, () =>
{
    const start = deepFreeze(CreateStateV2({
        rng: {
            seed: cases.draws.seed,
            cursor: 0,
        },
    }));
    let state = start;

    cases.draws.values.forEach((expected, index) =>
    {
        const draw = DrawRandom(state);

        assert.equal(
            draw.value,
            expected,
        );
        assert.equal(
            draw.state.rng.cursor,
            index + 1,
        );
        assert.equal(
            draw.state.rng.seed,
            cases.draws.seed,
        );
        state = draw.state;
    });
});

test(NAME.hashOrder, () =>
{
    const first = HashState(cases.hash.first);
    const changed = WritePath(
        cases.hash.first,
        cases.hash.changedPath,
        cases.hash.changedValue,
    );

    assert.match(
        first,
        new RegExp(cases.hash.hexPattern),
    );
    assert.equal(
        HashState(cases.hash.reordered),
        first,
    );
    assert.notEqual(
        HashState(changed),
        first,
    );
});

test(NAME.hashParity, () =>
{
    assert.equal(
        ParityHashState(cases.hash.first),
        HashState(cases.hash.first),
    );
    assert.equal(
        CanonicalJson(cases.hash.reordered),
        CanonicalJson(cases.hash.first),
    );
});
