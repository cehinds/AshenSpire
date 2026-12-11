// An enemy character the project authored in Studio, written as the sheet Studio's own enemy
// serializer writes. The record's loadout gear is resolved to the gear file's ids first.
import { SerializeEnemySheet } from '../score-studio/studio/workspace/character/characterPersistence.js';
import { AttributePoints } from './studio-player-sheets.mjs';

/**
 * The project's own enemy characters.
 * @param {object[]} records The snapshot's characterOverrides.
 * @returns {object[]} The authored enemy records.
 */
export function AuthoredEnemies(records)
{
    return (records ?? []).filter((record) => !record.builtin && record.enemy);
}

/**
 * The tier word of an enemy: its own, else the registry's default.
 * @param {object} record The character record.
 * @param {object} words The registry's enemy block.
 * @returns {string} The tier.
 */
export function EnemyTier(record, words)
{
    return record.enemyProfile?.tier || words.defaultTier;
}

/**
 * The sheet of one authored enemy.
 * @param {object} record The character record.
 * @param {object} context words (the registry's enemy block), enemyTag, order, gear (slot rows
 *   with resolved ids) and deck (the card ids the enemy plays).
 * @returns {object} The sheet.
 */
export function StudioEnemySheet(record, context)
{
    const { words } = context;
    const loadout = {
        ...record.loadout,
        ...Object.fromEntries(context.gear.map((row) => [row.key, row.id])),
    };
    const hydrated = {
        ...record,
        tags: [context.enemyTag, words.tierPrefix + EnemyTier(record, words)],
        loadout,
        presentation: {
            ...record.presentation,
            art: record.presentation?.art || words.defaultArt,
        },
        deck: {
            entries: context.deck.map((cardId) => ({ cardId })),
        },
    };
    const sheet = SerializeEnemySheet(
        {
            id: record.id,
            order: context.order,
            reserve: [],
            derived: null,
        },
        hydrated,
    );
    sheet.behaviour[context.attributePointsKey] = AttributePoints(record.attributes);
    if (context.special)
    {
        sheet.behaviour[context.classCardKey] = context.special;
    }
    // A presentation key the record leaves empty is left out, as the stock sheets leave it.
    sheet.behaviour.presentation = Object.fromEntries(
        Object.entries(sheet.behaviour.presentation).filter(([, value]) => Boolean(value)),
    );
    return sheet;
}
