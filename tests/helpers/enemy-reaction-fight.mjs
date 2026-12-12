// The fights the enemy-reaction tests play. Every number and id lives in
// tests/fixtures/combat-enemy-reactions.json.
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createCombat, dispatch } from '../../src/engine/combat.js';
import { createRng } from '../../src/engine/rng.js';
import fixture from '../fixtures/combat-enemy-reactions.json' with { type: 'json' };
import { Command } from './combat-test-kit.mjs';

export const FIXTURE = fixture;

const {
    commands,
    engine,
    unit,
} = fixture;

/**
 * A copy of the unit window arguments with overrides.
 * @param {object} overrides Fields to set.
 * @returns {object} The window arguments.
 */
export function WindowArgs(overrides)
{
    return {
        ...unit.window,
        ...overrides,
    };
}

function unitRegistries(moves)
{
    const allMoves = {
        attackMove: unit.attackMove,
        ...moves,
    };
    return createRegistries({
        ...contentBundle,
        enemies: contentBundle.enemies.map(enemy =>
            enemy.id === unit.enemyId
                ? {
                    ...enemy,
                    firstMove: unit.firstMove,
                    moves: allMoves,
                }
                : enemy
        ),
    });
}

function withoutEnemyReactions(combat, flag)
{
    if (!flag && combat.reactionRules)
    {
        delete combat.reactionRules.enemyReactions;
    }
}

/**
 * The unit fight: two soldiers whose moves include the given reaction moves.
 * @param {object} options The flag, the version and the extra moves.
 * @returns {object} The combat and its first enemy.
 */
export function UnitFight({
    flag = true,
    version = unit.version,
    moves = unit.moves,
} = {})
{
    const combat = createCombat({
        registries: unitRegistries(moves),
        rng: createRng(unit.seed),
        combatExpansionVersion: unit.combatExpansionVersion,
        reactionRulesVersion: version,
        enemyIds: unit.enemyIds,
        player: {
            ...unit.player,
            deck: structuredClone(unit.deck),
        },
    });
    withoutEnemyReactions(combat, flag);
    for (const enemy of combat.enemies)
    {
        enemy.ratings = structuredClone(unit.ratings);
    }
    return {
        combat,
        first: combat.enemies[0],
    };
}

/**
 * The enemy-reaction RNG draws so far.
 * @param {object} combat The combat.
 * @returns {number} The draw count.
 */
export function Draws(combat)
{
    return combat.rng.getCounters()[fixture.fields.enemyReaction] || 0;
}

function engineCards()
{
    const built = [];
    for (const entry of engine.cards)
    {
        const base = [...built, ...contentBundle.cards].find(card => card.id === entry.from);
        built.push({
            ...base,
            ...(entry.effects
                ? { effects: structuredClone(entry.effects) }
                : {}),
            id: entry.id,
            name: entry.name,
        });
    }
    return built;
}

function engineTags(counterGuard)
{
    const guard = engine.counterGuard;
    const retag = row =>
        row.family === guard.family && row.objectId === guard.objectId && row.tagId === guard.from
            ? {
                ...row,
                tagId: guard.to,
            }
            : row;
    const copies = engine.cards.flatMap(entry =>
        contentBundle.tagging
            .filter(row => row.family === engine.tagFamily && row.objectId === entry.tagsFrom)
            .map(row => ({
                ...row,
                objectId: entry.id,
            }))
    );
    const reactions = engine.reactionTagged.map(objectId => ({
        ...engine.reactionTag,
        objectId,
    }));
    return [
        ...(counterGuard
            ? contentBundle.tagging.map(retag)
            : contentBundle.tagging),
        ...copies,
        ...reactions,
    ];
}

function engineEnemies(firstMoves, enemyMoves)
{
    return contentBundle.enemies.map(enemy =>
    {
        const extra = enemyMoves[enemy.id];
        const first = firstMoves[enemy.id];
        if (!extra && !first)
        {
            return enemy;
        }
        return {
            ...enemy,
            moves: extra
                ? {
                    ...enemy.moves,
                    ...extra,
                }
                : enemy.moves,
            ...(first
                ? { firstMove: first }
                : {}),
        };
    });
}

