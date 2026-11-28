// The general methods every feature is built from. Each takes (context, args) and knows no feature ids.
// context: { model, damage, entity }; args are already resolved to numbers from the feature's values.

function lowerField(model, field, amount)
{
    model[field] = Math.max(0, model[field] - amount);
}

function absorb(context, args)
{
    const capacity = context.model[args.field] * args.perUnit;
    const soaked = Math.min(context.damage.remaining, capacity);
    context.damage.remaining -= soaked;
    lowerField(context.model, args.field, Math.ceil(soaked / args.perUnit));
}

function drain(context, args)
{
    lowerField(context.model, args.field, context.damage.remaining * args.scale);
}

function decay(context, args)
{
    lowerField(context.model, args.field, args.amount);
}

function setField(context, args)
{
    context.model[args.field] = args.value;
}

function loseHealth(context, args)
{
    lowerField(context.model, args.field, context.damage.remaining);
    context.damage.remaining = 0;
}

function applyStatusIf(context, args)
{
    if (context.model[args.field] > args.atMost)
    {
        return;
    }
    context.entity.Apply(args.status, args.stacks);
}

/** Method name (as used in feature JSON and methods.json) to implementation. */
export const GeneralMethods = Object.freeze({
    absorb,
    drain,
    decay,
    setField,
    loseHealth,
    applyStatusIf,
});
