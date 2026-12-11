import assert from 'node:assert/strict';
import test from 'node:test';
import fixture from './fixtures/player-source-inputs-runtime.json' with { type: 'json' };
import protocol from '../src/model/playerSourceContextProtocol.json' with { type: 'json' };
import { playerPlacementRules } from '../src/content/generated/playerPlacementRules.js';
import { playerFrameCalibration } from '../src/content/generated/playerFrameCalibration.js';
import { ReadPlayerSourceInputs } from '../src/ui/services/PlayerSourceInputs.js';

test(fixture.offlineTitle, async () =>
{
    for (const runtimeProtocol of fixture.offlineProtocols)
    {
        let requests = fixture.noRequests;
        const actual = await ReadPlayerSourceInputs({
            runtimeProtocol,
            runPath: fixture.sourceRunPath,
            fetchImpl: async () =>
            {
                requests++;
                throw Error(runtimeProtocol);
            },
        });
        assert.equal(requests, fixture.noRequests);
        assert.equal(actual.mode, protocol.modes.release);
        assert.deepEqual(actual.rules, structuredClone(playerPlacementRules));
        assert.deepEqual(actual.calibration, structuredClone(playerFrameCalibration));
        assert.ok(actual.revision);
    }
});

test(fixture.onlineTitle, async () =>
{
    for (const runtimeProtocol of fixture.onlineProtocols)
    {
        let requests = fixture.noRequests;
        const expected = {
            mode: protocol.modes.authoring,
            revision: fixture.revision,
            rules: structuredClone(playerPlacementRules),
            calibration: structuredClone(playerFrameCalibration),
            availability: structuredClone(playerPlacementRules.sourceAvailability),
        };
        assert.equal(expected.rules.sourceSelections.enabled, false);
        const actual = await ReadPlayerSourceInputs({
            runtimeProtocol,
            runPath: fixture.sourceRunPath,
            fetchImpl: async endpoint =>
            {
                requests++;
                assert.equal(endpoint, protocol.endpoint);
                return { ok: true, json: async () => expected };
            },
        });
        assert.equal(requests, fixture.oneRequest);
        assert.deepEqual(actual, expected);
    }
});

test(fixture.bundledTitle, async () =>
{
    for (const runtimeProtocol of fixture.onlineProtocols)
    {
        let requests = fixture.noRequests;
        const actual = await ReadPlayerSourceInputs({
            runtimeProtocol,
            runPath: fixture.bundledRunPath,
            fetchImpl: async () =>
            {
                requests++;
                throw Error(runtimeProtocol);
            },
        });
        assert.equal(requests, fixture.noRequests);
        assert.equal(actual.mode, protocol.modes.release);
        assert.deepEqual(actual.rules, structuredClone(playerPlacementRules));
        assert.deepEqual(actual.calibration, structuredClone(playerFrameCalibration));
    }
});
