// Scores one content snapshot into compare groups: cards and relics by Combat Power, enemies by
// their deck's CP and a difficulty whose weights and bands come from balanceImpact.json.
import {
    CardCpRow,
    ItemCpRow,
    RelicItemKey,
    RelicScoreFace,
} from '../../../src/model/combatPowerRows.js';
import { ValueAtPath } from '../../../src/model/valuePath.js';

const LEVEL_ENDS = 2;
const CACHE_KEY_SEPARATOR = ':';
// Each entry keeps its saved and its newest shape, so the cache never outgrows the content.
const SHAPES_PER_ENTRY = 2;

function entrySlot(cache, kind, entry)
{
    const slotKey = kind + CACHE_KEY_SEPARATOR + entry.id;
    if (!cache.has(slotKey))
    {
        cache.set(slotKey, new Map());
    }
    return cache.get(slotKey);
}

// Unchanged entries reuse their last score, so a keystroke rescores only what it touched.
function cachedRow(cache, kind, entry, score)
{
    const slot = entrySlot(cache, kind, entry);
    const shape = JSON.stringify(entry);
    const row = slot.has(shape)
        ? slot.get(shape)
        : score();
    slot.delete(shape);
    slot.set(shape, row);
    if (slot.size > SHAPES_PER_ENTRY)
    {
        slot.delete(slot.keys().next().value);
    }
    return row;
}

function keyedEntries(entries, fields)
{
    const list = Array.isArray(entries)
        ? entries
        : [];
    return list.filter((entry) => entry && typeof entry[fields.keyField] === 'string');
}

function safeRow(score)
{
    try
    {
        return score();
    }
    catch
    {
        // A half-typed edit can be unscorable; it simply drops out until it scores again.
        return null;
    }
}

function rowsOf(entries, fields, scoreValues)
{
    const rows = {};
    for (const entry of keyedEntries(entries, fields))
    {
        const values = safeRow(() => scoreValues(entry));
        if (values)
        {
            rows[entry[fields.keyField]] = {
                name: entry[fields.nameField] || entry[fields.keyField],
                values,
            };
        }
    }
    return rows;
}

function cpValues(row)
{
    return {
        cp: row.cp,
        rank: row.rank,
    };
}

function cardRows(entries, config, context)
{
    return rowsOf(entries, config.entries, (card) =>
    {
        const row = cachedRow(context.cache, 'card', card, () => CardCpRow(card, context.scoring));
        return cpValues(row);
    });
}

function relicRows(entries, config, context)
{
    return rowsOf(entries, config.entries, (relic) =>
    {
        const key = RelicItemKey(relic.id);
        const tags = context.relicTags[key] || [];
        const score = () =>
        {
            const face = RelicScoreFace(relic, tags, context.itemRules);
            return ItemCpRow(face, context.scoring, context.itemRules, key);
        };
        return cpValues(cachedRow(context.cache, 'relic', relic, score));
    });
}

function numberAt(entry, path)
{
    const value = ValueAtPath(entry, path);
    return Number.isFinite(value)
        ? value
        : 0;
}

function deckCp(enemy, rules, cardRowsByKey)
{
    const deck = ValueAtPath(enemy, rules.deckField) || [];
    return deck.reduce((total, ref) =>
    {
        const key = String(ref).replace(rules.deckRefPrefix, '');
        return total + (cardRowsByKey[key]?.values.cp || 0);
    }, 0);
}

function bandOf(difficulty, bands)
{
    const band = bands.find((candidate) => !('below' in candidate) || difficulty < candidate.below);
    return band.label;
}

function enemyValues(enemy, rules, cardRowsByKey)
{
    const weights = rules.difficulty.weights;
    const levelSum = numberAt(enemy, rules.levelMinField) + numberAt(enemy, rules.levelMaxField);
    const deck = deckCp(enemy, rules, cardRowsByKey);
    const difficulty = deck * weights.deckCp
        + (levelSum / LEVEL_ENDS) * weights.level
        + numberAt(enemy, rules.poiseField) * weights.poise;
    return {
        deckCp: deck,
        difficulty,
        band: bandOf(difficulty, rules.difficulty.bands),
    };
}

function enemyRows(entries, config, context, subject, built)
{
    const cardRowsByKey = built.get(subject.cardsFrom)?.rows || {};
    return rowsOf(entries, config.entries, (enemy) =>
    {
        return enemyValues(enemy, config.enemies, cardRowsByKey);
    });
}

const KIND_ROWS = {
    cards: cardRows,
    relics: relicRows,
    enemies: enemyRows,
};

export const IMPACT_KINDS = Object.keys(KIND_ROWS);

// One group per configured subject; `content` maps subject id to its entries (an array).
export function BuildImpactGroups(config, content, context)
{
    const built = new Map();
    for (const subject of config.subjects)
    {
        const rows = KIND_ROWS[subject.kind](content[subject.id], config, context, subject, built);
        built.set(subject.id, {
            id: subject.id,
            label: subject.label,
            metrics: subject.metrics,
            boundary: subject.boundary,
            rows,
        });
    }
    return [...built.values()];
}
