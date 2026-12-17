import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { fireOwnerHooks } from '../src/engine/triggers.js';
import { executeAction } from '../src/engine/actions.js';
import { chooseAbilityDiscard } from '../src/engine/abilityRiders.js';
import { chooseZoneCards } from '../src/engine/cardZones.js';
import { foundationTransaction } from '../src/engine/combatRules.js';
import { DefaultAttributeIds } from '../src/model/attributeIds.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/card-triggers.json', import.meta.url)));
const CARD_TAG_FAMILY = 'card';
const BLOCK_PER_TRIGGER = 3;
const MOVER_BLOCK = 1;
const ENEMY_IDS = ['wanderingSoldier'];

function withFixture(overrides = {})
{
    const tagRows = fixture.cards.flatMap(card => fixture.tags.map(tagId => (
        {
            family: CARD_TAG_FAMILY,
            scope: '',
            objectId: card.id,
            tagId,
        }
    )));
    const cards = [
        ...contentBundle.cards,
        ...fixture.cards,
    ];
    const tagging = [
        ...contentBundle.tagging,
        ...tagRows,
    ];
    return createRegistries({
        ...contentBundle,
        cards,
        tagging,
        ...overrides,
    });
}

function ref(cardId, index)
{
    return {
        instanceId: `${cardId}#${index}`,
        cardId,
        upgraded: false,
    };
}

function startFight(registries, handIds)
{
    const deck = Array.from({ length: 10 }, (_, index) => ref(fixture.playerId, `deck${index}`));
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(9),
        enemyIds: ENEMY_IDS,
        player: {
            classId: 'reaver',
            hp: 500,
            maxHp: 500,
            maxStamina: 50,
            stamina: 40,
            maxMana: 50,
            mana: 40,
            energyMax: 50,
            drawPerTurn: 5,
            deck,
        },
    });
    combat.piles.hand = handIds.map((cardId, index) => ref(cardId, index));
    combat.player.block = 0;
    return combat;
}

function playMover(combat)
{
    const mover = ref(fixture.playerId, `play${combat.eventLog.length}`);
    combat.piles.hand.push(mover);
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: mover.instanceId,
    });
}

test('a card in hand fires its trigger on a real event', () =>
{
    const combat = startFight(withFixture(), [fixture.watchId]);
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK + BLOCK_PER_TRIGGER);
});

test('a card with no triggers changes nothing', () =>
{
    const combat = startFight(withFixture(), ['fixture.trigger.plain']);
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK);
});

test('once fires one time per card instance per combat', () =>
{
    const combat = startFight(withFixture(), ['fixture.trigger.once']);
    playMover(combat);
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK * 2 + BLOCK_PER_TRIGGER);
});

test('limitPerTurn caps fires within a turn', () =>
{
    const combat = startFight(withFixture(), ['fixture.trigger.limit']);
    playMover(combat);
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK * 2 + BLOCK_PER_TRIGGER);
    combat.turn += 1;
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK * 3 + BLOCK_PER_TRIGGER * 2);
});

test('limitPerCombat caps fires numerically across turns', () =>
{
    const multiCard = {
        ...fixture.cards.find(card => card.id === fixture.watchId),
        id: 'fixture.trigger.combat3',
        triggers: [
            {
                on: 'cardPlayed',
                limitPerCombat: 3,
                do: [{ op: 'block', target: 'self', amount: BLOCK_PER_TRIGGER }],
            },
        ],
    };
    const registries = withFixture({
        cards: [...contentBundle.cards, ...fixture.cards, multiCard],
    });
    const combat = startFight(registries, ['fixture.trigger.combat3']);
    playMover(combat);
    playMover(combat);
    combat.turn += 1;
    playMover(combat);
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK * 4 + BLOCK_PER_TRIGGER * 3);
});

test('limitPerTurn and limitPerCombat enforce both caps together', () =>
{
    const combinedCard = {
        ...fixture.cards.find(card => card.id === fixture.watchId),
        id: 'fixture.trigger.turn1combat2',
        triggers: [
            {
                on: 'cardPlayed',
                limitPerTurn: 1,
                limitPerCombat: 2,
                do: [{ op: 'block', target: 'self', amount: BLOCK_PER_TRIGGER }],
            },
        ],
    };
    const registries = withFixture({
        cards: [...contentBundle.cards, ...fixture.cards, combinedCard],
    });
    const combat = startFight(registries, ['fixture.trigger.turn1combat2']);
    playMover(combat);
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK * 2 + BLOCK_PER_TRIGGER);
    combat.turn += 1;
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK * 3 + BLOCK_PER_TRIGGER * 2);
    combat.turn += 1;
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK * 4 + BLOCK_PER_TRIGGER * 2);
});

