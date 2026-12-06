// Debug actions, the engine's half: one command that does what a person at a debug console would,
// through the engine's own opcodes and card-zone moves, so it makes events, causes and replays like
// any other command. What each action does is src/engine/debugActions.json.
import registry from './debugActions.json' with { type: 'json' };
import { MoveCardsById } from './cardZones.js';

const ARG_MARK = '$';
const PILE_NAMES = ['draw', 'hand', 'discard', 'exhaust'];
const NONE = 0;
const NEGATIVE = 'negative';
const POSITIVE = 'positive';

function fighterOf(combat, id)
{
    const found = [combat.player, ...(combat.enemies ?? [])].find((own) => own?.id === id);
    if (!found)
    {
        throw new Error(`No fighter '${id}'`);
    }
    return found;
}

function instanceOf(combat, id)
{
    for (const name of PILE_NAMES)
    {
        const card = combat.piles[name].find((own) => own.instanceId === id);
        if (card)
        {
            return {
                card,
                pile: name,
            };
        }
    }
    throw new Error(`No card '${id}' in play`);
}

function derivedValues(combat, spec, args, target)
{
    const derived = {};
    Object.entries(spec.derive ?? {}).forEach(([name, rule]) =>
    {
        if (rule.set !== undefined)
        {
            const wanted = Math.min(Number(args[rule.set]), target[rule.max]);
            derived[name] = Math.max(NONE, wanted) - target[rule.field];
            return;
        }
        derived[name] = instanceOf(combat, args[rule.instance]).card[rule.field];
    });
    return derived;
}

function valueOf(template, scope)
{
    if (typeof template === 'string' && template.startsWith(ARG_MARK))
    {
        const name = template.slice(ARG_MARK.length);
        return name in scope.derived
            ? scope.derived[name]
            : scope.args[name];
    }
    if (Array.isArray(template) || template === null || typeof template !== 'object')
    {
        return template;
    }
    if (template.abs !== undefined)
    {
        return Math.abs(scope.derived[template.abs]);
    }
    if (template.entity !== undefined)
    {
        return scope.entity[template.entity];
    }
    if (template.missing !== undefined)
    {
        const [maximum, current] = template.missing;
        return Math.max(NONE, scope.entity[maximum] - scope.entity[current]);
    }
    return Object.fromEntries(Object.entries(template)
        .map(([key, value]) => [key, valueOf(value, scope)]));
}

function runEffect(combat, step, scope, hooks)
{
    const entity = scope.entity;
    const effect = valueOf(step.effect, scope);
    if (effect.target === 'enemy' && entity === combat.player)
    {
        effect.target = 'self';
    }
    combat.enqueue({
        effect,
        source: combat.player,
        owner: combat.player,
        target: entity,
        meta: { debug: true },
    });
    hooks.drain(combat);
}

function runStep(combat, spec, step, scope, hooks)
{
    if (step.when)
    {
        const sign = Math.sign(scope.derived[step.of]);
        const wanted = step.when === NEGATIVE
            ? -1
            : 1;
        if (sign !== wanted)
        {
            return;
        }
    }
    if (step.forEach)
    {
        combat.enemies.filter((enemy) => enemy.alive).forEach((enemy) => runEffect(
            combat,
            step,
            {
                ...scope,
                entity: enemy,
            },
            hooks,
        ));
        return;
    }
    if (step.zoneMove)
    {
        const { pile } = instanceOf(combat, scope.args.cardInstanceId);
        MoveCardsById(combat, [scope.args.cardInstanceId], pile, step.zoneMove.to, step.zoneMove.position);
        return;
    }
    if (step.call)
    {
        hooks.calls[step.call](combat, scope);
        return;
    }
    runEffect(combat, step, scope, hooks);
}

function scopeOf(combat, spec, args)
{
    const target = spec.targetArg
        ? fighterOf(combat, args[spec.targetArg])
        : combat.player;
    return {
        args,
        entity: target,
        derived: derivedValues(combat, spec, args, target),
        combat,
    };
}

/** The named action of a debug command; throws on an unknown id. */
export function DebugActionSpec(id)
{
    const spec = registry.actions[id];
    if (!spec)
    {
        throw new Error(`Unknown debug action '${id}'`);
    }
    return spec;
}

/**
 * Runs the action of a debugAction intent. `hooks` is { drain(combat), calls }: the engine's queue
 * drain and its named calls (forceMove, upgradeInstance, downgradeInstance).
 */
export function RunDebugAction(combat, intent, hooks)
{
    const spec = DebugActionSpec(intent.action);
    const scope = scopeOf(combat, spec, intent.args ?? {});
    spec.steps.forEach((step) => runStep(combat, spec, step, scope, hooks));
}

/** The debugAction intent that takes this one back, worked out before it runs, or null. */
export function RevertOf(combat, intent)
{
    const spec = DebugActionSpec(intent.action);
    if (!spec.revert)
    {
        return null;
    }
    const args = intent.args ?? {};
    const scope = scopeOf(combat, spec, args);
    const was = (field) => scope.entity[field];
    const statusHeld = (status) => scope.entity.statuses?.[status]?.stacks ?? NONE;
    const revertArgs = Object.fromEntries(Object.entries(spec.revert.args).map(([name, value]) =>
    {
        if (value?.was === 'status')
        {
            return [name, statusHeld(args.status)];
        }
        if (value?.was)
        {
            return [name, was(value.was)];
        }
        return [name, valueOf(value, scope)];
    }));
    return {
        type: registry.intentType,
        action: spec.revert.action,
        args: revertArgs,
    };
}

/** True when the intent is a debug action. */
export function IsDebugAction(intent)
{
    return intent?.type === registry.intentType;
}

export { NEGATIVE, POSITIVE };
