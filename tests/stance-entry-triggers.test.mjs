// A stance entry's triggers are live while a fighter holds the stance, for the player and for
// enemies: Smash vulnerable on a guard break, Defend weaken on a held guard, Attack chain damage.
// Triggers, cards and numbers come from tests/fixtures/stance-entry-triggers.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRng } from '../src/engine/rng.js';
import { dispatch } from '../src/engine/combat.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import { StanceListEngineKeys } from '../src/model/stanceList.js';
import { createRunState } from '../src/model/state.js';
import { CardRef } from './combatRulesHarness.mjs';
import { createRunCombat } from './withoutWeaknesses.mjs';
import fixture from './fixtures/stance-entry-triggers.json' with { type: 'json' };
import defaults from '../games/ashenspire/modules/stances/defaults.json' with { type: 'json' };

const { enemy: enemySpec, blocks } = fixture;
const stanceIds = Object.fromEntries(
    Object.entries(fixture.stanceSlots).map(([role, slot]) => [role, defaults.triangle.stances[slot].id]),
);
const roleOfStance = Object.fromEntries(Object.entries(stanceIds).map(([role, id]) => [id, role]));

function cardOf(spec)
{
    const template = fixture.cardTemplate;
    const effects = spec.damage
        ? [{ ...fixture.effects.damage, amount: spec.damage }]
        : [{ ...fixture.effects.block, amount: spec.block }];
    const tags = [
        ...template.baseTags,
        `${template.tagPrefix}${stanceIds[spec.role]}`,
        `${template.classificationPrefix}${spec.type}`,
    ];
    const { baseTags, tagPrefix, classificationPrefix, tagFamily, ...fields } = template;
    return {
        ...fields,
        id: spec.id,
        name: spec.id,
        type: spec.type,
        effects,
        tags,
    };
}

function tagRows(card)
{
    return card.tags.map(tagId => (
        {
            family: fixture.cardTemplate.tagFamily,
            scope: '',
            objectId: card.id,
            tagId,
        }
    ));
}

function stanceEntries(withTriggers)
{
    return defaults.triangle.stances.map(entry => (
        withTriggers && fixture.stanceTriggers[roleOfStance[entry.id]]
            ? { ...entry, triggers: structuredClone(fixture.stanceTriggers[roleOfStance[entry.id]]) }
            : entry
    ));
}

function profileOf(withTriggers)
{
    const stances = stanceEntries(withTriggers);
    return resolveGameProfile({
        formatVersion: fixture.profile.formatVersion,
        core: fixture.profile.core,
        modules: {
            stances: {
                ruleset: fixture.profile.ruleset,
                builtInBenefits: fixture.profile.builtInBenefits,
                triangle: {
                    ...structuredClone(defaults.triangle),
                    stances,
                    ...StanceListEngineKeys(stances),
                },
            },
        },
    });
}

// The enemy's move carries no maneuver of its own; its source card names Smash.
function cardSourcedEnemies()
{
    const sourceId = fixture.cards[fixture.cardSourcedMove.cardRole].id;
    return contentBundle.enemies.map(enemy => (
        enemy.id === enemySpec.id
            ? { ...enemy, moveSources: { [enemySpec.move]: { cardId: sourceId } } }
            : enemy
    ));
}

function movesCarryNoManeuver(row)
{
    return row.scope === enemySpec.id
        && row.objectId === enemySpec.move
        && row.tagId === enemySpec.maneuverTag;
}

function bundleOf(smashMove, cardSourced)
{
    const cards = Object.values(fixture.cards).map(cardOf);
    return {
        ...contentBundle,
        enemies: cardSourced
            ? cardSourcedEnemies()
            : contentBundle.enemies,
        cards: [...contentBundle.cards, ...cards],
        tagging: [
            ...contentBundle.tagging.filter(row => !(cardSourced && movesCarryNoManeuver(row))).map(row => (
                smashMove
                    && row.scope === enemySpec.id
                    && row.objectId === enemySpec.move
                    && row.tagId === enemySpec.maneuverTag
                    ? { ...row, tagId: enemySpec.smashTag }
                    : row
            )),
            ...cards.flatMap(tagRows),
        ],
    };
}

