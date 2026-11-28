// The general methods every feature is built from; none of them knows a feature id.
// Each takes (context, args): context { model, damage, entity }, args already resolved to values.

function lowerField(
    model,
    field,
    amount,
)
{
    model[field] = Math.max(0, model[field] - amount);
}

function absorb(context, args)
{
    const capacity = context.model[args.field] * args.perUnit;
    const soaked = Math.min(context.damage.remaining, capacity);
    const unitsUsed = Math.ceil(soaked / args.perUnit);
    context.damage.remaining -= soaked;
    lowerField(
        context.model,
        args.field,
        unitsUsed,
    );
}

function drain(context, args)
{
    const drained = context.damage.remaining * args.scale;
    lowerField(
        context.model,
        args.field,
        drained,
    );
}

function decay(context, args)
{
    lowerField(
        context.model,
        args.field,
        args.amount,
    );
}

function setField(context, args)
{
    context.model[args.field] = args.value;
}

function loseHealth(context, args)
{
    lowerField(
        context.model,
        args.field,
        context.damage.remaining,
    );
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

export const GeneralMethods = Object.freeze({
    absorb,
    drain,
    decay,
    setField,
    loseHealth,
    applyStatusIf,
});
