// tests/mg-studio-switches.test.mjs - Studio's switches and its one engine adapter.
// Every case is data in tests/fixtures/mg-studio-switches.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    readdirSync,
    readFileSync,
} from 'node:fs';
import {
    dirname,
    extname,
    join,
    relative,
    resolve,
    sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import cases from './fixtures/mg-studio-switches.json' with { type: 'json' };
import debug from '../tools/score-studio/studio/workspace/config/debug.json' with { type: 'json' };
import adapterConfig from '../tools/score-studio/engineAdapter.json' with { type: 'json' };
import schema from '../engine/contracts/switches.schema.json' with { type: 'json' };
import switchFiles from '../engine/core/switches/switchFiles.json' with { type: 'json' };
import {
    createRng,
    STREAM_NAMES,
} from '../src/engine/rng.js';
import {
    CreateRng,
    EngineCommandBus,
} from '../tools/score-studio/engineAdapter.js';
import { EventLog } from '../engine/commands/bus.mjs';
import commandsConfig from '../engine/commands/commandsConfig.json' with { type: 'json' };
import {
    MergeSettings,
    SetAppSettings,
    SettingsFileNames,
} from '../tools/score-studio/studio/workspace/settings/appSettings.js';
import {
    ActiveSwitchRows,
    LoadStudioSwitches,
    SetStudioSwitches,
    SwitchValue,
} from '../tools/score-studio/studio/workspace/settings/studioSwitches.js';
import { ValidateSwitches } from '../engine/core/switches/switches.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...cases.repoRootFromTests,
);
const { switches: switchConfig } = debug;
const ENGINE_IMPORT = new RegExp(cases.engineImport);

function readStudioJson(name)
{
    const path = join(
        ROOT,
        cases.studioRoot,
        name,
    );

    try
    {
        return JSON.parse(readFileSync(path, cases.fileEncoding));
    }
    catch
    {
        return {};
    }
}

function scriptFiles(folder)
{
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    {
        const path = join(
            folder,
            entry.name,
        );

        if (entry.isDirectory())
        {
            return cases.skipFolders.includes(entry.name)
                ? []
                : scriptFiles(path);
        }

        return cases.scriptExtensions.includes(extname(entry.name))
            ? [path]
            : [];
    });
}

function draws(rng)
{
    return Array.from({ length: cases.draws }, () =>
    {
        return rng.float(STREAM_NAMES[0]);
    });
}

test(cases.testName.legacyBeforeLoad, () =>
{
    SetStudioSwitches();
    const rows = ActiveSwitchRows();

    assert.equal(
        rows.length,
        Object.keys(schema.properties).length,
    );
    rows.forEach((row) =>
    {
        assert.equal(
            row.value,
            row.legacy,
            row.key,
        );
    });
});

test(cases.testName.loadBoth, async () =>
{
    const { loadCase } = cases;

    SetAppSettings({ [switchConfig.implementationsSetting]: loadCase.implementations });
    await LoadStudioSwitches(
        cases.environment,
        (path) =>
        {
            return loadCase.files[path];
        },
    );

    Object.entries(loadCase.expect).forEach(([key, value]) =>
    {
        assert.equal(
            SwitchValue(key),
            value,
            key,
        );
    });
    SetStudioSwitches();
    SetAppSettings({});
});

test(cases.testName.badImplementations, async () =>
{
    SetAppSettings({ [switchConfig.implementationsSetting]: cases.badImplementations });

    await assert.rejects(LoadStudioSwitches(
        cases.environment,
        () =>
        {
            return undefined;
        },
    ));
    SetAppSettings({});
});

test(cases.testName.shippedAppsettings, () =>
{
    switchFiles.environments.forEach((environment) =>
    {
        const [baseName, environmentName] = SettingsFileNames(environment);
        const merged = MergeSettings(
            readStudioJson(baseName),
            readStudioJson(environmentName),
        );

        ValidateSwitches(
            merged[switchConfig.implementationsSetting],
            switchConfig.scopes.studio,
        );
    });
});

test(cases.testName.routesLegacy, () =>
{
    schema.properties[adapterConfig.switch].enum.forEach((value) =>
    {
        SetStudioSwitches({
            [switchConfig.scopes.game]: { [adapterConfig.switch]: value },
            [switchConfig.scopes.studio]: {},
        });

        assert.deepEqual(
            draws(CreateRng(cases.seed)),
            draws(createRng(cases.seed)),
            value,
        );
    });
    SetStudioSwitches();
});

test(cases.testName.noRoute, () =>
{
    SetStudioSwitches(cases.unroutedState);

    assert.throws(() =>
    {
        CreateRng(cases.seed);
    });
    SetStudioSwitches();
});

test(cases.testName.onlyAdapter, () =>
{
    const importers = scriptFiles(join(ROOT, cases.studioRoot))
        .filter((path) =>
        {
            return ENGINE_IMPORT.test(readFileSync(path, cases.fileEncoding));
        })
        .map((path) =>
        {
            return relative(ROOT, path).split(sep).join(cases.pathSeparator);
        });

    assert.deepEqual(
        importers,
        [cases.adapterFile],
    );
});

test(cases.testName.busRoute, () =>
{
    SetStudioSwitches(cases.busState);

    const before = EventLog(EngineCommandBus()).length;
    const busDraws = draws(CreateRng(cases.seed));
    const log = EventLog(EngineCommandBus());
    const last = log.at(-1);

    SetStudioSwitches();
    assert.deepEqual(busDraws, draws(createRng(cases.seed)));
    assert.equal(log.length, before + 1);
    assert.equal(last.id, cases.busCommand);
    assert.equal(last.ok, true);
    assert.equal(last.paramsHash, commandsConfig.unhashedParams);
});