test('a multi-effect trigger runs changeAttribute and draw together', () =>
{
    const attrId = DefaultAttributeIds()[0];
    const multiEffectCard = {
        ...fixture.cards.find(card => card.id === fixture.watchId),
        id: 'fixture.trigger.attrAndDraw',
        triggers: [
            {
                on: 'cardPlayed',
                limitPerCombat: 2,
                do: [
                    { op: 'changeAttribute', target: 'self', attribute: attrId, amount: 2 },
                    { op: 'draw', amount: 1 },
                ],
            },
        ],
    };
    const registries = withFixture({
        cards: [...contentBundle.cards, ...fixture.cards, multiEffectCard],
    });
    const combat = startFight(registries, ['fixture.trigger.attrAndDraw']);
    combat.player.attributes = { [attrId]: 10 };
    const startAttr = combat.player.attributes[attrId];
    const startHand = combat.piles.hand.length;
    playMover(combat);
    assert.equal(combat.player.attributes[attrId], startAttr + 2);
    assert.equal(combat.piles.hand.length, startHand + 1);
});

test('WatchSnapshot and WatchGroups track live card trigger fire counters and remaining uses', async () =>
{
    const { WatchSnapshot } = await import('../src/dev/studioDebugWatch.js');
    const { WatchGroups } = await import('../tools/score-studio/studio/playDebug/watchTree.js');
    const trackedCard = {
        ...fixture.cards.find(card => card.id === fixture.watchId),
        id: 'fixture.trigger.watchCounter',
        name: 'Counter Watch',
        triggers: [
            {
                on: 'cardPlayed',
                limitPerCombat: 2,
                do: [{ op: 'block', target: 'self', amount: BLOCK_PER_TRIGGER }],
            },
        ],
    };
    const registries = withFixture({
        cards: [...contentBundle.cards, ...fixture.cards, trackedCard],
    });
    const combat = startFight(registries, ['fixture.trigger.watchCounter']);
    const before = WatchSnapshot(combat);
    assert.equal(before.triggers.length, 1);
    assert.equal(before.triggers[0].fires, 0);
    assert.equal(before.triggers[0].remainingCombat, 2);
    playMover(combat);
    const afterOne = WatchSnapshot(combat);
    assert.equal(afterOne.triggers[0].fires, 1);
    assert.equal(afterOne.triggers[0].remainingCombat, 1);
    const groups = WatchGroups(afterOne);
    const triggerGroup = groups.find(group => group.id === 'triggers');
    assert.ok(triggerGroup, 'WatchGroups includes Card Triggers group');
    assert.match(triggerGroup.rows[0].text, /1\/2 combat \(1 left\)/);
});

test('a trigger with no limit fires on every event', () =>
{
    const combat = startFight(withFixture(), [fixture.watchId]);
    playMover(combat);
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK * 2 + BLOCK_PER_TRIGGER * 2);
});

test('a card stops firing when it leaves the hand', () =>
{
    const combat = startFight(withFixture(), [fixture.watchId]);
    combat.piles.discard.push(...combat.piles.hand.splice(0));
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK);
});

test('cardTriggers.enabled false silences card triggers', () =>
{
    const registries = withFixture();
    const combatRules = registries.balance.combatRules;
    const silenced = {
        ...combatRules,
        cardTriggers: {
            ...combatRules.cardTriggers,
            enabled: false,
        },
    };
    const combat = startFight(registries, [fixture.watchId]);
    combat.registries = {
        ...registries,
        balance: {
            ...registries.balance,
            combatRules: silenced,
        },
    };
    playMover(combat);
    assert.equal(combat.player.block, MOVER_BLOCK);
});

const SEAT_A = 'seatA';
const SEAT_B = 'seatB';
const OWNER_TURN_START = 'ownerTurnStart';

function emptyPiles(hand)
{
    return {
        draw: [],
        hand,
        discard: [],
        exhaust: [],
    };
}

