// The headless host: a replay fixture, failing and invalid scripts, and the CLI.
// Run: node --test tests/headless-host.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cases from './fixtures/headless-host-cases.json' with { type: 'json' };
import config from '../engine/host/hostConfig.json' with { type: 'json' };
import { Main, ParseArguments } from '../engine/host/headless.mjs';
import { RunScript } from '../engine/host/headlessHost.js';

const NAMES = cases.testNames;
const REPO_ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...cases.repoRootFromTest,
);
const FIXTURE_PATH = join(
    REPO_ROOT,
    cases.fixture,
);
const FIXTURE = JSON.parse(readFileSync(
    FIXTURE_PATH,
    config.fileEncoding,
));

function withoutNote(entry)
{
    const { $note, ...script } = entry;

    return script;
}

function commandStepCount(script)
{
    return script.steps.filter((step) =>
    {
        return step.command;
    }).length;
}

function tempOutPath()
{
    const folder = mkdtempSync(join(
        tmpdir(),
        cases.tempPrefix,
    ));

    return join(
        folder,
        cases.outFile,
    );
}

test(NAMES.fixture, async () =>
{
    const result = await RunScript(
        cases.gameId,
        FIXTURE,
    );

    assert.deepEqual(result.failures, []);
    assert.equal(result.hash, FIXTURE.finalHash);
    assert.equal(result.events.length, commandStepCount(FIXTURE));
    assert.ok(result.events.every((event) =>
    {
        return event.ok;
    }));
});

test(NAMES.deterministic, async () =>
{
    const first = await RunScript(
        cases.gameId,
        FIXTURE,
    );
    const second = await RunScript(
        cases.gameId,
        FIXTURE,
    );

    assert.equal(first.hash, second.hash);
    assert.deepEqual(first.state, second.state);
});

test(NAMES.seedFlag, async () =>
{
    const reseeded = await RunScript(
        cases.gameId,
        FIXTURE,
        { seed: cases.otherSeed },
    );

    assert.deepEqual(reseeded.failures, []);
    assert.notEqual(reseeded.hash, FIXTURE.finalHash);
});

test(NAMES.failing, async () =>
{
    for (const entry of cases.failingScripts)
    {
        const result = await RunScript(
            cases.gameId,
            withoutNote(entry),
        );

        assert.equal(
            result.failures.length,
            1,
            entry.$note,
        );
        assert.ok(
            result.events.length <= commandStepCount(entry),
            entry.$note,
        );
        assert.equal(
            typeof result.hash,
            typeof FIXTURE.finalHash,
            entry.$note,
        );
    }
});

test(NAMES.invalid, async () =>
{
    for (const entry of cases.invalidScripts)
    {
        const result = await RunScript(
            cases.gameId,
            withoutNote(entry),
        );

        assert.equal(
            result.failures.length,
            1,
            entry.$note,
        );
        assert.deepEqual(
            result.events,
            [],
            entry.$note,
        );
        assert.equal(
            result.state,
            null,
            entry.$note,
        );
    }
});

test(NAMES.unknownGame, async () =>
{
    const script = {
        ...FIXTURE,
        game: cases.unknownGameId,
    };

    await assert.rejects(RunScript(
        cases.unknownGameId,
        script,
    ));
});

test(NAMES.cliOk, async () =>
{
    const outPath = tempOutPath();
    const exitCode = await Main([
        config.cli.run,
        cases.gameId,
        FIXTURE_PATH,
        config.cli.out,
        outPath,
    ]);
    const written = JSON.parse(readFileSync(
        outPath,
        config.fileEncoding,
    ));

    assert.equal(exitCode, config.exitCode.ok);
    assert.equal(written.hash, FIXTURE.finalHash);
});

test(NAMES.cliFail, async () =>
{
    const scriptPath = tempOutPath();
    const [failingEntry] = cases.failingScripts;

    writeFileSync(
        scriptPath,
        JSON.stringify(withoutNote(failingEntry)),
    );

    const exitCode = await Main([
        config.cli.run,
        cases.gameId,
        scriptPath,
        config.cli.out,
        tempOutPath(),
    ]);

    assert.equal(exitCode, config.exitCode.failure);
});

test(NAMES.cliUsage, () =>
{
    for (const words of cases.badCliWords)
    {
        assert.equal(ParseArguments(words), null);
    }
});
