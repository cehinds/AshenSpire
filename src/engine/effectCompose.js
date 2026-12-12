// Composed effects: an effect that holds other effects. If/else, for each, repeat, chance and
// choose one run their lists in order through the same executor as any single effect, so a
// nested effect behaves exactly as it does at the top of a card or trigger. Tunables and the
// names a for-each can walk over: balance.combatRules.compose.
import * as Triggers from './triggers.js';
import * as Targets from './actions/actionTargets.js';
import { allowAbilityOnce } from './abilityRiders.js';
import { hasCardChoice } from './cardZones.js';
import { effectGrammarConfig } from '../model/effectConfig.js';

const { nested: NESTED } = effectGrammarConfig;
const FIRST = 0;
const STEP = 1;
const NONE = [];
const depthByCombat = new WeakMap();

function resumeFlagOf(ctx)
{
    return rulesOf(ctx).resumeFlag;
}

function rulesOf(ctx)
{
    return ctx.registries.balance.combatRules.compose;
}

function predicateContext(action, extra = {})
{
    return {
        owner: action.owner || action.source,
        source: action.source,
        target: action.target,
        card: action.card,
        meta: action.meta,
        event: action.meta?.event,
        ...extra,
    };
}

function withDepth(ctx, run)
{
    const rules = rulesOf(ctx);
    const depth = depthByCombat.get(ctx) ?? FIRST;
    if (depth >= rules.maxDepth)
    {
        throw new Error(rules.messages.tooDeep);
    }
    depthByCombat.set(ctx, depth + STEP);
    try
    {
        run();
    }
    finally
    {
        depthByCombat.set(ctx, depth);
    }
}

function stepsOf(ctx, action, effects, overrides = {})
{
    const base = { ...action };
    delete base[resumeFlagOf(ctx)];
    return (effects ?? NONE).map(effect => (
        {
            ...base,
            ...overrides,
            effect,
        }
    ));
}

function heldCount(ctx)
{
    let count = FIRST;
    while (ctx.queue[count]?.[resumeFlagOf(ctx)])
    {
        count += STEP;
    }
    return count;
}

// A card choice pauses the paid-action queue: the steps not yet run wait there as actions of
// their own, so each choice is asked and answered before the next step runs. Steps an inner
// suspension just held sit first in the queue; ours go right after them.
function holdRemaining(ctx, steps, heldBefore)
{
    const innerHeld = heldCount(ctx) - heldBefore;
    const held = steps.map(step => (
        {
            ...step,
            [resumeFlagOf(ctx)]: true,
        }
    ));
    ctx.queue.splice(innerHeld, FIRST, ...held);
}

function runSteps(ctx, steps, execute)
{
    withDepth(ctx, () =>
    {
        for (let index = FIRST; index < steps.length; index += STEP)
        {
            if (ctx.result)
            {
                return;
            }
            const heldBefore = heldCount(ctx);
            execute(ctx, steps[index]);
            if (hasCardChoice(ctx))
            {
                holdRemaining(ctx, steps.slice(index + STEP), heldBefore);
                return;
            }
        }
    });
}

function runEffects(ctx, action, effects, execute, overrides = {})
{
    runSteps(ctx, stepsOf(ctx, action, effects, overrides), execute);
}

function ownerPiles(ctx, action)
{
    const owner = action.owner || action.source;
    const seat = ctx.players?.get(ctx.playerIdForEntity?.(owner));
    return seat?.piles || ctx.piles;
}

function cardRows(ctx, action, source)
{
    const pile = ownerPiles(ctx, action)?.[source.pile] ?? NONE;
    return pile.map(instance => (
        {
            each: {
                instance,
                definition: ctx.registries.cards.get(instance.cardId),
            },
        }
    ));
}

function targetRows(ctx, action, source)
{
    return Targets.ResolveTargets(ctx, action, source.target).map(entity => (
        {
            each: { entity },
            overrides: { target: entity },
        }
    ));
}

const ROW_BUILDERS = {
    cards: cardRows,
    targets: targetRows,
};

