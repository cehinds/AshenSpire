// The Core fight the contact-sequence tests play: one Wandering Soldier slashing three times.
// Every number and id it uses lives in tests/fixtures/combat-contact-sequence.json.
import assert from 'node:assert/strict';
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../../src/model/gameProfile.js';
import { createRunState } from '../../src/model/state.js';
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat as createRunCombatWithBenefits } from '../../src/engine/runCombat.js';
import { dispatch } from '../../src/engine/combat.js';
import { restoreCombatSnapshot, serializeCombatSnapshot } from '../../src/engine/combatSnapshot.js';
import { enemyMoveCarrier } from '../../src/engine/combatCardTactics.js';
import { withoutStanceBenefits } from '../legacyStanceRules.mjs';
import { primeAccuracyRolls } from '../accuracyFixture.mjs';
import fixture from '../fixtures/combat-contact-sequence.json' with { type: 'json' };
import { ReactionCarrierProfile } from './reaction-carriers.mjs';
import { Command, Persist, Select, WithCardCopies } from './combat-test-kit.mjs';

export const FIXTURE = fixture;

const { fight } = FIXTURE;

export const PROFILE = ReactionCarrierProfile(FIXTURE.profileAuthor);

// The pinned stance rules stand in for the rules this fight's numbers were written against.
function withPinnedStanceRules(registries)
{
    const { balance } = registries;
    return Object.freeze({
        ...registries,
        balance: {
            ...balance,
            stanceRules: {
                ...balance.stanceRules,
                ...FIXTURE.stanceRules,
            },
        },
    });
}

/**
 * The soldier's row with its first move set and the slash changed.
 * @param {object} row An enemy row.
 * @param {object} change Fields to set on the slash move.
 * @returns {object} The patched row, or the row itself for another enemy.
 */
export function PatchSoldier(row, change)
{
    if (row.id !== fight.enemy.id)
    {
        return row;
    }
    const slash = {
        ...row.moves[fight.enemy.moveId],
        ...change,
    };
    return {
        ...row,
        firstMove: fight.enemy.moveId,
        moves: {
            ...row.moves,
            [fight.enemy.moveId]: slash,
        },
    };
}

/**
 * Registries whose enemy rows are rewritten by patchRow.
 * @param {object} registries The registries to wrap.
 * @param {Function} patchRow Maps an enemy row to its replacement.
 * @returns {object} The wrapped registries.
 */
export function WithEnemyRows(registries, patchRow)
{
    const { enemies } = registries;
    return Object.freeze({
        ...registries,
        enemies: {
            ...enemies,
            has: id => enemies.has(id),
            get: id => patchRow(enemies.get(id)),
        },
    });
}

const profiledContent = WithCardCopies(
    applyGameProfileToContent(contentBundle, PROFILE),
    FIXTURE.cardCopies.profiled,
);
const profiled = bindGameProfileRegistries(createRegistries(profiledContent), PROFILE);

// The moves are compiled from shared sources, so the final registered move is altered here.
export const Registries = WithEnemyRows(
    withPinnedStanceRules(profiled),
    row => PatchSoldier(row, fight.enemy.slashChange),
);

function newCombat(registries, enemyIds)
{
    const run = createRunState({
        registries,
        classId: fight.classId,
        seed: fight.seed,
        profileMeta: structuredClone(fight.profileMeta),
    });
    const combat = createRunCombatWithBenefits({
        registries,
        run,
        rng: createRng(fight.seed),
        enemyIds,
    });
    return withoutStanceBenefits(combat);
}

function announceSlash(
    combat,
    registries,
    damage,
)
{
    const [enemy] = combat.enemies;
    const move = registries.enemies.get(enemy.enemyId).moves[fight.enemy.moveId];
    const carrier = enemyMoveCarrier(
        enemy,
        move,
        fight.enemy.moveId,
        combat,
    );
    enemy.intent = {
        kind: fight.enemy.intentKind,
        moveId: fight.enemy.moveId,
        damage,
        hits: fight.enemy.slashChange.hits,
        combatProfile: carrier.combatProfile,
    };
    enemy.actorIntentRevealed = true;
}

function resetEntities(combat)
{
    for (const entity of [combat.player, ...combat.enemies])
    {
        Object.assign(entity, structuredClone(fight.reset.values));
        for (const key of fight.reset.remove)
        {
            delete entity[key];
        }
    }
}

