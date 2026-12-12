// The act-file row of an enemy a project authored: its hit points and Poise come from the
// derived-stat rules like a player's, its moves from the cards of its deck (each move names its
// card in moveSources), its Arcane Exposure from the record or the registry's default.
import {
    deriveStat,
    resolveDerivedStatRules,
} from '../../src/model/derivedStats.js';

function moveIdOf(card, words)
{
    const parts = String(card.name || card.id)
        .split(new RegExp(words.moveIdSeparatorPattern))
        .filter(Boolean);
    return parts
        .map((part, index) => index === 0
            ? part.charAt(0).toLowerCase() + part.slice(1)
            : part.charAt(0).toUpperCase() + part.slice(1))
        .join('');
}

function sumOf(effects, op)
{
    return effects
        .filter((effect) => effect.op === op)
        .reduce((total, effect) => total + Number(effect.amount || 0), 0);
}

function moveOf(card, words)
{
    const effects = card.effects ?? [];
    const damage = sumOf(effects, words.damageOp);
    const block = sumOf(effects, words.blockOp);
    const move = {
        ...words.moveDefaults,
        sp: Number(card.staminaCost ?? card.cost ?? 0),
    };
    if (damage > 0)
    {
        return {
            ...move,
            intent: words.intents.attack,
            damage,
        };
    }
    if (block > 0)
    {
        return {
            ...move,
            intent: words.intents.block,
            block,
        };
    }
    return {
        ...move,
        intent: words.intents.buff,
        effects: structuredClone(effects),
    };
}

/** The moves and moveSources of an enemy playing these cards (one per distinct card). */
export function MovesFromCards(cards, words)
{
    const moves = {};
    const moveSources = {};
    for (const card of cards)
    {
        const id = moveIdOf(card, words);
        if (moves[id])
        {
            continue;
        }
        moves[id] = moveOf(card, words);
        moveSources[id] = { cardId: card.id };
    }
    return {
        moves,
        moveSources,
    };
}

function derived(rules, statId, record)
{
    const resolved = resolveDerivedStatRules(
        rules,
        { attributeIds: Object.keys(record.attributes ?? {}) },
    );
    return deriveStat(
        resolved,
        statId,
        {
            attributes: record.attributes,
            level: record.level,
        },
    ).value;
}

// A class card's points count toward the pools the enemy's class gives it.
function AddedPoints(attributes, bonus)
{
    const own = attributes ?? {};

    return Object.fromEntries(Object.keys({ ...own, ...bonus })
        .map((id) => [id, (own[id] ?? 0) + (bonus[id] ?? 0)]));
}

// An enemy with none keeps no weaknesses key, since an empty list does not validate.
function weaknessesFields(record, words)
{
    const own = record.enemyProfile?.weaknesses ?? [];
    const weaknesses = own.length
        ? own
        : words.defaultWeaknesses;
    return weaknesses.length
        ? { weaknesses: structuredClone(weaknesses) }
        : {};
}

function arcaneExposureOf(record, words)
{
    const own = record.enemyProfile?.arcaneExposure;
    return own?.mode
        ? {
            ...words.arcaneConfigured,
            ...own,
        }
        : structuredClone(words.arcaneDefault);
}

/**
 * The act row.
 * @param {object} record The enemy character record.
 * @param {object[]} cards The card definitions of its deck.
 * @param {object} rules The game's derivedStatRules source.
 * @param {object} words The registry's enemy.act block.
 * @param {string} art The enemy's art key.
 * @returns {object} The row.
 */
export function ActEnemyRow(record, cards, rules, words, art, classBonus = {})
{
    const counted = {
        ...record,
        attributes: AddedPoints(record.attributes, classBonus),
    };
    const hitPoints = derived(rules, words.hpRule, counted);
    const authoredPoise = Number(record.enemyProfile?.poiseMax) || 0;
    return {
        id: record.id,
        name: record.name,
        hp: [hitPoints, hitPoints],
        poiseMax: authoredPoise || derived(rules, words.poiseRule, counted),
        levelProfile: { ...record.levelProfile },
        attributes: { ...record.attributes },
        equipmentSp: Number(record.enemyProfile?.equipmentSp) || 0,
        size: record.presentation?.size || words.defaultSize,
        art,
        arcaneExposure: arcaneExposureOf(record, words),
        ...weaknessesFields(record, words),
        ...MovesFromCards(cards, words),
    };
}