// Two seats in one combat: the solo combat's player is seat A, a copy of it seat B.
function startCoop(handA, handB)
{
    const combat = startFight(withFixture(), handA);
    const seatB = structuredClone(combat.player);
    const seats = [
        [SEAT_A, combat.player, combat.piles],
        [SEAT_B, seatB, emptyPiles(handB.map((cardId, index) => ref(cardId, `b${index}`)))],
    ];
    combat.players = new Map(seats.map(([id, entity, piles]) => [id, { id, entity, piles }]));
    combat.playerIdForEntity = entity => seats.find(seat => seat[1] === entity)?.[0] ?? null;
    combat.playerKey = SEAT_A;
    return {
        combat,
        seatB,
    };
}

function queuedFor(combat, entity)
{
    return combat.queue.filter(action => action.owner === entity);
}

test('co-op: a card in another seat hand fires for that seat', () =>
{
    const { combat, seatB } = startCoop([], [fixture.watchId]);
    combat.queue.length = 0;
    combat.emit('cardPlayed', {});
    assert.equal(queuedFor(combat, seatB).length, 1);
    assert.ok(combat.triggerState.has(`card:${SEAT_B}:${fixture.watchId}#b0:0`));
});

test('co-op: each seat fires its own cards and a gate is per seat', () =>
{
    const { combat, seatB } = startCoop(['fixture.trigger.once'], ['fixture.trigger.once']);
    combat.queue.length = 0;
    combat.emit('cardPlayed', {});
    combat.emit('cardPlayed', {});
    assert.equal(queuedFor(combat, seatB).length, 1);
    assert.equal(queuedFor(combat, combat.player).length, 1);
});

test('ownerTurnStart fires a card trigger for its own seat only', () =>
{
    const combat = startFight(withFixture(), ['fixture.trigger.turnStart']);
    combat.queue.length = 0;
    fireOwnerHooks(combat, combat.enemies[0], OWNER_TURN_START);
    assert.equal(combat.queue.length, 0);
    fireOwnerHooks(combat, combat.player, OWNER_TURN_START);
    assert.equal(queuedFor(combat, combat.player).length, 1);
});

function drain(combat)
{
    foundationTransaction(combat, (candidate) =>
    {
        while (candidate.queue.length)
        {
            executeAction(candidate, candidate.queue.shift());
        }
    });
}

test('co-op: a seat card discard trigger empties that seat hand, never the active seat hand', () =>
{
    const { combat, seatB } = startCoop(
        [fixture.playerId, fixture.playerId],
        ['fixture.trigger.discard', fixture.playerId, fixture.playerId],
    );
    const seatAHand = combat.piles.hand.map(card => card.instanceId);
    const seatBHandSize = combat.players.get(SEAT_B).piles.hand.length;
    combat.queue.length = 0;
    combat.emit('cardPlayed', {});
    assert.equal(queuedFor(combat, seatB).length, 1);
    drain(combat);
    assert.deepEqual(combat.players.get(SEAT_A).piles.hand.map(card => card.instanceId), seatAHand);
    assert.equal(combat.players.get(SEAT_B).piles.hand.length, seatBHandSize - 1);
    assert.equal(combat.players.get(SEAT_B).piles.discard.length, 1);
});

const PENDING_PLAY = {
    instance: { cardId: 'fixture.trigger.mover' },
};

function startChoice(cardId)
{
    const { combat, seatB } = startCoop(
        [fixture.playerId, fixture.playerId],
        [cardId, fixture.playerId, fixture.playerId],
    );
    combat.pendingAbilityPlay = PENDING_PLAY;
    combat.queue.length = 0;
    combat.emit('cardPlayed', {});
    drain(combat);
    return {
        combat,
        seatB,
        handA: combat.players.get(SEAT_A).piles.hand.map(card => card.instanceId),
        handB: () => combat.players.get(SEAT_B).piles.hand,
    };
}

function choose(combat, chooser, ids)
{
    foundationTransaction(combat, candidate => chooser(candidate, ids));
}

test('co-op: a chosen discard asked by seat B resolves against seat B hand', () =>
{
    const { combat, handA, handB } = startChoice('fixture.trigger.discardChoose');
    assert.equal(combat.pendingAbilityDiscard.playerId, SEAT_B);
    assert.throws(() => choose(combat, chooseAbilityDiscard, [handA[0]]), 'seat A cards are refused');
    const picked = handB()[1].instanceId;
    choose(combat, chooseAbilityDiscard, [picked]);
    assert.equal(combat.pendingAbilityDiscard, undefined, 'the choice is answered, no soft-lock');
    assert.ok(!handB().some(card => card.instanceId === picked));
    assert.deepEqual(combat.players.get(SEAT_A).piles.hand.map(card => card.instanceId), handA);
});

