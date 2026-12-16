// Composed effects: an effect that holds other effects. If/else, for each, repeat, chance and
// choose one run their lists in order through the same executor as any single effect, so a
// nested effect behaves exactly as it does at the top of a card or trigger. Tunables and the
// names a for-each can walk over: balance.combatRules.compose.
import * as Triggers from './triggers.js';
import * as Targets from './actions/actionTargets.js';
import * as Expanded from './combatExpansionActions.js';
import * as Riders from './abilityRiders.js';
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

// Where a list of effects sits inside its parent: the field that holds it, or the option's.
function listPath(parent, effects)
{
    const field = NESTED.effectLists.find(name => parent[name] === effects);
    if (field)
    {
        return [field];
    }
    const option = (parent[NESTED.optionsField] ?? NONE)
        .find(candidate => candidate[NESTED.optionEffectsField] === effects);
    return option
        ? [
            NESTED.optionsField,
            option[NESTED.optionIdField],
            NESTED.optionEffectsField,
        ]
        : NONE;
}

function childPath(action, effects, index)
{
    return [
        Riders.EffectKey(action, action.effect),
        ...listPath(action.effect, effects),
        index,
    ].join(NESTED.pathSeparator);
}

function buildSteps(ctx, action, effects, overrides = {})
{
    const base = { ...action };
    delete base[resumeFlagOf(ctx)];
    return (effects ?? NONE).map((effect, index) => (
        {
            ...base,
            ...overrides,
            meta: {
                ...base.meta,
                ...overrides.meta,
                effectPath: childPath(action, effects, index),
            },
            effect,
        }
    ));
}

function stepsOf(ctx, action, effects, overrides = {})
{
    const steps = buildSteps(ctx, action, effects, overrides);
    Riders.AttachHeldCharges(ctx, steps);
    return steps;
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

// In expanded combat a card's children go back through the expanded-action entry point, ahead
// of the rest of the queue, so their contacts and reactions are planned when they are reached.
function queuesChildren(ctx, steps)
{
    const [first] = steps;
    return Boolean(
        first?.card
        && first.meta?.expansionGroup
        && ctx.combatExpansionVersion >= rulesOf(ctx).queuedFromExpansion
        && !ctx.planningCopy
        && (!ctx._expansionPreview || ctx._previewTree),
    );
}

function freshPlan(step, rules)
{
    const meta = { ...step.meta };
    rules.stalePlanKeys.forEach(key => delete meta[key]);
    return {
        ...step,
        meta,
    };
}

function queueChildren(ctx, steps, parent)
{
    const rules = rulesOf(ctx);
    const [first] = steps;
    const queuedBefore = ctx.queue.length;
    const rows = steps.map(step => freshPlan(step, rules));
    if (ctx._previewTree)
    {
        parent.previewChildren = rows;
    }
    Expanded.enqueueExpandedAction(
        ctx,
        rows,
        {
            source: first.source,
            target: first.target,
            carrier: first.card,
        },
    );
    ctx.queue.unshift(...ctx.queue.splice(queuedBefore));
}

function runSteps(ctx, steps, execute, parent)
{
    if (steps.length && queuesChildren(ctx, steps))
    {
        queueChildren(ctx, steps, parent);
        return;
    }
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

// A queued row keeps plain data only: the enemy it walks is named by id and found again when it runs.
function plainRow({ entity, ...rest })
{
    return entity
        ? {
            ...rest,
            entityId: entity.id,
        }
        : rest;
}

/** Whether a queued for-each row's enemy is gone (dead or removed), so the row runs nothing. */
export function RowGone(ctx, action)
{
    const entityId = action.meta?.each?.entityId;
    if (entityId === undefined)
    {
        return false;
    }
    const live = [ctx.player, ...(ctx.enemies ?? NONE)].find(entity => entity?.id === entityId);
    return !live?.alive;
}

function chosenOption(action, eff)
{
    const options = eff.options ?? NONE;
    return options.find(option => option.id === action.meta?.choice) ?? options[FIRST];
}

function ifElseList(ctx, action, eff)
{
    const holds = Triggers.evalPredicate(ctx, eff.when, predicateContext(action));
    return holds ? eff.then : eff.else;
}

function repeatTimes(ctx, action, eff)
{
    const asked = Targets.EvalNum(ctx, action, eff.times, FIRST);
    return Math.min(asked, rulesOf(ctx).maxRepeat);
}

function chanceList(ctx, action, eff, passes)
{
    return passes ? eff.do : eff.else;
}

function chanceHolds(ctx, action, eff)
{
    const rules = rulesOf(ctx);
    const roll = ctx.rng.float(rules.chanceStream) * rules.chanceScale;
    return roll < Targets.EvalNum(ctx, action, eff.pct, FIRST);
}

// The steps each composed op makes, one table for the play and the preview. `make` builds a list's
// steps: the play's also hands them the card's held charge, the preview's does not.
const STEPS = {
    ifElse: (ctx, action, eff, make) => make(ctx, action, ifElseList(ctx, action, eff)),
    repeat: (ctx, action, eff, make) => Array.from(
        { length: repeatTimes(ctx, action, eff) },
        () => make(ctx, action, eff.do),
    ).flat(),
    chance: (ctx, action, eff, make, passes) => make(
        ctx,
        action,
        chanceList(ctx, action, eff, passes),
    ),
    chooseOne: (ctx, action, eff, make) => make(ctx, action, chosenOption(action, eff)?.do),
    forEach: (ctx, action, eff, make) => eachRows(ctx, action, eff).flatMap(row => make(
        ctx,
        {
            ...action,
            meta: {
                ...action.meta,
                each: plainRow(row.each),
            },
        },
        eff.do,
        row.overrides,
    )),
};

/**
 * The steps a composed effect would run now, in order, without running or charging any of them.
 * A preview rolls nothing: a chance that can pass is read as passing.
 */
export function PlannedChildren(ctx, action, eff)
{
    const steps = STEPS[eff.op];
    if (!steps)
    {
        return NONE;
    }
    const gated = eff.if && !Triggers.evalPredicate(ctx, eff.if, predicateContext(action));
    const passes = Targets.EvalNum(ctx, action, eff.pct, FIRST) > FIRST;
    return gated
        ? NONE
        : steps(ctx, action, eff, buildSteps, passes);
}

function runStepsOf(op, execute)
{
    return (ctx, action, eff) =>
    {
        const passes = op === rulesOf(ctx).chanceOp && (ctx._previewTree
            ? Targets.EvalNum(ctx, action, eff.pct, FIRST) > FIRST
            : chanceHolds(ctx, action, eff));
        const steps = STEPS[op](ctx, action, eff, stepsOf, passes);
        runSteps(
            ctx,
            steps,
            execute,
            action,
        );
    };
}

/** The handlers of the composed effects, bound to the executor that runs one effect. */
export function ComposeHandlers(execute)
{
    return Object.fromEntries(
        Object.keys(STEPS).map(op => [op, runStepsOf(op, execute)]),
    );
}
