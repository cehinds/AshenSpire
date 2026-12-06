// Debug actions, the engine's half: one command that does what a person at a debug console would,
// through the engine's own opcodes and card-zone moves, so it makes events, causes and replays like
// any other command. What each action does is src/engine/debugActions.json.
import { debugActions as registry } from '../content/generated/debugActions.js';
import { MoveCardsById } from './cardZones.js';
import { StatusState } from './statuses.js';

const ARG_MARK = '$';
const PILE_NAMES = ['draw', 'hand', 'discard', 'exhaust'];
const NONE = 0;
const CAPTURED_PREFIX = 'captured.';
const PATH_SEPARATOR = '.';
const NEGATIVE = 'negative';
const POSITIVE = 'positive';
const { holeOpen, holeClose } = registry.refusals;

function isPlainObject(value)
{
    return value !== undefined && Object.getPrototypeOf(value) === Object.prototype;
}

function filled(text, values)
{
    return Object.entries(values).reduce(
        (result, [name, value]) => result.replaceAll(holeOpen + name + holeClose, value),
        text,
    );
}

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
        if (rule.clamp !== undefined)
        {
            derived[name] = Math.max(NONE, Math.min(Number(args[rule.clamp]), target[rule.max]));
            return;
        }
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

function pathValue(root, path)
{
    return path.split(PATH_SEPARATOR).reduce((value, key) => value?.[key], root);
}

function valueOf(template, scope)
{
    if (typeof template === 'string' && template.startsWith(ARG_MARK))
    {
        const name = template.slice(ARG_MARK.length);
        if (name.startsWith(CAPTURED_PREFIX))
        {
            return pathValue(scope.captured, name.slice(CAPTURED_PREFIX.length));
        }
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
    return Object.fromEntries(
        Object.entries(template)
            .map(([key, value]) => [key, valueOf(value, scope)]),
    );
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
        combat.enemies.filter((enemy) => enemy.alive).forEach((enemy) =>
            runEffect(
                combat,
                step,
                {
                    ...scope,
                    entity: enemy,
                },
                hooks,
            )
        );
        return;
    }
    if (step.zoneMove)
    {
        const { pile } = instanceOf(combat, scope.args.cardInstanceId);
        const { to, position } = step.zoneMove;
        MoveCardsById(combat, [scope.args.cardInstanceId], pile, to, position);
        return;
    }
    if (step.call)
    {
        hooks.calls[step.call](combat, scope, step);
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

function checkArg(combat, name, kind, value)
{
    const refuse = (what) =>
    {
        throw new Error(`Argument '${name}' must be ${what}`);
    };
    if (typeof kind === 'object' && kind.type === 'number')
    {
        if (kind.belowMinRefusal && Number.isInteger(value) && value < kind.min)
        {
            throw new Error(registry.refusals[kind.belowMinRefusal]);
        }
        const ok = typeof value === 'number' && Number.isFinite(value)
            && (!kind.whole || Number.isInteger(value)) && value >= kind.min && value <= kind.max;
        return ok || refuse(`a whole number from ${kind.min} to ${kind.max}`);
    }
    const checks = {
        fighter: () => [combat.player, ...(combat.enemies ?? [])].some((own) => own?.id === value),
        instance: () => PILE_NAMES.some((pile) => (
            combat.piles[pile].some((own) => own.instanceId === value)
        )),
        status: () => typeof value === 'string' && combat.registries.statuses.has(value),
        card: () => typeof value === 'string' && combat.registries.cards.has(value),
        pile: () => registry.argTypes.piles.includes(value),
        flagOrNull: () => value === null || typeof value === 'boolean',
        listOrNull: () => value === null || Array.isArray(value),
        objectOrNull: () => value === null || isPlainObject(value),
    };
    return !Object.hasOwn(checks, kind) || checks[kind]() || refuse(`a known ${kind}`);
}

function checkArgs(combat, spec, args)
{
    Object.entries(spec.args ?? {}).forEach(([name, kind]) => (
        checkArg(combat, name, kind, args[name])
    ));
}

/** The named action of a debug command; throws on an unknown id. */
export function DebugActionSpec(id)
{
    const spec = Object.hasOwn(registry.actions, id)
        ? registry.actions[id]
        : null;
    if (!spec)
    {
        throw new Error(`Unknown debug action '${id}'`);
    }
    return spec;
}

/** The refusal for forcing a move while another is charging. */
export function ChargingRefusal(move, charging)
{
    return filled(registry.refusals.charging, {
        move,
        charging,
    });
}

/**
 * Runs the action of a debugAction intent. `hooks` is { drain(combat), calls }: the engine's queue
 * drain and its named calls (forceMove, upgradeInstance, downgradeInstance).
 */
export function RunDebugAction(combat, intent, hooks)
{
    const spec = DebugActionSpec(intent.action);
    checkArgs(combat, spec, intent.args ?? {});
    const scope = scopeOf(combat, spec, intent.args ?? {});
    spec.steps.forEach((step) => runStep(combat, spec, step, scope, hooks));
    // Whatever the action queued (a draw on exhaust, a counter's block) resolves inside this
    // command, once, for every kind of step; it waits while a choice is open.
    hooks.settle(combat);
}

// What the fight holds now of what an action will change, as the capture of its spec says.
function capturedValues(combat, spec, args, scope)
{
    return Object.fromEntries(
        Object.entries(spec.capture ?? {}).map(([name, rule]) =>
        {
            if (rule.fighter)
            {
                return [name, scope.entity[rule.fighter]];
            }
            if (rule.status)
            {
                return [name, StatusState(scope.entity, valueOf(rule.status, scope))];
            }
            const { card } = instanceOf(combat, args.cardInstanceId);
            return [
                name,
                Object.fromEntries(rule.instance.map((field) => [
                    field,
                    card[field] === undefined
                        ? null
                        : structuredClone(card[field]),
                ])),
            ];
        }),
    );
}

/**
 * The debugAction intent that puts back what this one changes, worked out before it runs, or
 * null.
 */
export function RevertOf(combat, intent)
{
    const spec = DebugActionSpec(intent.action);
    if (!spec.revert)
    {
        return null;
    }
    const args = intent.args ?? {};
    const scope = scopeOf(combat, spec, args);
    scope.captured = capturedValues(combat, spec, args, scope);
    return {
        type: registry.intentType,
        action: spec.revert.action,
        args: valueOf(spec.revert.args, scope),
    };
}

/** True when the intent is a debug action. */
export function IsDebugAction(intent)
{
    return intent?.type === registry.intentType;
}

export { NEGATIVE, POSITIVE };
