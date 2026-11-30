// How Invulnerability and Decoy meet a Core hit, from combatExpansionMatchups.json prevention.
// It sets the spend order against Evade, and per-hit or per-action spending per status.
import { combatExpansionMatchups } from '../content/combatMatchups.js';

export const PreventionOrder = Object.freeze({
    evadeFirst: 'evadeFirst',
    preventionFirst: 'preventionFirst',
});

export const PreventionSpend = Object.freeze({
    perHit: 'perHit',
    perAction: 'perAction',
});

// The accepted values are authored beside the settings, where Score Studio reads them too.
// Read when asked, so the content build can load this module before it regenerates the JSON.
function acceptedChoices()
{
    return combatExpansionMatchups.prevention.choices;
}

const ANSWER_EVADED_KEY = 'answerEvadedHits';
const CHOICE_JOINER = ', ';
// Before the setting existed a Counter answered every covered contact, evaded ones included.
const SAVED_BEFORE_SETTING_ANSWERS_EVADED = true;

function isRecord(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// The matchup rules the run carries (frozen when it began), if any.
function carriedMatchups(ctx)
{
    return ctx?.combatExpansionRules?.matchups || ctx?.combatExpansionMatchupRules;
}

// A run saved before these rules carries no block, so it reads the shipped one.
export function PreventionRules(ctx)
{
    const carried = carriedMatchups(ctx);
    return carried?.prevention ?? combatExpansionMatchups.prevention;
}

// Whether a Counter answers the hits Evade took in an action that lands (counter.answerEvadedHits).
// A run saved before the key keeps the old answer; only a fight with no snapshot reads the shipped one.
export function CounterAnswersEvadedHits(ctx)
{
    const carriedCounter = carriedMatchups(ctx)?.counter;
    if (!carriedCounter)
    {
        return combatExpansionMatchups.counter.answerEvadedHits === true;
    }
    return Object.hasOwn(carriedCounter, ANSWER_EVADED_KEY)
        ? carriedCounter.answerEvadedHits === true
        : SAVED_BEFORE_SETTING_ANSWERS_EVADED;
}

export function PreventionFirst(ctx)
{
    return PreventionRules(ctx).order === PreventionOrder.preventionFirst;
}

// A status the rules do not list spends one stack per action.
export function SpendsPerHit(ctx, status)
{
    const spend = PreventionRules(ctx).spend ?? {};
    return spend[status] === PreventionSpend.perHit;
}

/** Problems with a carried prevention block; an absent block is fine (the shipped one applies). */
export function PreventionRulesProblems(rules, path)
{
    if (rules === undefined)
    {
        return [];
    }
    if (!isRecord(rules))
    {
        return [`${path} must be an object`];
    }
    const { order: orders, spend: spends } = acceptedChoices();
    const problems = [];
    if (!orders.includes(rules.order))
    {
        problems.push(`${path}.order must be one of ${orders.join(CHOICE_JOINER)}`);
    }
    if (!isRecord(rules.spend))
    {
        return [
            ...problems,
            `${path}.spend must be an object`,
        ];
    }
    for (const [status, spend] of Object.entries(rules.spend))
    {
        if (!spends.includes(spend))
        {
            problems.push(`${path}.spend.${status} must be one of ${spends.join(CHOICE_JOINER)}`);
        }
    }
    return problems;
}
