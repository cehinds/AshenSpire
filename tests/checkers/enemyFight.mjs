// tests/checkers/enemyFight.mjs — what a fight's enemy holds, and what its JSON row says.
// Level and HP come from the JSON tables alone; attributes and cards from the profile functions.

import {
    characterSettings,
    enemyFightLevel,
    EnemyLevelRange,
} from '../../engine/kernel/gameConfig.js';
import { EnemyDefinitionOf } from '../../src/model/enemyMoveSet.js';
import { gameContent } from '../../src/model/gameProfile.js';
import {
    GameProfileEnemyLevelMoves,
    gameProfileEnemyRatings,
} from '../../src/model/gameProfileEnemy.js';
import { EnemyJsonNumbers } from './enemyJsonNumbers.mjs';

const ENEMIES_CONTENT = 'enemies';

function deckCards(row)
{
    return [
        ...(row.defaultDeck ?? []),
        ...(row.unlockCards ?? []),
    ];
}

function levelCardIds(levelMoves)
{
    return Object.values(levelMoves ?? {}).map(move => move.levelCard);
}

function sortedCards(cards)
{
    return [...cards].sort();
}

// The fight's own context with the JSON row in place of the game's row for this enemy.
function jsonContext(combat, row)
{
    const profile = combat.gameProfile;
    return {
        ...combat,
        gameProfile: {
            ...profile,
            content: {
                ...profile.content,
                enemies: [row],
            },
        },
    };
}

// A deck card is in the fight when its hint names a move the fight's enemy can make.
function fightDeck(combat, enemy)
{
    const authored = (gameContent(combat, ENEMIES_CONTENT) ?? [])
        .find(row => row.id === enemy.enemyId);
    if (!authored)
    {
        return [];
    }
    const moves = EnemyDefinitionOf(combat.registries, enemy)?.moves ?? {};
    return deckCards(authored).filter((cardId) =>
    {
        const moveId = authored.cardHints?.[cardId]?.legacyMove;
        return Object.hasOwn(moves, moveId);
    });
}

function clampsToRange(combat)
{
    const settings = characterSettings(combat.gameProfile.modules);
    return settings.enemyLevelScaling?.levelRange === EnemyLevelRange.clamp;
}

// Under levelRange clamp the fought level lies in the sheet's levelProfile range; else unchecked.
function levelInSheetRange(
    combat,
    row,
    level,
)
{
    if (!clampsToRange(combat))
    {
        return null;
    }
    const range = row.levelProfile;
    return level >= range.min && level <= range.max;
}

export function EnemyFightFields(
    combat,
    enemy,
    row,
)
{
    return {
        level: enemy.level,
        levelInRange: levelInSheetRange(
            combat,
            row,
            enemy.level,
        ),
        hp: enemy.maxHp,
        attributes: enemy.attributes,
        cards: sortedCards([
            ...fightDeck(combat, enemy),
            ...levelCardIds(enemy.extraMoves),
        ]),
    };
}

// The ratings and level moves the JSON gives the enemy at its table level and step.
function jsonRatings(
    combat,
    enemy,
    row,
    fightLevel,
)
{
    const context = jsonContext(combat, row);
    const holder = {
        id: enemy.id,
        enemyId: row.id,
        level: fightLevel.level,
        ratings: {},
    };
    const ratings = gameProfileEnemyRatings(
        context,
        holder,
        {
            actLevelled: true,
            levelStep: fightLevel.step,
        },
    );
    const levelMoves = GameProfileEnemyLevelMoves(context, {
        ...holder,
        levelStep: ratings.levelStep,
    });
    return {
        ratings,
        levelMoves,
    };
}

function jsonNumbers(
    combat,
    enemy,
    row,
    point,
)
{
    return EnemyJsonNumbers({
        row,
        settings: characterSettings(combat.gameProfile.modules),
        content: combat.gameProfile.content,
        point,
        fight: {
            seed: combat.rng.seed,
            hpRange: combat.registries.enemies.get(row.id).hp,
            attributes: enemy.attributes,
        },
    });
}

export function ExpectedEnemy(
    combat,
    enemy,
    row,
    point,
)
{
    const settings = characterSettings(combat.gameProfile.modules);
    const fightLevel = enemyFightLevel(
        row,
        settings,
        point,
    );
    const { ratings, levelMoves } = jsonRatings(
        combat,
        enemy,
        row,
        fightLevel,
    );
    const numbers = jsonNumbers(
        combat,
        enemy,
        row,
        point,
    );
    const levelInRange = clampsToRange(combat)
        ? true
        : null;
    return {
        level: numbers.level,
        levelInRange,
        hp: numbers.hp,
        attributes: ratings.attributes,
        cards: sortedCards([
            ...deckCards(row),
            ...levelCardIds(levelMoves),
        ]),
    };
}
