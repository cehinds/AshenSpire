// A Fight setup is checked in plain words and becomes the same game entry a ?shot=combat address makes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ApplyPlanToParams,
    EncounterOfSetup,
    FightSetupPlan,
    ParseFightSetupParam,
    ValidateFightSetup,
    ValidateStoredSetup,
} from '../src/dev/fightSetup.js';

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/fight-setup.json', import.meta.url), 'utf8'),
);
const known = fixture.known;

function sorted(params)
{
    return [...new URLSearchParams(params).entries()].sort(([first], [second]) =>
    {
        return first.localeCompare(second);
    });
}

test('a good setup has no problems', () =>
{
    assert.deepEqual(ValidateStoredSetup(fixture.matching.setup, known), []);
});

for (const refused of fixture.refused)
{
    test(`a setup is refused: ${refused.name}`, () =>
    {
        const problems = ValidateFightSetup(refused.setup, known);
        assert.ok(problems.length > 0, 'expected a problem');
        assert.ok(
            problems.some((problem) => problem.includes(refused.expect)),
            `${refused.expect} not in ${problems.join(' | ')}`,
        );
    });
}

test('a stored setup needs an id and a name', () =>
{
    const problems = ValidateStoredSetup({ enemies: [{ enemy: 'stitchedHound' }] }, known);
    assert.equal(problems.length, 2);
});

test('a setup makes the same game entry as the matching ?shot=combat address', () =>
{
    const plan = FightSetupPlan(fixture.matching.setup);
    const params = ApplyPlanToParams(new URLSearchParams(), plan);
    assert.deepEqual(sorted(params), sorted(fixture.matching.shotAddress));
    assert.deepEqual(plan.rows, fixture.matching.rows);
    assert.deepEqual(plan.enemyHp, fixture.matching.enemyHp);
});

test('an address that already names a pose keeps its own value', () =>
{
    const plan = FightSetupPlan(fixture.matching.setup);
    const params = ApplyPlanToParams(new URLSearchParams('shotSeed=MINE&shotClass=starseer'), plan);
    assert.equal(params.get('shotSeed'), 'MINE');
    assert.equal(params.get('shotClass'), 'starseer');
    assert.equal(params.get('shotEnemies'), 'stitchedHound,stitchedHound');
});

test('a random seed comes from the caller and a fixed one is kept', () =>
{
    const plan = FightSetupPlan(
        fixture.randomSetup,
        { randomSeed: () => fixture.randomSeed },
    );
    assert.equal(plan.params.shotSeed, fixture.randomSeed);
    const fixedPlan = FightSetupPlan(fixture.matching.setup, { randomSeed: () => 'unused' });
    assert.equal(fixedPlan.params.shotSeed, fixture.matching.setup.seed.value);
});

test('the parameter carries inline JSON or a saved id', () =>
{
    const inline = ParseFightSetupParam(JSON.stringify(fixture.matching.setup));
    assert.equal(inline.setup.id, fixture.matching.setup.id);
    const byId = ParseFightSetupParam('two_hounds', (id) => ({ id }));
    assert.equal(byId.setup.id, 'two_hounds');
    assert.ok(ParseFightSetupParam('missing').problem);
    assert.ok(ParseFightSetupParam('{not json').problem);
});

test('a setup saved as an encounter keeps its enemies, rows and own encounter block', () =>
{
    const setup = {
        ...fixture.matching.setup,
        encounter: { file: 'x.json', pool: 'normal', weight: 20 },
    };
    const encounter = EncounterOfSetup(setup, 'a_new_fight');
    assert.deepEqual(encounter, {
        id: 'a_new_fight',
        enemies: ['stitchedHound', 'stitchedHound'],
        rows: ['back', 'back'],
        pool: 'normal',
        weight: 20,
    });
});
