// The `statOf` formula op: a stat, attribute or rating of an entity, read from the same tables the
// `stat` condition reads (the vocabulary's `tablesOf`). A key the entity lacks reads 0.
import { VOCAB_KINDS, VocabEntry } from './ruleVocab.js';
import { effectGrammarConfig as grammar } from '../content/generated/effectGrammarConfig.js';
import { KnownAttributeIds } from './attributeCatalog.js';
import { CustomRuleIdsOf } from './derivedStatCustomRows.js';
import { RATING_STAT_IDS } from './derivedStats.js';

const OP = grammar.formulaOps.statOf;
const MISSING = 0;
const DEFAULT_PER = 1;
const NAME_SPLIT = /([a-z])([A-Z])/g;
const NAME_START = /^./;
const ALLOWED_FIELDS = [grammar.fields.formulaKey, ...grammar.formulaFields[OP]];
const STRING_TYPE = grammar.types.string;
const PLACEHOLDER = /\{(\w+)\}/g;

function entry()
{
    return VocabEntry(VOCAB_KINDS.values, OP);
}

function tablesOf()
{
    const own = entry();
    return VocabEntry(VOCAB_KINDS.values, own.tablesOf ?? own.id).tables;
}

function say(template, values)
{
    return template.replace(PLACEHOLDER, (placeholder, name) => String(values[name]));
}

/**
 * The ids a `statOf` may name: attributes, ratings and the table's custom rows.
 * @param {object} bundle A content bundle (or any object carrying `derivedStatRules`).
 * @returns {Set<string>} The ids.
 */
export function StatKeyIdsOf(bundle)
{
    return new Set([
        ...KnownAttributeIds(bundle),
        ...RATING_STAT_IDS,
        ...CustomRuleIdsOf(bundle?.derivedStatRules),
    ]);
}

/**
 * The value of the entity's `key` in the first stat table that holds it.
 * @param {object} entity The entity read.
 * @param {string} key An attribute, rating or derived-stat id.
 * @returns {number} The value, or 0 when no table holds the key.
 */
export function StatOfValue(entity, key)
{
    const found = tablesOf()
        .map(name => entity?.[name]?.[key])
        .find(Number.isFinite);
    return found ?? MISSING;
}

/**
 * Scaled stat of an entity, for the formula evaluator.
 * @param {object} node The formula node.
 * @param {object} entity The resolved entity.
 * @returns {number} The stat times per.
 */
export function StatOfAmount(node, entity)
{
    return StatOfValue(entity, node.key) * (node.per ?? DEFAULT_PER);
}

function isDescribable(formula, words)
{
    const hasPer = formula.per !== undefined;
    const perIsValid = !hasPer || (Number.isFinite(formula.per) && formula.per > 0);
    return Object.keys(formula).every(key => ALLOWED_FIELDS.includes(key))
        && typeof formula.key === STRING_TYPE
        && formula.key.length > 0
        && Object.hasOwn(words.locations, formula.of)
        && perIsValid
        && words.bounds.every(({ field }) => formula[field] === undefined
            || Number.isFinite(formula[field]));
}

function humanName(key, separator)
{
    return key
        .replace(NAME_SPLIT, (match, lower, upper) => lower + separator + upper)
        .replace(NAME_START, first => first.toUpperCase());
}

/**
 * The words a `statOf` node reads as on a card face.
 * @param {object} formula A formula node.
 * @returns {string|undefined} The text, or undefined when this is not a describable statOf.
 */
export function DescribeStatOf(formula)
{
    const words = entry().describe;
    if (formula?.f !== OP || !isDescribable(formula, words))
    {
        return undefined;
    }
    const values = {
        name: humanName(formula.key, words.nameSeparator),
        location: words.locations[formula.of],
        per: formula.per,
    };
    let text = say(formula.per === undefined ? words.plain : words.scaled, values);
    for (const { field, words: wording } of words.bounds)
    {
        const limit = formula[field];
        text += limit === undefined ? '' : say(words[wording], { limit });
    }
    const isWhole = Number.isInteger(formula.per ?? DEFAULT_PER);
    return isWhole ? text : text + words.roundedDown;
}