function stanceOf(maneuver)
{
    return { maneuver, ...fixture.stance };
}

/** A fight against the fixture enemy; `withTriggers` false is the same fight with bare entries. */
function startFight({ withTriggers = true, smashMove = false, cardSourced = false } = {})
{
    const profile = profileOf(withTriggers);
    const registries = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(bundleOf(smashMove, cardSourced), profile)),
        profile,
    );
    const run = createRunState({
        registries,
        classId: fixture.player.classId,
        seed: fixture.player.seed,
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(fixture.player.seed),
        enemyIds: [enemySpec.id],
    });
    const [enemy] = combat.enemies;
    enemy.hp = enemySpec.hp;
    enemy.maxHp = enemySpec.hp;
    combat.player.hp = fixture.playerHp;
    combat.player.maxHp = fixture.playerHp;
    return {
        combat,
        enemy,
    };
}

function playCard(combat, enemy, key, index)
{
    const reference = CardRef(fixture.cards[key].id, `${fixture.instancePrefix}${index}`);
    combat.piles.hand.push(reference);
    const aimed = fixture.cards[key].damage
        ? { targetId: enemy.id }
        : {};
    dispatch(combat, {
        type: fixture.commands.play,
        cardInstanceId: reference.instanceId,
        ...aimed,
    });
}

/** The enemy plays `moves` this turn, in order, from the stance it telegraphed. */
function enemyTurn(combat, enemy, stance, moves = [enemySpec.move])
{
    const [first, ...rest] = moves;
    if (stance)
    {
        enemy.combatStance = stanceOf(stance);
    }
    enemy.intent = { ...enemy.intent, moveId: first };
    enemy.plannedMoves = rest.map(moveId => ({ moveId }));
    enemy.planDue = rest.length > 0;
    enemy.maxStamina = enemySpec.pool;
    enemy.stamina = enemySpec.pool;
    enemy.fixCoreStaminaRemaining = enemySpec.pool;
    dispatch(combat, { type: fixture.commands.endTurn });
}

function triggeredStatuses(combat, stance, status)
{
    return combat.eventLog.filter(event => event.type === fixture.events.status
        && event.status === status
        && event.triggeredBy?.kind === fixture.origin.kind
        && event.triggeredBy?.id === stance);
}

function hitsBy(combat, sourceId)
{
    return combat.eventLog
        .filter(event => event.type === fixture.events.damage && event.sourceId === sourceId)
        .map(event => event.amount);
}

test(fixture.titles.playerSmashBreaks, () =>
{
    const { combat, enemy } = startFight();
    enemy.block = blocks.breaker;
    playCard(combat, enemy, stanceIds.smash, 0);
    const applied = triggeredStatuses(combat, stanceIds.smash, fixture.statuses.vulnerable);
    assert.equal(applied.length, 1);
    assert.equal(applied[0].targetId, enemy.id);
});

test(fixture.titles.playerSmashHeld, () =>
{
    const { combat, enemy } = startFight();
    enemy.block = blocks.wall;
    playCard(combat, enemy, stanceIds.smash, 0);
    assert.equal(triggeredStatuses(combat, stanceIds.smash, fixture.statuses.vulnerable).length, 0);
});

test(fixture.titles.enemySmashBreaks, () =>
{
    const { combat, enemy } = startFight({ smashMove: true });
    combat.player.block = blocks.thin;
    enemyTurn(combat, enemy, stanceIds.smash);
    const applied = triggeredStatuses(combat, stanceIds.smash, fixture.statuses.vulnerable);
    assert.equal(applied.length, 1);
    assert.equal(applied[0].targetId, combat.player.id);
});

test(fixture.titles.enemySmashHeld, () =>
{
    const { combat, enemy } = startFight({ smashMove: true });
    combat.player.block = blocks.wall;
    enemyTurn(combat, enemy, stanceIds.smash);
    assert.equal(triggeredStatuses(combat, stanceIds.smash, fixture.statuses.vulnerable).length, 0);
});

