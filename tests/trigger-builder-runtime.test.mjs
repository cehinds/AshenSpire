import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createCombat } from '../src/engine/combat.js';
import { fireOwnerHooks, emitEvent } from '../src/engine/triggers.js';
import { executeAction } from '../src/engine/actions.js';
import { CombatVisualPlans } from '../src/model/combatVisualBindings.js';
import { readFile } from 'node:fs/promises';
import { dispatch } from '../src/engine/combat.js';
import { ProjectEnemyContent } from '../src/model/enemyProjection.js';

const lifecycleCard = JSON.parse(await readFile(
    new URL('./fixtures/card-lifecycle-runtime.json', import.meta.url), 'utf8',
));

function combatFixture(phases = null, lifecycleIdentity = true, stanceHooks = null)
{
    const card = structuredClone(lifecycleCard);
    if (!lifecycleIdentity)
    {
        delete card.reactionIds;
    }
    const hooks = [
        {
            on: 'ownerTurnStart',
            reactionId: 'first-reaction',
            once: true,
            do: [
                { op: 'heal', target: 'self', amount: 1 },
                { op: 'block', target: 'self', amount: 2 },
            ],
        },
        {
            on: 'ownerTurnStart',
            reactionId: 'second-reaction',
            limitPerTurn: 1,
            do: [{ op: 'heal', target: 'self', amount: 2 }],
        },
    ];
    const bundle = {
        ...contentBundle,
        cards: [...contentBundle.cards, { ...contentBundle.cards[0], ...card }],
        tagging: [
            ...contentBundle.tagging,
            ...contentBundle.tagging.filter((row) => row.family === 'card'
                && row.objectId === 'defend').map((row) => ({
                ...row,
                objectId: lifecycleCard.id,
            })),
        ],
        statuses: contentBundle.statuses.map((status) => status.id === 'strength'
            ? { ...status, hooks }
            : status),
        enemies: contentBundle.enemies.map((enemy, index) => index === 0 && phases
            ? { ...enemy, phases }
            : enemy),
        stances: contentBundle.stances.map((stance, index) => index === 0 && stanceHooks
            ? { ...stance, hooks: stanceHooks }
            : stance),
    };
    const registries = createRegistries(bundle);
    const run = createRunState({ seed: 44, classId: 'herald', registries });
    const combat = createCombat({
        registries,
        rng: createRng(55),
        player: {
            classId: 'herald',
            attributes: run.attributes,
            maxHp: run.maxHp,
            hp: run.hp,
            maxMana: run.maxMana,
            mana: 0,
            energyMax: run.energyMax,
            drawPerTurn: run.drawPerTurn,
            deck: run.deck,
            relicIds: [],
            loadout: run.loadout,
        },
        enemyIds: [contentBundle.enemies[0].id],
    });
    combat.player.hp = Math.max(1, combat.player.maxHp - 10);
    combat.player.statuses.strength = { stacks: 1 };
    return combat;
}

test('real hooks execute ordered effects, retain reaction identity and respect existing gates', () =>
{
    const combat = combatFixture();
    const queued = [];
    combat.enqueue = (action) => queued.push(action);
    fireOwnerHooks(combat, combat.player, 'ownerTurnStart');
    assert.deepEqual(queued.map((action) => action.effect.op), ['heal', 'block', 'heal']);
    assert.deepEqual(queued.map((action) => action.meta.triggeredBy.reactionId), [
        'first-reaction', 'first-reaction', 'second-reaction',
    ]);
    const before = combat.eventLog.length;
    for (const action of queued)
    {
        combat._abilityAction = action;
        executeAction(combat, action);
    }
    delete combat._abilityAction;
    const healed = combat.eventLog.slice(before).filter((event) => event.type === 'healed');
    assert.equal(healed.length, 2);
    const registry = {
        combatVisualBindings: ['first-reaction', 'second-reaction'].map((reactionId, index) =>
        {
            return {
                id: reactionId,
                reactionId,
                on: 'healed',
                origin: { kind: 'status', id: 'strength' },
                visuals: [{ kind: index ? 'emberbolt' : 'starbolt', recipient: 'target' }],
            };
        }),
    };
    const stateBefore = JSON.stringify(combat.player);
    const rngBefore = combat.rng.getCounters();
    assert.deepEqual(healed.map((event) => CombatVisualPlans(event, registry)[0]?.kind), [
        'starbolt', 'emberbolt',
    ]);
    assert.equal(JSON.stringify(combat.player), stateBefore);
    assert.deepEqual(combat.rng.getCounters(), rngBefore);
    queued.length = 0;
    fireOwnerHooks(combat, combat.player, 'ownerTurnStart');
    assert.equal(queued.length, 0);
    combat.turn += 1;
    fireOwnerHooks(combat, combat.player, 'ownerTurnStart');
    assert.deepEqual(queued.map((action) => action.meta.triggeredBy.reactionId), [
        'second-reaction',
    ]);
});

