// A live edit made while a card choice is open must not run the rest of the card: the choice stays
// open, the card's queued action stays queued, and it runs when the choice is answered.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { CreatePatcher } from '../src/dev/studioDebugPatch.js';
import { botCardTargetId } from '../tools/simbot.mjs';

const { toGame, kinds } = protocol.patch;
const SEED = 9;
const FIRST = 0;
const NO_BLOCK = 0;
const BLOCK = 5;
const LOOK = 3;
const DECK_SIZE = 20;
const POOL = 20;
const BIG_HP = 1000;
const NEW_HP = 500;
const CARD_ID = contentBundle.cards[FIRST].id;
const CLASS_ID = contentBundle.classes[FIRST].id;
const ENEMY_ID = contentBundle.enemies[FIRST].id;

function choiceFight()
{
    const base = createRegistries(contentBundle);
    const card = {
        ...base.cards.get(CARD_ID),
        gradeProfiles: undefined,
        abilityRank: undefined,
        legacyFace: undefined,
        costRule: 'fixed',
        cost: 1,
        manaCost: 0,
        upgrade: {},
        effects: [
            {
                op: 'moveCards',
                from: 'draw',
                to: 'draw',
                look: LOOK,
                amount: LOOK,
                selection: 'choose',
                position: 'top',
            },
            {
                op: 'block',
                target: 'self',
                amount: BLOCK,
            },
        ],
    };
    const registries = {
        ...base,
        cards: {
            ...base.cards,
            get: (id) => (id === CARD_ID ? card : base.cards.get(id)),
        },
    };
    const player = {
        id: 'p1',
        classId: CLASS_ID,
        maxHp: 80,
        hp: 50,
        maxMana: POOL,
        mana: POOL,
        maxStamina: POOL,
        stamina: POOL,
        energyMax: POOL,
        drawPerTurn: 2,
        relicIds: [],
        deck: Array.from({ length: DECK_SIZE }, (unused, index) => (
            {
                instanceId: `d${index}`,
                cardId: CARD_ID,
                upgraded: false,
            }
        )),
    };
    const combat = createCombat({
        registries,
        rng: createRng(SEED),
        player,
        enemyIds: [ENEMY_ID],
    });
    combat.enemies.forEach((enemy) =>
    {
        enemy.hp = BIG_HP;
        enemy.maxHp = BIG_HP;
    });
    return combat;
}

function applyLiveHp(combat)
{
    const posted = [];
    CreatePatcher({
        win: { setTimeout: (run) => run() },
        post: (kind, payload) => posted.push(payload),
        combat: () => combat,
        screenOf: () => null,
        builders: null,
    }).handlers[toGame.apply]({
        requestId: 1,
        now: true,
        changes: [
            {
                kind: kinds.live,
                path: `${combat.enemies[FIRST].id}.hp`,
                value: NEW_HP,
            },
        ],
    });
    return posted[FIRST];
}

test('a live edit during an open card choice leaves the card queued until it is answered', () =>
{
    const combat = choiceFight();
    const [card] = combat.piles.hand;
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: card.instanceId,
        targetId: botCardTargetId(combat.registries, combat, card, combat.enemies[FIRST].id),
    });
    const choice = combat.pendingCardChoice;
    assert.ok(choice, 'the card asks for a choice');
    const queued = combat.queue.length;
    const result = applyLiveHp(combat);
    assert.equal(result.applied, 1);
    assert.equal(result.deferred, null, 'nothing the edit set off waits');
    assert.equal(combat.enemies[FIRST].hp, NEW_HP);
    assert.equal(combat.pendingCardChoice, choice, 'the choice is still open');
    assert.equal(combat.queue.length, queued, 'the card action is still queued');
    assert.equal(combat.player.block, NO_BLOCK, 'the block has not run');
    dispatch(combat, {
        type: 'chooseCards',
        cardInstanceIds: [...choice.candidateIds],
    });
    assert.equal(combat.player.block, BLOCK, 'the rest of the card runs once it is answered');
});
