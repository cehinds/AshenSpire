import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/guard-outcome.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const FIRST = 0;

function stacksOf(entity, statusId)
{
    return entity.statuses?.[statusId]?.stacks ?? FIRST;
}

for (const scenario of fixture.scenarios)
{
    test(scenario.name, () =>
    {
        const combat = StartFixtureFight(fixture, [scenario.watchId]);
        const [enemy] = combat.enemies;
        enemy.block = scenario.enemyBlock;
        PlayFixtureCard(combat, fixture, fixture.strikeId, FIRST);
        assert.equal(stacksOf(enemy, scenario.status), scenario.expectStacks);
    });
}
