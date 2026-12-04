// The starting-deck hook reads the deployed lists and leaves a stock build alone.
// Cases are data in tests/fixtures/deploy-overlay-cases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { studioDeploy } from '../src/content/generated/studioDeploy.js';
import { DeployedStartingCardIds } from '../src/model/loadout/deployedStartingDeck.js';

const cases = JSON.parse(
    readFileSync(new URL('./fixtures/deploy-overlay-cases.json', import.meta.url), 'utf8'),
);

test('a stock build deploys no starting deck for any class', () =>
{
    for (const classId of cases.startingDeck.classIds)
    {
        assert.deepEqual(DeployedStartingCardIds(classId), []);
    }
});

for (const sample of cases.startingDeck.samples)
{
    test(sample.label, () =>
    {
        const deployment = { ...studioDeploy, byTarget: sample.byTarget };
        assert.deepEqual(DeployedStartingCardIds(sample.classId, deployment), sample.expected);
    });
}
