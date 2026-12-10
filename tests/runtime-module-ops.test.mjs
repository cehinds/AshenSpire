// tests/runtime-module-ops.test.mjs - module-declared ops (MG-F2.2, engine/runtime/opCatalog.js).
// Every value is data in tests/fixtures/runtime-module-ops.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/runtime-module-ops.json' with { type: 'json' };
import legacyOps from '../engine/runtime/ops.json' with { type: 'json' };
import ownersFile from '../engine/runtime/opOwners.json' with { type: 'json' };
import moduleSchema from '../engine/contracts/module.schema.json' with { type: 'json' };
import moduleOpsSchema from '../engine/contracts/module-ops.schema.json' with { type: 'json' };
import { BuildOpCatalog, OpFiles, OpSwitches } from '../engine/runtime/opCatalog.js';
import { loadOps } from '../engine/runtime/interpreter.mjs';
import { validateGameSchema } from '../engine/kernel/gameConfig.js';
import { LoadSwitches } from '../engine/core/switches/switches.js';
import { ModuleFolders } from '../tools/lib/gamePaths.mjs';
import { buildGame } from '../tools/build-game.mjs';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    fixture.repoRootFromTests,
);
const NAME = fixture.testName;
const OWNERS = ownersFile.owners;
const FOLDERS = ModuleFolders(
    ROOT,
    fixture.game,
);

function readJson(path)
{
    return JSON.parse(readFileSync(
        join(ROOT, path),
        fixture.fileEncoding,
    ));
}

function readOptional(path)
{
    return existsSync(join(ROOT, path))
        ? readJson(path)
        : undefined;
}

function manifestOf(folder)
{
    return readJson(join(
        folder.path,
        OpFiles.manifest,
    ));
}

// Module id to its ops file, for every module whose module.json names one.
function readModuleOps()
{
    const entries = FOLDERS.flatMap((folder) =>
    {
        const file = manifestOf(folder)[OpFiles.key];

        return file === undefined
            ? []
            : [[folder.id, readJson(join(folder.path, file))]];
    });

    return Object.fromEntries(entries);
}

function allSwitches(value)
{
    return Object.fromEntries(OpSwitches(OWNERS).map((entry) =>
    {
        return [entry.key, value];
    }));
}

function build(overrides)
{
    return BuildOpCatalog({
        legacy: legacyOps,
        owners: OWNERS,
        moduleOps: readModuleOps(),
        switches: allSwitches(fixture.switchValue.module),
        ...overrides,
    });
}

function legacyCount(moduleOps)
{
    return Object.values(moduleOps)
        .flatMap((file) =>
        {
            return Object.values(file.ops);
        })
        .filter((definition) =>
        {
            return definition.reference === fixture.legacyReference;
        })
        .length;
}

test(NAME.schemas, () =>
{
    for (const folder of FOLDERS)
    {
        const manifest = manifestOf(folder);
        validateGameSchema(
            manifest,
            moduleSchema,
        );
        const file = manifest[OpFiles.key];
        if (file !== undefined)
        {
            validateGameSchema(
                readJson(join(folder.path, file)),
                moduleOpsSchema,
            );
        }
    }
});

test(NAME.owners, () =>
{
    const moduleOps = readModuleOps();

    assert.deepEqual(
        Object.keys(OWNERS),
        Object.keys(legacyOps.ops),
    );
    for (const [op, module] of Object.entries(OWNERS))
    {
        assert.ok(
            Object.hasOwn(moduleOps[module]?.ops ?? {}, op),
            op,
        );
    }
});

test(NAME.sameCatalog, () =>
{
    const switched = loadOps({
        switches: allSwitches(fixture.switchValue.module),
        moduleFolders: FOLDERS,
        root: ROOT,
    });

    assert.notEqual(
        switched,
        legacyOps,
    );
    assert.equal(
        JSON.stringify(switched),
        JSON.stringify(loadOps()),
    );
});

test(NAME.legacyDefault, () =>
{
    assert.equal(
        build({ switches: allSwitches(fixture.switchValue.legacy) }),
        legacyOps,
    );
    assert.equal(
        build({ switches: {} }),
        legacyOps,
    );
});

test(NAME.offModule, () =>
{
    const profile = fixture.offProfile;
    const ops = build({
        modules: {
            [profile.on]: profile.onValue,
            [profile.off]: profile.offValue,
        },
    }).ops;

    for (const [op, module] of Object.entries(OWNERS))
    {
        assert.equal(
            Object.hasOwn(ops, op),
            module === profile.on,
            op,
        );
    }
});

test(NAME.newOp, () =>
{
    const added = fixture.newOp;
    const moduleOps = readModuleOps();
    moduleOps[added.module].ops[added.name] = added.definition;

    const ops = build({ moduleOps }).ops;

    assert.deepEqual(
        ops[added.name],
        added.definition,
    );
    assert.equal(
        Object.keys(ops).at(-1),
        added.name,
    );
});

test(NAME.foreignOp, () =>
{
    const foreign = fixture.foreignOp;
    const moduleOps = readModuleOps();
    moduleOps[foreign.module].ops[foreign.op] = legacyOps.ops[foreign.op];

    assert.throws(
        () =>
        {
            build({ moduleOps });
        },
        { message: new RegExp(fixture.errors.foreignOp) },
    );
});

test(NAME.missingOp, () =>
{
    const missing = fixture.missingOp;
    const moduleOps = readModuleOps();
    delete moduleOps[missing.module].ops[missing.op];

    assert.throws(
        () =>
        {
            build({ moduleOps });
        },
        { message: new RegExp(fixture.errors.missingOp) },
    );
});

test(NAME.noOwner, () =>
{
    const owners = { ...OWNERS };
    delete owners[fixture.unownedOp];

    assert.throws(
        () =>
        {
            build({ owners });
        },
        { message: new RegExp(fixture.errors.noOwner) },
    );
});

test(NAME.build, async () =>
{
    const switches = await LoadSwitches(
        fixture.game,
        fixture.environment,
        readOptional,
    );
    const legacy = buildGame({ game: fixture.game });
    const switched = buildGame({
        game: fixture.game,
        switches,
    });

    assert.equal(
        switched.summary.hash,
        legacy.summary.hash,
    );
});

test(NAME.ratchet, () =>
{
    assert.equal(
        legacyCount(readModuleOps()),
        fixture.legacyOpsCap,
    );
});