function matches(ctx, action, eff, row)
{
    if (!eff.where)
    {
        return true;
    }
    const card = row.each.definition;
    return Triggers.evalPredicate(ctx, eff.where, predicateContext(action, card
        ? { card }
        : { target: row.each.entity }));
}

function eachRows(ctx, action, eff)
{
    const rules = rulesOf(ctx);
    const source = rules.sources[eff.over];
    if (!source)
    {
        throw new Error(rules.messages.unknownSource);
    }
    const limit = Math.min(eff.limit ?? rules.maxEach, rules.maxEach);
    return ROW_BUILDERS[source.kind](ctx, action, source)
        .filter(row => matches(ctx, action, eff, row))
        .slice(FIRST, limit);
}

function runEach(ctx, action, eff, execute)
{
    const steps = eachRows(ctx, action, eff).flatMap(row => stepsOf(
        ctx,
        {
            ...action,
            meta: {
                ...action.meta,
                each: row.each,
            },
        },
        eff.do,
        row.overrides,
    ));
    runSteps(ctx, steps, execute);
}

function chosenOption(action, eff)
{
    const options = eff.options ?? NONE;
    return options.find(option => option.id === action.meta?.choice) ?? options[FIRST];
}

/** The handlers of the composed effects, bound to the executor that runs one effect. */
export function ComposeHandlers(execute)
{
    return {
        ifElse: (ctx, action, eff) =>
        {
            const holds = Triggers.evalPredicate(ctx, eff.when, predicateContext(action));
            runEffects(ctx, action, holds ? eff.then : eff.else, execute);
        },
        forEach: (ctx, action, eff) => runEach(ctx, action, eff, execute),
        repeat: (ctx, action, eff) =>
        {
            const asked = Targets.EvalNum(ctx, action, eff.times, FIRST);
            const times = Math.min(asked, rulesOf(ctx).maxRepeat);
            const rounds = Array.from({ length: times }, () => stepsOf(ctx, action, eff.do));
            runSteps(ctx, rounds.flat(), execute);
        },
        chance: (ctx, action, eff) =>
        {
            const rules = rulesOf(ctx);
            const roll = ctx.rng.float(rules.chanceStream) * rules.chanceScale;
            const passes = roll < Targets.EvalNum(ctx, action, eff.pct, FIRST);
            runEffects(ctx, action, passes ? eff.do : eff.else, execute);
        },
        chooseOne: (ctx, action, eff) =>
        {
            runEffects(ctx, action, chosenOption(action, eff)?.do, execute);
        },
    };
}

// The wrapper's own gates, checked once as the unopened repeat would check them when it runs.
function wrapperRuns(ctx, action, effect)
{
    const condition = effect[NESTED.conditionField];
    if (condition && !Triggers.evalPredicate(ctx, condition, predicateContext(action)))
    {
        return false;
    }
    const marker = effect[NESTED.oncePerTurnField];
    if (!marker)
    {
        return true;
    }
    const owner = action.owner || action.source || ctx.player;
    return allowAbilityOnce(owner, marker, action.card, action.meta?.abilityEffectIndex ?? effect.op);
}

/**
 * The planned actions with each repeat opened into its rounds, so contact planning (reactions,
 * hit receipts) sees the damage a repeat will deal. Each effect still runs once, as its own
 * action; the repeat's own if and once-per-turn gates are checked here, once, not per round.
 */
export function OpenRepeats(ctx, actions)
{
    return actions.flatMap(action =>
    {
        const effect = action.effect;
        if (effect?.op !== NESTED.repeatOp)
        {
            return [action];
        }
        if (!wrapperRuns(ctx, action, effect))
        {
            return [];
        }
        const asked = Targets.EvalNum(ctx, action, effect.times, FIRST);
        const times = Math.min(asked, rulesOf(ctx).maxRepeat);
        const rounds = Array.from({ length: times }, () => stepsOf(ctx, action, effect.do));
        return OpenRepeats(ctx, rounds.flat());
    });
}
