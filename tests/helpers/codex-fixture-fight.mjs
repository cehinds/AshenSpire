// A headless fight around one clone of a base card, for the Power guard and compose tests.
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createCombat, dispatch } from '../../src/engine/combat.js';
import { createRng } from '../../src/engine/rng.js';
import { botCardTargetId } from '../../tools/simbot.mjs';
import fixture from '../fixtures/codex-findings.json' with { type: 'json' };

export const FIRST = 0;
const DECK_SIZE = 20;
const ENEMY_IDS = ['wanderingSoldier'];

export function StartFight(cardOverrides)
{
    const base = createRegistries(contentBundle);
    const card = {
        ...base.cards.get(fixture.baseCardId),
        costRule: 'fixed',
        cost: 0,
        manaCost: 0,
        staminaCost: 0,
        effects: [],
        triggers: [structuredClone(fixture.trigger)],
        ...cardOverrides,
    };
    const registries = {
        ...base,
        cards: {
            ...base.cards,
            get: (id) => (id === fixture.baseCardId ? card : base.cards.get(id)),
        },
    };
    const deck = Array.from({ length: DECK_SIZE }, (_, index) => (
        {
            instanceId: `d${index}`,
            cardId: fixture.baseCardId,
            upgraded: false,
        }
    ));
    const player = {
        id: 'p1',
        classId: 'herald',
        maxHp: 80,
        hp: 50,
        maxMana: 20,
        mana: 20,
        maxStamina: 20,
        stamina: 20,
        energyMax: 20,
        drawPerTurn: 2,
        relicIds: [],
        deck,
    };
    return createCombat({
        registries,
        rng: createRng(fixture.seed),
        player,
        enemyIds: ENEMY_IDS,
    });
}

export function PlayFirstCard(combat)
{
    const card = combat.piles.hand[FIRST];
    const targetId = botCardTargetId(combat.registries, combat, card, combat.enemies[FIRST].id);
    dispatch(combat, {
        type: fixture.playCommand,
        cardInstanceId: card.instanceId,
        targetId,
    });
}
