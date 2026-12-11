// src/model/hitReaction.js — builds one hit's reaction from the authored rules, with no DOM.
// The rules are games/ashenspire/content/combatFeel.json reactions; the block kinds, their
// parameters and defaults are content/config/ui/presentation/hitReactionBlocks.json.

const NO_ITEMS = [];
const PIVOT = /^\s*-?[\d.]+%\s+-?[\d.]+%\s*$/;

function isStack(kind, catalog)
{
    return kind.combine === catalog.vocab.combine.stack;
}

function minFieldName(key, prefix)
{
    const rest = key.slice(prefix.length);
    return rest.charAt(0).toLowerCase() + rest.slice(1);
}

function conditionHolds(key, wanted, event, prefix)
{
    if (!key.startsWith(prefix))
    {
        return event[key] === wanted;
    }
    const value = event[minFieldName(key, prefix)];
    return Number.isFinite(value) && value >= wanted;
}

function ruleApplies(rule, event, catalog)
{
    const prefix = catalog.vocab.whenMinPrefix;
    return Object.entries(rule.when ?? {}).every(
        ([key, wanted]) => conditionHolds(key, wanted, event, prefix),
    );
}

function paramDefaults(kind)
{
    return Object.fromEntries(
        Object.entries(kind.params).map(([name, param]) => [name, param.default]),
    );
}

function addBlock(blocks, block, catalog)
{
    const kind = catalog.kinds[block.kind];
    if (!kind)
    {
        return blocks;
    }
    const params = {
        ...paramDefaults(kind),
        ...block,
    };
    const kept = isStack(kind, catalog)
        ? [
            ...(blocks[block.kind] ?? NO_ITEMS),
            params,
        ]
        : params;
    return {
        ...blocks,
        [block.kind]: kept,
    };
}

function shakeAllowed(block, event)
{
    if (!(event.hp > 0))
    {
        return false;
    }
    const brokenShakes = event.crit && block.critAlways;
    return brokenShakes || block.minShare <= 0 || !Number.isFinite(event.share)
        || event.share >= block.minShare;
}

function shakePx(block, event)
{
    if (!shakeAllowed(block, event))
    {
        return 0;
    }
    const known = Number.isFinite(event.share);
    const rows = known
        ? block.steps
        : block.hpSteps;
    const measure = known
        ? event.share
        : event.hp;
    const floor = known
        ? block.floorPx
        : 0;
    const reached = rows
        .filter((row) => measure >= (known ? row.minShare : row.minHp))
        .map((row) => row.px);
    return Math.min(block.maxPx, Math.max(floor, ...reached));
}

function holdMs(block, event)
{
    if (!(block.ms > 0) || !(event.hp > 0))
    {
        return 0;
    }
    const huge = Number.isFinite(event.share)
        && block.hugeMs > 0
        && event.share >= block.hugeShare;
    if (huge)
    {
        return block.hugeMs;
    }
    return event.hp >= block.minHp
        ? block.ms
        : 0;
}

const DERIVERS = {
    shake: (block, event) => ({
        ...block,
        px: shakePx(block, event),
    }),
    hitStop: (block, event) => ({
        ...block,
        holdMs: holdMs(block, event),
    }),
};

function derive(blocks, event)
{
    return Object.fromEntries(
        Object.entries(blocks).map(([kind, block]) => [
            kind,
            DERIVERS[kind]
                ? DERIVERS[kind](block, event)
                : block,
        ]),
    );
}

/**
 * ReactionEvent(fields) → the event a rule's `when` is judged against.
 * @param {object} fields The hit: hp lost, the target's max HP and any other `when` field.
 * @returns {object} The fields plus `share`, the HP share of max HP (null when max HP is unknown).
 */
export function ReactionEvent(fields)
{
    const { maxHp, ...rest } = fields;
    const share = maxHp > 0
        ? rest.hp / maxHp
        : null;
    return {
        ...rest,
        share,
    };
}

/**
 * resolveReaction(event, reactions, catalog) → the reaction one hit plays.
 * Every rule whose `when` holds applies top to bottom; a single kind keeps the last block, a
 * stack kind adds up, and a rule with `replace` drops what came before it.
 * @param {object} event A ReactionEvent.
 * @param {object[]} reactions The ordered rules.
 * @param {object} catalog The block kinds, defaults and vocab.
 * @returns {{ ms: number, easePower: number, blocks: object }} Blocks by kind, with the shake
 *   `px` and the hit-stop `holdMs` worked out for this hit.
 */