test('lifecycle presentation IDs leave state, piles and RNG identical to prior behavior', () =>
{
    const fights = [combatFixture(null, false), combatFixture(null, true)];
    for (const combat of fights)
    {
        delete combat.player.statuses.strength;
        combat.piles.hand = [{ instanceId: 'fixture-parity-play', cardId: lifecycleCard.id }];
        dispatch(combat, { type: 'playCard', cardInstanceId: 'fixture-parity-play' });
        combat.piles.hand = [{ instanceId: 'fixture-parity-held', cardId: lifecycleCard.id }];
        dispatch(combat, { type: 'endTurn' });
    }
    assert.deepEqual(fights[0].player, fights[1].player);
    assert.deepEqual(fights[0].piles, fights[1].piles);
    assert.deepEqual(fights[0].rng.getCounters(), fights[1].rng.getCounters());
});

test('enemy phase outcome receipts carry the actual phase identity and enemy definition', () =>
{
    const combat = combatFixture([{
        reactionId: 'enemy-reaction',
        on: 'blockGained',
        once: true,
        do: [{ op: 'heal', target: 'self', amount: 1 }],
    }]);
    const enemy = combat.enemies[0];
    enemy.hp = Math.max(1, enemy.maxHp - 2);
    const queued = [];
    combat.enqueue = (action) => queued.push(action);
    emitEvent(combat, 'blockGained', { targetId: combat.player.id, amount: 1 });
    assert.equal(queued.length, 1);
    combat._abilityAction = queued[0];
    executeAction(combat, queued[0]);
    delete combat._abilityAction;
    const receipt = combat.eventLog.findLast((event) => event.type === 'healed');
    assert.equal(receipt.triggeredBy.kind, 'enemy');
    assert.equal(receipt.triggeredBy.id, enemy.enemyId);
    assert.equal(receipt.triggeredBy.reactionId, 'enemy-reaction');
    assert.equal(receipt.targetId, enemy.id);
});

test('profile projection mounts authored enemy reactions and preserves legacy threshold phases', () =>
{
    const first = contentBundle.enemies.find((enemy) => enemy.phases?.length)
        || contentBundle.enemies[0];
    const projected = { ...contentBundle, enemies: [structuredClone(first)] };
    const reaction = {
        reactionId: 'projected-reaction',
        on: 'blockGained',
        once: true,
        do: [{ op: 'heal', target: 'self', amount: 1 }],
    };
    ProjectEnemyContent(projected, {
        enemies: [{ id: first.id, phases: [reaction] }],
    }, contentBundle, structuredClone);
    assert.deepEqual(projected.enemies[0].phases, [...(first.phases || []), reaction]);
    assert.equal(contentBundle.enemies.some((enemy) => enemy.phases?.some((phase) =>
        phase.reactionId === reaction.reactionId)), false);
});

test('Played and End turn in hand retain existing queues and emit distinct lifecycle provenance', () =>
{
    const combat = combatFixture();
    delete combat.player.statuses.strength;
    combat.piles.hand = [{ instanceId: 'fixture-play', cardId: lifecycleCard.id }];
    const played = dispatch(combat, { type: 'playCard', cardInstanceId: 'fixture-play' });
    const outcomes = played.events.filter((event) => event.triggeredBy?.id === lifecycleCard.id);
    assert.deepEqual(outcomes.filter((event) => ['healed', 'blockGained'].includes(event.type))
        .map((event) => event.type), ['healed', 'blockGained']);
    assert.ok(outcomes.every((event) => event.triggeredBy.reactionId === 'fixture-played'));
    combat.player.hp = Math.max(1, combat.player.maxHp - 10);
    combat.piles.hand = [{ instanceId: 'fixture-held', cardId: lifecycleCard.id }];
    const ended = dispatch(combat, { type: 'endTurn' });
    const held = ended.events.filter((event) => event.type === 'healed'
        && event.triggeredBy?.reactionId === 'fixture-held');
    assert.equal(held.length, 1);
    assert.equal(held[0].cardId, lifecycleCard.id);
    assert.equal(held[0].triggeredBy.kind, 'card');
});

test('class stance entry mounts its canonical hooks with actual stance reaction provenance', () =>
{
    const hooks = [{
        on: 'ownerTurnStart',
        reactionId: 'class-stance-reaction',
        once: true,
        do: [{ op: 'heal', target: 'self', amount: 1 }],
    }];
    const combat = combatFixture(null, true, hooks);
    delete combat.player.statuses.strength;
    const queued = [];
    combat.enqueue = (action) => queued.push(action);
    const stance = contentBundle.stances[0].id;
    executeAction(combat, {
        effect: { op: 'enterStance', stance },
        source: combat.player,
        owner: combat.player,
        target: combat.player,
        meta: {},
    });
    assert.equal(combat.player.stanceId, stance);
    queued.length = 0;
    fireOwnerHooks(combat, combat.player, 'ownerTurnStart');
    assert.equal(queued.length, 1);
    combat._abilityAction = queued[0];
    executeAction(combat, queued[0]);
    delete combat._abilityAction;
    const receipt = combat.eventLog.findLast((event) => event.type === 'healed');
    assert.equal(receipt.triggeredBy.kind, 'stance');
    assert.equal(receipt.triggeredBy.id, stance);
    assert.equal(receipt.triggeredBy.reactionId, hooks[0].reactionId);
});
