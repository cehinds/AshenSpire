import { Identifier, Named, Record } from '../../../../../engine/core/projects/settings.js';
import config from './resources.json' with { type: 'json' };

const { words } = config;
const whole = Number.isSafeInteger;

function validAction(action)
{
    return Named(action.name) && whole(action.delta) && action.delta !== 0
        && whole(action.base) && whole(action.factor);
}

/** Check the shape before the editor attempts to traverse imported JSON. */
export function Editable(rows)
{
    return Array.isArray(rows) && rows.length > 0 && rows.every(row =>
        Record(row) && Array.isArray(row.actions) && row.actions.every(Record));
}

/** Validate IDs before resolving cross-resource score inputs. */
export function Validate({ settings })
{
    const rows = settings.definitions;
    if (!Editable(rows))
    {
        return [words.repair];
    }
    const ids = new Set(rows.map(row => row.id));
    const issues = [];
    if (ids.size !== rows.length || rows.some(row => !Identifier(row.id) || !Named(row.name)))
    {
        issues.push(words.nameIssue);
    }
    for (const row of rows)
    {
        const add = message => issues.push([row.name, message].join(words.join));
        if (![row.min, row.start, row.max].every(whole) || row.min >= row.max
            || row.start < row.min || row.start > row.max)
        {
            add(words.range);
        }
        if (!config.control.some(item => item.value === row.control)
            || !config.overflow.some(item => item.value === row.overflow))
        {
            add(words.selection);
        }
        if (!row.actions.length || !row.actions.every(validAction))
        {
            add(words.actionIssue);
        }
        for (const action of row.actions)
        {
            if (!ids.has(action.variable))
            {
                add([action.name, words.unknown, action.variable].join(words.join));
            }
        }
    }
    return issues;
}

/** A positive sign denotes a gain everywhere, including the score trace. */
export function Signed(value)
{
    return value > 0
        ? words.plus + value
        : String(value);
}

/** Format the same expression in the inspector and the transaction receipt. */
export function Formula(action, input)
{
    return [action.base, words.colon, action.factor, words.times, input].join('');
}

function scoreOf(action, balances)
{
    const input = balances.get(action.variable);
    const product = action.factor * input;
    const points = action.base + product;
    const name = [action.variable, words.left, input, words.right].join('');
    const trace = [Formula(action, name), points].join(words.equals);
    return { points, trace, safe: whole(product) && whole(points) };
}

/** Return a bounded run with no reference to the editor draft. */
export function Simulation(settings)
{
    let balances = new Map(settings.definitions.map(row => [row.id, row.start]));
    let score = 0;
    const history = [];
    const trace = [];

    function log(message)
    {
        trace.unshift(message);
        trace.length = Math.min(trace.length, settings.history);
        return message;
    }

    function commit(row, next, nextScore, label, reason)
    {
        const movement = [balances.get(row.id), next].join(words.arrow);
        const text = [row.name, label, movement, reason].filter(Boolean).join(words.join);
        history.push({ balances, score, label });
        if (history.length > settings.history)
        {
            history.shift();
        }
        balances = new Map(balances).set(row.id, next);
        score = nextScore;
        return log(text);
    }

    function use(row, action)
    {
        const amount = balances.get(row.id);
        const raw = amount + action.delta;
        const next = Math.min(row.max, raw);
        const label = [action.name, Signed(action.delta)].join(words.space);
        const fail = reason => log([words.blocked, row.name, label, reason].join(words.join));
        if (raw < row.min)
        {
            return fail(words.enough);
        }
        if (raw > row.max && row.overflow === config.policy.reject)
        {
            return fail(words.excess);
        }
        if (next === amount)
        {
            return fail(words.zero);
        }
        const reward = scoreOf(action, balances);
        const total = score + reward.points;
        if (!reward.safe || !whole(total))
        {
            return fail(words.safe);
        }
        const reason = raw > next
            ? [words.cap, reward.trace].join(words.join)
            : reward.trace;
        return commit(row, next, total, label, reason);
    }

    return {
        trace,
        use,
        read: row => balances.get(row.id),
        score: () => score,
        canUndo: () => Boolean(history.length),
        set(row, value)
        {
            if (!whole(value) || value < row.min || value > row.max)
            {
                return log(words.bounds);
            }
            if (balances.get(row.id) === value)
            {
                return log(words.zero);
            }
            return commit(row, value, score, words.manual);
        },
        undo()
        {
            const previous = history.pop();
            if (!previous)
            {
                return log(words.zero);
            }
            balances = previous.balances;
            score = previous.score;
            return log([words.undoMessage, previous.label].join(words.space));
        },
    };
}