export function resolveReaction(event, reactions, catalog)
{
    let ms = catalog.defaults.ms;
    let blocks = {};
    for (const rule of reactions)
    {
        if (!ruleApplies(rule, event, catalog))
        {
            continue;
        }
        if (rule.replace)
        {
            blocks = {};
            ms = catalog.defaults.ms;
        }
        ms = Number.isFinite(rule.ms)
            ? rule.ms
            : ms;
        blocks = (rule.blocks ?? NO_ITEMS).reduce(
            (gathered, block) => addBlock(gathered, block, catalog),
            blocks,
        );
    }
    return {
        ms,
        easePower: catalog.vocab.easePower,
        blocks: derive(blocks, event),
    };
}

/**
 * withoutGatedKinds(resolved, catalog, isGateOn) → the reaction minus every kind a gate switches off.
 * @param {object} resolved A resolveReaction result.
 * @param {object} catalog The block kinds.
 * @param {function(string): boolean} isGateOn Whether a gate name is on (its setting blocks it).
 * @returns {object} The same reaction with the blocked kinds moved from `blocks` to `gated`.
 */
export function withoutGatedKinds(resolved, catalog, isGateOn)
{
    const entries = Object.entries(resolved.blocks);
    const isOpen = ([kind]) => !catalog.kinds[kind].gates.some(isGateOn);
    return {
        ...resolved,
        blocks: Object.fromEntries(entries.filter(isOpen)),
        gated: Object.fromEntries(entries.filter((entry) => !isOpen(entry))),
    };
}

function bellWeight(progress, peak, holdTo, power)
{
    if (!(progress > 0) || progress >= 1)
    {
        return 0;
    }
    if (progress <= peak)
    {
        const rise = progress / peak;
        return 1 - (1 - rise) ** power;
    }
    if (progress <= holdTo)
    {
        return 1;
    }
    const fall = (progress - holdTo) / (1 - holdTo);
    return (1 - fall) ** power;
}

function scaleTrack(block, progress, power)
{
    if (!block || !PIVOT.test(String(block.origin)))
    {
        return {
            scaleX: 1,
            scaleY: 1,
            origin: null,
        };
    }
    const weight = bellWeight(progress, block.peak, block.holdTo ?? block.peak, power);
    return {
        scaleX: 1 + (block.x - 1) * weight,
        scaleY: 1 + (block.y - 1) * weight,
        origin: block.origin,
    };
}

function offsetTrack(block, progress, power)
{
    if (!block)
    {
        return {
            dx: 0,
            dy: 0,
        };
    }
    const weight = bellWeight(progress, block.peak, block.holdTo, power);
    return {
        dx: block.dx * weight,
        dy: block.dy * weight,
    };
}

function tintTrack(block, progress)
{
    const on = Boolean(block) && progress < block.to;
    return {
        tint: on
            ? block.color
            : null,
        filter: on && block.filter
            ? block.filter
            : null,
        opacity: on
            ? block.opacity
            : 0,
    };
}

/**
 * sampleBodyTrack(resolved, progress) → how the figure's body looks at this 0..1 point of the reaction.
 * @param {object} resolved A resolveReaction result (gated or not).
 * @param {number} progress How far into the reaction, 0 to 1.
 * @returns {object} { tint, filter, scaleX, scaleY, origin, dx, dy }; a missing block is "no change".
 */
export function sampleBodyTrack(resolved, progress)
{
    const { blocks, easePower } = resolved;
    return {
        ...tintTrack(blocks.flash, progress),
        ...scaleTrack(blocks.scale, progress, easePower),
        ...offsetTrack(blocks.offset, progress, easePower),
    };
}

// Straight-line weight a CSS keyframe list has between its stops: 0, up to the peak, held, back to 0.
function stopWeight(progress, peak, holdTo)
{
    if (progress <= 0 || progress >= 1)
    {
        return 0;
    }
    if (progress < peak)
    {
        return progress / peak;
    }
    return progress <= holdTo
        ? 1
        : (1 - progress) / (1 - holdTo);
}

function placeableScale(block)
{
    return Boolean(block) && PIVOT.test(String(block.origin));
}

function stopsOf(offset, scale)
{
    const shares = [0, 1];
    for (const block of [offset, scale])
    {
        if (block)
        {
            shares.push(block.peak, block.holdTo ?? block.peak);
        }
    }
    return [...new Set(shares)].sort((first, second) => first - second);
}