test(fixture.titles.playerDefendHeld, () =>
{
    const { combat, enemy } = startFight();
    combat.player.combatStance = stanceOf(stanceIds.guard);
    combat.player.block = blocks.wall;
    enemyTurn(combat, enemy, stanceIds.attack);
    const applied = triggeredStatuses(combat, stanceIds.guard, fixture.statuses.weak);
    assert.equal(applied.length, 1);
    assert.equal(applied[0].targetId, enemy.id);
});

test(fixture.titles.playerDefendBroken, () =>
{
    const { combat, enemy } = startFight();
    combat.player.combatStance = stanceOf(stanceIds.guard);
    combat.player.block = blocks.thin;
    enemyTurn(combat, enemy, stanceIds.attack);
    assert.equal(triggeredStatuses(combat, stanceIds.guard, fixture.statuses.weak).length, 0);
});

test(fixture.titles.enemyDefendHeld, () =>
{
    const { combat, enemy } = startFight();
    enemy.combatStance = stanceOf(stanceIds.guard);
    enemy.block = blocks.wall;
    playCard(combat, enemy, stanceIds.attack, 0);
    const applied = triggeredStatuses(combat, stanceIds.guard, fixture.statuses.weak);
    assert.equal(applied.length, 1);
    assert.equal(applied[0].targetId, combat.player.id);
});

test(fixture.titles.enemyDefendBroken, () =>
{
    const { combat, enemy } = startFight();
    enemy.combatStance = stanceOf(stanceIds.guard);
    enemy.block = blocks.thin;
    playCard(combat, enemy, stanceIds.attack, 0);
    assert.equal(triggeredStatuses(combat, stanceIds.guard, fixture.statuses.weak).length, 0);
});

function playerChain(plays, withTriggers)
{
    const { combat, enemy } = startFight({ withTriggers });
    plays.forEach((key, index) => playCard(combat, enemy, key, index));
    return hitsBy(combat, combat.player.id);
}

function bonusesOf(withTriggers, without)
{
    return withTriggers.map((amount, index) => amount - without[index]);
}

test(fixture.titles.playerChain, () =>
{
    const plays = fixture.chainBonuses.map(() => stanceIds.attack);
    const bonuses = bonusesOf(playerChain(plays, true), playerChain(plays, false));
    assert.deepEqual(bonuses, fixture.chainBonuses);
});

test(fixture.titles.playerChainReset, () =>
{
    const { plays, bonuses } = fixture.brokenChain;
    const withTriggers = playerChain(plays, true);
    const without = playerChain(plays, false);
    assert.deepEqual(bonusesOf(withTriggers, without), bonuses);
});

function enemyChain(moves, withTriggers)
{
    const { combat, enemy } = startFight({ withTriggers });
    enemyTurn(combat, enemy, stanceIds.attack, moves);
    return hitsBy(combat, enemy.id);
}

test(fixture.titles.enemyChain, () =>
{
    const moves = fixture.chainBonuses.map(() => enemySpec.move);
    const bonuses = bonusesOf(enemyChain(moves, true), enemyChain(moves, false));
    assert.deepEqual(bonuses, fixture.chainBonuses);
});

test(fixture.titles.enemyChainReset, () =>
{
    const moves = [enemySpec.move, enemySpec.guardMove, enemySpec.move];
    const withTriggers = enemyChain(moves, true);
    const without = enemyChain(moves, false);
    assert.deepEqual(bonusesOf(withTriggers, without), fixture.brokenChain.bonuses);
});

test(fixture.titles.enemyCardSmash, () =>
{
    const { combat, enemy } = startFight({ cardSourced: true });
    combat.player.block = blocks.thin;
    enemyTurn(combat, enemy, null);
    const applied = triggeredStatuses(combat, stanceIds.smash, fixture.statuses.vulnerable);
    assert.equal(applied.length, 1);
});

test(fixture.titles.enemyCardSmashTarget, () =>
{
    const { combat, enemy } = startFight({ cardSourced: true });
    combat.player.block = blocks.thin;
    enemyTurn(combat, enemy, null);
    const [applied] = triggeredStatuses(combat, stanceIds.smash, fixture.statuses.vulnerable);
    assert.equal(applied.targetId, combat.player.id);
    assert.notEqual(applied.targetId, enemy.id);
});
