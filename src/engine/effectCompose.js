// Composed effects: an effect that holds other effects. If/else, for each, repeat, chance and
// choose one run their lists in order through the same executor as any single effect, so a
// nested effect behaves exactly as it does at the top of a card or trigger. Tunables and the
// names a for-each can walk over: balance.combatRules.compose.
import { evalPredicate } from './triggers.js';
import { EvalNum, ResolveTargets } from './actions/actionTargets.js';

const FIRST = 0;
const STEP = 1;
const NONE = [];
const depthByCombat = new WeakMap();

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

function runEffects(ctx, action, effects, execute, overrides = {})
{
    withDepth(ctx, () =>
    {
        for (const effect of effects ?? NONE)
        {
            if (ctx.result)
            {
                return;
            }
            execute(ctx, {
                ...action,
                ...overrides,
                effect,
            });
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
    return ResolveTargets(ctx, action, source.target).map(entity => (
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
    return evalPredicate(ctx, eff.where, predicateContext(action, card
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
    for (const row of eachRows(ctx, action, eff))
    {
        const meta = {
            ...action.meta,
            each: row.each,
        };
        runEffects(ctx, {
            ...action,
            meta,
        }, eff.do, execute, row.overrides);
    }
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
            const holds = evalPredicate(ctx, eff.when, predicateContext(action));
            runEffects(ctx, action, holds ? eff.then : eff.else, execute);
        },
        forEach: (ctx, action, eff) => runEach(ctx, action, eff, execute),
        repeat: (ctx, action, eff) =>
        {
            const times = Math.min(EvalNum(ctx, action, eff.times, FIRST), rulesOf(ctx).maxRepeat);
            for (let round = FIRST; round < times; round += STEP)
            {
                runEffects(ctx, action, eff.do, execute);
            }
        },
        chance: (ctx, action, eff) =>
        {
            const rules = rulesOf(ctx);
            const roll = ctx.rng.float(rules.chanceStream) * rules.chanceScale;
            const passes = roll < EvalNum(ctx, action, eff.pct, FIRST);
            runEffects(ctx, action, passes ? eff.do : eff.else, execute);
        },
        chooseOne: (ctx, action, eff) =>
        {
            runEffects(ctx, action, chosenOption(action, eff)?.do, execute);
        },
    };
}