/**
 * bodyKeyframes(resolved) → the offset and scale blocks as CSS keyframe stops, [] when neither moves.
 * @param {object} resolved A gated reaction.
 * @returns {{ share: number, dx: number, dy: number, x: number, y: number }[]} One row per stop.
 */
export function bodyKeyframes(resolved)
{
    const { offset } = resolved.blocks;
    const scale = placeableScale(resolved.blocks.scale)
        ? resolved.blocks.scale
        : null;
    if (!offset && !scale)
    {
        return [];
    }
    return stopsOf(offset, scale).map((share) =>
    {
        const push = offset
            ? stopWeight(share, offset.peak, offset.holdTo)
            : 0;
        const grow = scale
            ? stopWeight(share, scale.peak, scale.holdTo ?? scale.peak)
            : 0;
        return {
            share,
            dx: (offset?.dx ?? 0) * push + 0,
            dy: (offset?.dy ?? 0) * push + 0,
            x: 1 + ((scale?.x ?? 1) - 1) * grow,
            y: 1 + ((scale?.y ?? 1) - 1) * grow,
        };
    });
}

const PLACEHOLDER = /\{(\w+)\}/g;

export function fillTemplate(text, values)
{
    return text.replace(PLACEHOLDER, (match, key) => values[key]);
}

function inRange(value, param)
{
    const aboveMin = !Number.isFinite(param.min) || value >= param.min;
    const belowMax = !Number.isFinite(param.max) || value <= param.max;
    return Number.isFinite(value) && aboveMin && belowMax;
}

const isText = (value) => String(value) === value;

function isRows(value, type, vocab)
{
    return Array.isArray(value)
        && value.every((row) => vocab.rowFields[type].every((field) => Number.isFinite(row[field])));
}

const TYPE_CHECKS = {
    number: inRange,
    share: inRange,
    text: isText,
    color: isText,
    pivot: (value) => PIVOT.test(String(value)),
    boolean: (value) => value === true || value === false,
    angleOrAway: (value, param, vocab) => value === vocab.away || Number.isFinite(value),
    stepsByShare: (value, param, vocab) => isRows(value, param.type, vocab),
    stepsByHp: (value, param, vocab) => isRows(value, param.type, vocab),
};

function valueIssue(rule, block, name, catalog)
{
    const param = catalog.kinds[block.kind].params[name];
    if (!param)
    {
        return fillTemplate(catalog.issues.param, {
            rule: rule.id,
            kind: block.kind,
            param: name,
        });
    }
    if (TYPE_CHECKS[param.type](block[name], param, catalog.vocab))
    {
        return null;
    }
    const range = Number.isFinite(param.min)
        ? fillTemplate(catalog.issues.range, param)
        : '';
    return fillTemplate(catalog.issues.value, {
        rule: rule.id,
        kind: block.kind,
        param: name,
        type: param.type,
        range,
    });
}

function blockIssues(rule, block, catalog)
{
    if (!catalog.kinds[block.kind])
    {
        return [fillTemplate(catalog.issues.kind, {
            rule: rule.id,
            kind: block.kind,
        })];
    }
    const names = Object.keys(block).filter((name) => name !== catalog.vocab.kindKey);
    const found = names.map((name) => valueIssue(rule, block, name, catalog));
    const ordering = (catalog.kinds[block.kind].atLeast ?? [])
        .filter((check) => block[check.param] < block[check.than])
        .map((check) => fillTemplate(catalog.issues[check.issue], {
            rule: rule.id,
            kind: block.kind,
            ...check,
        }));
    return [
        ...found,
        ...ordering,
    ];
}

function ruleIssues(rule, catalog)
{
    const blocks = Array.isArray(rule.blocks)
        ? rule.blocks
        : null;
    const msIssue = rule.ms !== undefined && !(rule.ms > 0)
        ? fillTemplate(catalog.issues.ruleMs, { rule: rule.id })
        : null;
    if (!blocks)
    {
        return [fillTemplate(catalog.issues.ruleBlocks, { rule: rule.id })];
    }
    return [
        msIssue,
        ...blocks.flatMap((block) => blockIssues(rule, block, catalog)),
    ];
}

/**
 * hitReactionIssues(reactions, catalog) → the problems in the authored rules; [] is valid.
 * @param {object[]} reactions The ordered rules.
 * @param {object} catalog The block kinds, vocab and issue texts.
 * @returns {string[]} One sentence per problem, each naming its rule and block.
 */
export function hitReactionIssues(reactions, catalog)
{
    return reactions
        .flatMap((rule) => ruleIssues(rule, catalog))
        .filter(Boolean);
}
