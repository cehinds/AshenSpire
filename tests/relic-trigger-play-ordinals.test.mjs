// Relic trigger gates read the play's ordinals from the cardPlayed event, which is emitted after
// the play counters move. Scenarios live in tests/fixtures/relic-trigger-play-ordinals.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/relic-trigger-play-ordinals.json' with { type: 'json' };
import { RunRelicOrdinalScenario } from './helpers/relic-trigger-harness.mjs';

const { labels } = fixture;

for (const scenario of fixture.scenarios)
{
    test(scenario.name, () =>
    {
        const fired = RunRelicOrdinalScenario(fixture, scenario);
        assert.deepEqual(fired, scenario.fired, scenario.plays.join(labels.titleJoin));
    });
}
