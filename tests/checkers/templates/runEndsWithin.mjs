// tests/checkers/templates/runEndsWithin.mjs — each item's run ends inside its limits, every seed.
// criteria: items, seeds, run, limits { turns, actions }, name.

import TemplateConfig from './templates.json' with { type: 'json' };
import {
    CallProbe,
    FillPattern,
    RequireList,
    RequireText,
    ResolveList,
    Result,
} from './templateKit.mjs';

const ITEMS_LABEL = 'items';
const SEEDS_LABEL = 'seeds';
const NAME_LABEL = 'name';
const LIMITS_LABEL = 'limits';
const LIMIT_FIELDS = Object.freeze(TemplateConfig.runLimitFields);
const RUN_DETAIL = TemplateConfig.words.runDetail;
const OR_JOINER = TemplateConfig.words.orJoiner;

function validatedLimits(limits)
{
    const given = LIMIT_FIELDS.filter(field => limits?.[field] !== undefined);
    const broken = given.filter(field => !Number.isSafeInteger(limits[field]) || limits[field] < 0);
    if (!given.length || broken.length)
    {
        const fields = LIMIT_FIELDS.join(OR_JOINER);
        throw new Error(`criteria.${LIMITS_LABEL} must give ${fields} as whole numbers`);
    }
    return given;
}

function runDetail(run)
{
    const counts = Object.fromEntries(LIMIT_FIELDS.map(field => [field, run?.[field]]));
    return FillPattern(RUN_DETAIL, {
        ...counts,
        ended: run?.ended === true,
    });
}

function runResult(
    words,
    criteria,
    context,
)
{
    const run = CallProbe(
        criteria.run,
        context.probes,
        words,
    );
    const inside = context.limited.every(field =>
        Number.isFinite(run?.[field])
        && run[field] <= criteria.limits[field]
    );
    return Result(
        FillPattern(criteria.name, words),
        run?.ended === true && inside,
        runDetail(run),
    );
}

export function Run({ criteria, probes })
{
    RequireText(criteria.name, NAME_LABEL);
    const context = {
        probes,
        limited: validatedLimits(criteria.limits),
    };
    const items = ResolveList(
        criteria.items,
        probes,
        ITEMS_LABEL,
    );
    const seeds = RequireList(
        ResolveList(
            criteria.seeds,
            probes,
            SEEDS_LABEL,
        ),
        SEEDS_LABEL,
    );
    return items.flatMap(item => seeds.map(seed =>
        runResult(
            {
                item,
                seed,
            },
            criteria,
            context,
        )
    ));
}
