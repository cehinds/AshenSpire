// The owner's three stance matchup bonuses, authored only as trigger parts (conditions, the
// modifier effect, apply status) on carriers: no matchup-specific engine code is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dispatch } from '../src/engine/combat.js';
import { setProfileStance } from '../src/engine/gameProfileCombat.js';
import { LoadFixture, PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/stance-matchup-rules.json', import.meta.url));
const fixture = LoadFixture(FIXTURE_PATH);
const FIRST = 0;
const NO_HAND = [];

function stacksOf(entity, statusId)
{
    return entity.statuses?.[statusId]?.stacks ?? FIRST;
}

function enterStance(combat, entity, maneuver)
{
    setProfileStance(combat, entity, {
        combatProfile: {
            ...fixture.stanceCarrier.combatProfile,
            maneuver,
        },
    });
}

function strikeAt(combat, cardId, row, index)
{
    const [enemy] = combat.enemies;
    enterStance(combat, enemy, row.enemyStance);
    enemy.block = row.enemyBlock ?? FIRST;
    const before = enemy.hp;
    PlayFixtureCard(combat, fixture, cardId, index);
    return before - enemy.hp;
}

for (const [name, row] of Object.entries({
    broken: fixture.brokenCase,
    held: fixture.heldCase,
    wrongStance: fixture.wrongStanceCase,
}))
{
    test(`Smash against Defend, guard ${name}: ${row.status} stacks ${row.stacks}`, () =>
    {
        const combat = StartFixtureFight(fixture, NO_HAND, row.relics);
        strikeAt(combat, fixture.smashId, row, FIRST);
        assert.equal(stacksOf(combat.enemies[FIRST], row.status), row.stacks);
    });
}

for (const [name, row] of Object.entries({
    againstSmash: fixture.successive,
    againstDefend: fixture.successiveElsewhere,
}))
{
    test(`Attack ${name}: each successive attack adds the authored steps`, () =>
    {
        const plain = StartFixtureFight(fixture, NO_HAND, []);
        const bonus = StartFixtureFight(fixture, NO_HAND, row.relics);
        row.extraPerPlay.forEach((extra, index) =>
        {
            const base = strikeAt(plain, fixture.attackId, row, index);
            const lifted = strikeAt(bonus, fixture.attackId, row, index);
            assert.equal(lifted - base, extra, `play ${index}`);
        });
    });
}

test('Defend against Attack, guard held: the attacker is weakened', () =>
{
    const row = fixture.heldHit;
    const combat = StartFixtureFight(fixture, NO_HAND, row.relics);
    for (let turn = FIRST; turn < row.turns; turn += 1)
    {
        enterStance(combat, combat.player, row.playerStance);
        combat.player.block = row.playerBlock;
        enterStance(combat, combat.enemies[FIRST], row.enemyStance);
        dispatch(combat, { type: fixture.commands.endTurn });
    }
    const applied = combat.eventLog.filter(event => event.type === fixture.statusEvent
        && event.targetId === combat.enemies[FIRST].id
        && event.status === row.status);
    assert.equal(applied.length > FIRST, true);
});