/**
 * Registries with the engine cards and the optional move changes.
 * @param {object} options The first moves, the Counter retag and the extra moves.
 * @returns {object} The registries.
 */
export function EngineRegistries({
    firstMoves = {},
    counterGuard = false,
    enemyMoves = {},
} = {})
{
    return createRegistries({
        ...contentBundle,
        cards: [...contentBundle.cards, ...engineCards()],
        tagging: engineTags(counterGuard),
        enemies: engineEnemies(firstMoves, enemyMoves),
    });
}

function soloDeck(cards)
{
    return cards.map((cardId, index) => ({
        cardId,
        instanceId: engine.instancePrefix + index,
        upgraded: false,
    }));
}

/**
 * A fight against real carriers with a deck of named cards.
 * @param {object} options The enemies, the cards, the seed, the flag and the move changes.
 * @returns {object} The combat and its registries.
 */
export function Solo({
    enemyIds = engine.defaults.enemyIds,
    cards = engine.defaults.cards,
    seed = engine.defaults.seed,
    flag = true,
    version = engine.defaults.version,
    firstMoves,
    counterGuard,
    enemyMoves,
} = {})
{
    const registries = EngineRegistries({
        firstMoves,
        counterGuard,
        enemyMoves,
    });
    const combat = createCombat({
        registries,
        rng: createRng(seed),
        combatExpansionVersion: engine.combatExpansionVersion,
        reactionRulesVersion: version,
        enemyIds,
        player: {
            ...engine.seat,
            drawPerTurn: cards.length,
            deck: soloDeck(cards),
        },
    });
    withoutEnemyReactions(combat, flag);
    combat.player.block = engine.playerBlock;
    return {
        combat,
        registries,
    };
}

/**
 * Plays a card at an enemy.
 * @param {object} combat The combat.
 * @param {string} instanceId The card instance.
 * @param {string} targetId The target, the first enemy by default.
 * @returns {object} The dispatch outcome.
 */
export function Play(
    combat,
    instanceId,
    targetId = combat.enemies[0].id,
)
{
    return dispatch(
        combat,
        Command(commands.playCard, {
            cardInstanceId: instanceId,
            targetId,
        }),
    );
}

/**
 * Answers the pending reaction offer.
 * @param {object} combat The combat.
 * @param {?string} optionId The chosen option, or none to decline.
 * @returns {object} The dispatch outcome.
 */
export function Reply(combat, optionId = null)
{
    return dispatch(
        combat,
        Command(commands.chooseReaction, {
            offerId: combat.pendingReaction.id,
            optionId,
        }),
    );
}

/**
 * Ends the turn.
 * @param {object} combat The combat.
 * @returns {object} The dispatch outcome.
 */
export function EndTurn(combat)
{
    return dispatch(combat, Command(commands.endTurn));
}

/**
 * The id of the pending option that plays a card instance.
 * @param {object} combat The combat.
 * @param {string} instanceId The card instance.
 * @returns {string} The option id.
 */
export function OptionFor(combat, instanceId)
{
    return combat.pendingReaction.options
        .find(option => option.play.cardInstanceId === instanceId).id;
}

/**
 * The event types of an outcome.
 * @param {object} outcome A dispatch outcome.
 * @returns {string[]} The types in order.
 */
export function TypesOf(outcome)
{
    return outcome.events.map(event => event.type);
}

/**
 * The Court Duelist after its first move is set up and the turn ended.
 * @param {number} seed The seed.
 * @param {string[]} cards The deck.
 * @param {object} enemyMoves Extra moves for the Duelist.
 * @returns {object} The combat and its registries.
 */
export function Duelist(
    seed,
    cards = fixture.engineCases.duelist.cards,
    enemyMoves = undefined,
)
{
    const duelist = fixture.engineCases.duelist;
    const built = Solo({
        enemyIds: [duelist.enemyId],
        cards,
        seed,
        firstMoves: {
            [duelist.enemyId]: duelist.firstMove,
        },
        enemyMoves,
    });
    EndTurn(built.combat);
    return built;
}
