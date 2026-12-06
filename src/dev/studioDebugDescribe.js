// Boss tools, the game's half: describes the fight on screen as plain data (class, deck, hand,
// pools, enemies and what they hold), so Studio can save it as a Fight setup. It reads the fight
// and never changes it.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import { StatusTotals } from './studioDebugStatusTotals.js';

const { toGame, toStudio } = protocol.boss;
const PILES = protocol.watch.snapshot.piles;
const NO_ITEMS = [];
const NONE = 0;

function statusesOf(entity)
{
    return Object.entries(StatusTotals(entity))
        .filter(([, total]) => total > NONE)
        .map(([status, stacks]) => (
            {
                status,
                stacks,
            }
        ));
}

function deckLines(combat)
{
    const counts = new Map();
    PILES.names
        .flatMap((name) => combat.piles?.[name] ?? NO_ITEMS)
        .forEach((card) => counts.set(card.cardId, (counts.get(card.cardId) ?? NONE) + 1));
    return [...counts].map(([card, count]) => (
        {
            card,
            count,
        }
    ));
}

/** The fight as data: { classId, pools, deck, hand, statuses, enemies, rules }. */
export function DescribeFight(combat)
{
    const player = combat.player;
    return {
        classId: player.classId,
        pools: {
            maxHp: player.maxHp,
            hp: player.hp,
            energy: player.energy,
            maxMana: player.maxMana,
            maxStamina: player.maxStamina,
        },
        statuses: statusesOf(player),
        deck: deckLines(combat),
        hand: (combat.piles?.hand ?? NO_ITEMS).map((card) => card.cardId),
        enemies: (combat.enemies ?? NO_ITEMS)
            .filter((enemy) => enemy.alive)
            .map((enemy) => (
                {
                    enemy: enemy.enemyId,
                    row: enemy.row ?? null,
                    hp: enemy.hp,
                    maxHp: enemy.maxHp,
                    sheetHp: combat.registries?.enemies?.get(enemy.enemyId)?.hp ?? null,
                    statuses: statusesOf(enemy),
                }
            )),
        rules: {
            combatVersion: combat.combatExpansionVersion ?? null,
            reactionVersion: combat.reactionRulesVersion ?? null,
        },
    };
}

/** Sets describing up on the bridge. */
export function CreateDescriber({ post, combat })
{
    return {
        handlers: {
            [toGame.describe]: () =>
            {
                const fight = combat();
                if (fight)
                {
                    post(toStudio.description, DescribeFight(fight));
                }
            },
        },
    };
}
