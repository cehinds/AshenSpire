// Deck rules edits and checks without a screen: which fields a deck overrides, the problems a
// set of rules has, and the input that fixes a rule break. Pure.
import rulesTable from './deckRules.json' with { type: 'json' };

const {
    limits,
    fields,
    breakFields,
} = rulesTable;
const EMPTY_COUNT = 0;
const FIRST_PROBLEM = 0;

export const RuleField = Object.freeze({
    maxCopies: 'maxCopies',
    minSize: 'minSize',
    maxSize: 'maxSize',
    rarityLimits: 'rarityLimits',
    allowedClasses: 'allowedClasses',
});
export const RuleProblem = Object.freeze({
    notWhole: 'notWhole',
    belowLimit: 'belowLimit',
    minOverMax: 'minOverMax',
});
export const MIN_LIMIT = limits.min;

const NUMBER_FIELDS = Object.freeze([
    RuleField.maxCopies,
    RuleField.minSize,
    RuleField.maxSize,
]);
const INPUT_IDS = Object.freeze({
    [RuleField.maxCopies]: fields.maxCopies,
    [RuleField.minSize]: fields.minSize,
    [RuleField.maxSize]: fields.maxSize,
});

function sameJson(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

function withoutField(rules, field)
{
    const { [field]: removed, ...rest } = rules;
    return rest;
}

function numberProblem(field, value)
{
    if (!Number.isInteger(value))
    {
        return {
            field,
            code: RuleProblem.notWhole,
        };
    }
    return value < MIN_LIMIT
        ? {
            field,
            code: RuleProblem.belowLimit,
            limit: MIN_LIMIT,
        }
        : null;
}

function rarityProblems(rarityLimits)
{
    return Object.entries(rarityLimits)
        .map(([rarity, value]) => ({
            ...numberProblem(RuleField.rarityLimits, value),
            rarity,
        }))
        .filter(problem => problem.code);
}

/** The deck's rules: the defaults with its own fields laid over them, field by field. */
export function RulesOver(baseline, own)
{
    return Object.fromEntries(
        Object.values(RuleField).map(field => [
            field,
            own?.[field] ?? baseline[field],
        ]),
    );
}

/** True when the deck sets this field itself rather than taking the default. */
export function IsOverridden(own, field)
{
    return own?.[field] !== undefined;
}

/** The own rules with one number field set; a blank (undefined) value goes back to default. */
export function SetRuleField(own, field, value)
{
    return value === undefined
        ? withoutField(own || {}, field)
        : {
            ...own,
            [field]: value,
        };
}

/** The own rules with one field back on its default. */
export function ResetRuleField(own, field)
{
    return withoutField(own || {}, field);
}

/** True when this rarity's limit differs from the default's; the rarity map replaces as a whole. */
export function IsRarityOverridden(own, baseline, rarity)
{
    return own?.rarityLimits !== undefined
        && own.rarityLimits[rarity] !== baseline.rarityLimits[rarity];
}

/** The own rules with one rarity's limit set, or removed when value is undefined. */
export function SetRarityLimit(own, baseline, rarity, value)
{
    const map = {
        ...(own?.rarityLimits ?? baseline.rarityLimits),
    };
    if (value === undefined)
    {
        delete map[rarity];
    }
    else
    {
        map[rarity] = value;
    }
    return sameJson(map, baseline.rarityLimits)
        ? withoutField(own || {}, RuleField.rarityLimits)
        : {
            ...own,
            rarityLimits: map,
        };
}

/** The own rules with the allowed classes set; the default list's own set drops the override. */
export function SetAllowedClasses(own, baseline, classIds)
{
    const sorted = list => [...list].sort();
    return sameJson(sorted(classIds), sorted(baseline.allowedClasses))
        ? withoutField(own || {}, RuleField.allowedClasses)
        : {
            ...own,
            allowedClasses: classIds,
        };
}

/** Every problem with a full set of rules: { field, code, limit?, rarity? }. */
export function RulesProblems(rules)
{
    const problems = NUMBER_FIELDS
        .map(field => numberProblem(field, rules[field]))
        .filter(Boolean);
    problems.push(...rarityProblems(rules.rarityLimits));
    const sizesAreNumbers = Number.isInteger(rules.minSize) && Number.isInteger(rules.maxSize);
    if (sizesAreNumbers && rules.minSize > rules.maxSize)
    {
        problems.push({
            field: RuleField.minSize,
            code: RuleProblem.minOverMax,
            limit: rules.maxSize,
        });
    }
    return problems;
}

/** The deck with these own rules; no rules at all drops the key. */
export function DeckWithRules(deck, own)
{
    const { rules, ...rest } = deck;
    return Object.keys(own).length === EMPTY_COUNT
        ? rest
        : {
            ...rest,
            rules: own,
        };
}

/** The id of the input that fixes a rule break: its field's input, or the one rarity or class. */
export function RuleFieldId(ruleBreak)
{
    const field = breakFields[ruleBreak.code];
    if (field === RuleField.rarityLimits)
    {
        return `${fields.rarityPrefix}${ruleBreak.rarity}`;
    }
    if (field === RuleField.allowedClasses)
    {
        return `${fields.classPrefix}${ruleBreak.classId}`;
    }
    return INPUT_IDS[field];
}

/** The first problem of a set, or null. */
export function FirstProblem(problems)
{
    return problems[FIRST_PROBLEM] ?? null;
}

/** The rules file's text with its defaults replaced; everything else in it stays as it was. */
export function DefaultsFileText(fileText, rules, indent)
{
    const file = JSON.parse(fileText);
    const saved = {
        ...file,
        defaults: {
            ...file.defaults,
            ...Object.fromEntries(Object.values(RuleField).map(field => [field, rules[field]])),
        },
    };
    return `${JSON.stringify(saved, null, indent)}\n`;
}