test('co-op: a chosen card move asked by seat B resolves against seat B hand', () =>
{
    const { combat, handA, handB } = startChoice('fixture.trigger.moveChoose');
    assert.equal(combat.pendingCardChoice.playerId, SEAT_B);
    assert.throws(() => choose(combat, chooseZoneCards, [handA[0]]), 'seat A cards are refused');
    const picked = handB()[1].instanceId;
    choose(combat, chooseZoneCards, [picked]);
    assert.equal(combat.pendingCardChoice, undefined, 'the choice is answered, no soft-lock');
    assert.ok(!handB().some(card => card.instanceId === picked));
    assert.deepEqual(combat.players.get(SEAT_A).piles.hand.map(card => card.instanceId), handA);
});

const STANCE_PLACEHOLDER = '__STANCE__';
const ENERGY_GAIN = 2;

// Seat A plays a card; seat B's trigger fires and runs through the real queue.
function playAsSeatA(cardId)
{
    const registries = withFixture();
    const { combat, seatB } = startCoopWith(registries, [], [cardId]);
    const stance = registries.stances.all()[0].id;
    combat.queue.length = 0;
    return {
        combat,
        seatB,
        stance,
        playerA: combat.player,
    };
}

function startCoopWith(registries, handA, handB)
{
    const combat = startFight(registries, handA);
    const seatB = structuredClone(combat.player);
    const seats = [
        [SEAT_A, combat.player, combat.piles],
        [SEAT_B, seatB, emptyPiles(handB.map((cardId, index) => ref(cardId, `b${index}`)))],
    ];
    combat.players = new Map(seats.map(([id, entity, piles]) => [id, { id, entity, piles }]));
    combat.playerIdForEntity = entity => seats.find(seat => seat[1] === entity)?.[0] ?? null;
    combat.playerKey = SEAT_A;
    return {
        combat,
        seatB,
    };
}

test('co-op: a seat B gainEnergy trigger raises seat B energy, not seat A', () =>
{
    const { combat, seatB, playerA } = playAsSeatA('fixture.trigger.energy');
    const before = [playerA.energy, seatB.energy];
    playMover(combat);
    assert.equal(combat.players.get(SEAT_B).entity.energy, before[1] + ENERGY_GAIN);
    assert.equal(combat.players.get(SEAT_A).entity.energy, before[0]);
});

test('co-op: a seat B fixed enterStance trigger changes seat B stance, not seat A', () =>
{
    const registries = withFixture();
    const stance = registries.stances.all()[0].id;
    const original = registries.cards.get('fixture.trigger.stance');
    const definition = structuredClone(original);
    definition.triggers[0].do[0].stance = stance;
    const patched = {
        ...registries,
        cards: {
            ...registries.cards,
            get: id => (id === definition.id ? definition : registries.cards.get(id)),
        },
    };
    const { combat } = startCoopWith(patched, [], ['fixture.trigger.stance']);
    const stanceBefore = combat.players.get(SEAT_A).entity.stanceId;
    combat.queue.length = 0;
    playMover(combat);
    assert.equal(combat.players.get(SEAT_B).entity.stanceId, stance);
    assert.equal(combat.players.get(SEAT_A).entity.stanceId, stanceBefore);
});

test('ReplaceRegistryRecord hot-patches card triggers through bindGameProfileRegistries', async () =>
{
    const { ReplaceRegistryRecord, resolveCard } = await import('../src/model/registries.js');
    const {
        applyGameProfileToContent,
        bindGameProfileRegistries,
        resolveGameProfile,
    } = await import('../src/model/gameProfile.js');
    const profile = resolveGameProfile('core');
    const authored = applyGameProfileToContent(contentBundle, profile);
    const bound = bindGameProfileRegistries(createRegistries(authored), profile);
    const cardId = bound.cards.ids()[0];
    const original = bound.cards.get(cardId);
    const patched = {
        ...structuredClone(original),
        triggers: [
            {
                on: 'playerTurnEnd',
                limitPerCombat: 2,
                do: [{ op: 'block', target: 'self', amount: 4 }],
            },
        ],
    };
    ReplaceRegistryRecord(bound, 'cards', patched);
    assert.equal(bound.cards.get(cardId).triggers[0].limitPerCombat, 2);
    assert.equal(resolveCard(bound, { cardId }).triggers[0].limitPerCombat, 2);
});