/**
 * A live fight: the soldier's slash deals `damage` per hit, plus optional trailing effects.
 * @param {object} options Damage per hit, trailing effects and the enemy ids.
 * @returns {object} The combat.
 */
export function LiveFight({
    damage = fight.enemy.slashChange.damage,
    effects = undefined,
    enemyIds = fight.enemyIds,
} = {})
{
    const plain = damage === fight.enemy.slashChange.damage && effects === undefined;
    const change = effects === undefined
        ? { damage }
        : {
            damage,
            effects,
        };
    const registries = plain
        ? Registries
        : WithEnemyRows(Registries, row => PatchSoldier(row, change));
    const combat = newCombat(registries, enemyIds);
    assert.equal(
        combat.enemies[0].maxStamina,
        fight.enemy.pool.maxStamina,
        FIXTURE.messages.pool,
    );
    Object.assign(combat.enemies[0], structuredClone(fight.enemy.pool));
    announceSlash(
        combat,
        registries,
        damage,
    );
    assert.equal(combat.enemies[0].intent.moveId, fight.enemy.moveId);
    resetEntities(combat);
    return combat;
}

/**
 * Sends one command template from the fixture and returns its outcome.
 * @param {object} combat The combat.
 * @param {object} template A command from the fixture's `commands`.
 * @param {object} overrides Fields to set on the command.
 * @returns {object} The dispatch outcome.
 */
export function Send(
    combat,
    template,
    overrides = {},
)
{
    return dispatch(combat, Command(template, overrides));
}

/**
 * Answers the pending reaction offer with an option id, or declines with none.
 * @param {object} combat The combat.
 * @param {?string} optionId The chosen option.
 * @returns {object} The dispatch outcome.
 */
export function Answer(combat, optionId = null)
{
    return Send(
        combat,
        FIXTURE.commands.chooseReaction,
        {
            offerId: combat.pendingReaction.id,
            optionId,
        },
    );
}

/**
 * The id of the n-th Counter card in the hand.
 * @param {number} index Which Counter.
 * @returns {string} Its instance id.
 */
export function CounterId(index)
{
    return fight.counters.idPrefix + index;
}

/**
 * Puts Counter cards in hand and funds them.
 * @param {object} combat The combat.
 */
export function GiveCounters(combat)
{
    const { counters } = fight;
    combat.piles.hand = Array.from(
        { length: counters.count },
        (unused, index) => ({
            instanceId: CounterId(index),
            cardId: counters.cardId,
            upgraded: false,
        }),
    );
    combat.player.energy = counters.energy;
}

/**
 * The offered option that plays the n-th Counter.
 * @param {object} combat The combat.
 * @param {number} index Which Counter.
 * @returns {object} The option.
 */
export function CounterOption(combat, index)
{
    return combat.pendingReaction.options.find(
        option => option.play.cardInstanceId === CounterId(index),
    );
}

/**
 * Pins the next accuracy rolls to landed hits.
 * @param {object} combat The combat.
 */
export function PrimeRolls(combat)
{
    primeAccuracyRolls(combat, { count: fight.rollCount });
}

/**
 * The saved form a reload reads.
 * @param {object} combat The combat.
 * @returns {object} Its snapshot after a JSON round trip.
 */
export function Snapshot(combat)
{
    return Persist(serializeCombatSnapshot(combat));
}

/**
 * A fight reloaded from a snapshot, with the source's own RNG position.
 * @param {object} combat The combat the snapshot came from.
 * @param {object} snapshot The saved fight.
 * @param {object} registries The registries to restore with.
 * @returns {object} The restored combat.
 */
export function RestoreFrom(
    combat,
    snapshot,
    registries = Registries,
)
{
    return restoreCombatSnapshot({
        registries,
        rng: createRng(combat.rng.seed, combat.rng.getCounters()),
        snapshot: Persist(snapshot),
    });
}

/**
 * The damage events that land on the player.
 * @param {object[]} rows Combat events.
 * @returns {object[]} The matching events.
 */
export function PlayerDamage(rows)
{
    return Select(rows, {
        type: FIXTURE.events.damage,
        targetId: FIXTURE.ids.player,
    });
}
