import { TriggerOptionSources, TriggerPredicateRows } from '../../../engineAdapter.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Feedback, Field, Input, Report, Select } from '../authorControls.js';
import { RuleProblems } from '../ruleSimulation.js';
import author from '../authoring.json' with { type: 'json' };
import config from './debug.json' with { type: 'json' };
import { EffectInputs } from './expressions.js';

const {
    styles,
    types,
    words,
} = config;
const predicates = new Map(TriggerPredicateRows().map(row => [row.id, row.arguments]));
const options = TriggerOptionSources();

function choices(port)
{
    if (port.type === types.boolean)
    {
        return config.truth;
    }
    return port.values ?? options[port.source]?.values;
}

function control(port, value)
{
    const values = choices(port);
    if (values?.length)
    {
        const entries = values.map(item => ({ value: String(item), label: String(item) }));
        if (!port.required)
        {
            entries.unshift({ value: '', label: words.missing });
        }
        return Select(entries, String(value ?? ''));
    }
    const numeric = port.type === types.number || port.type === types.integer;
    const input = Input(
        value ?? '',
        numeric
            ? author.types.number
            : author.types.text,
    );
    if (port.type === types.number)
    {
        input.step = config.optionalStep;
    }
    input.placeholder = words.missing;
    return input;
}

function read(port, field)
{
    if (!field.reportValidity())
    {
        throw new Error(words.incomplete);
    }
    if (!field.value && !port.required)
    {
        return undefined;
    }
    if (port.type === types.number || port.type === types.integer)
    {
        return field.valueAsNumber;
    }
    if (port.type === types.boolean)
    {
        return field.value === String(true);
    }
    return field.value;
}

function commit(
    context,
    port,
    field,
)
{
    const {
        view,
        key,
        edit,
    } = context;
    const value = read(port, field);
    const rules = structuredClone(view.card.triggers);
    const node = key.split(config.path).reduce((parent, part) => parent[part], rules);
    if (value === undefined)
    {
        delete node[port.name];
    }
    else
    {
        node[port.name] = value;
    }
    const issues = RuleProblems(rules);
    if (issues.length)
    {
        throw new Error(issues.join(author.line));
    }
    edit(card =>
    {
        card.triggers = rules;
    });
}

function linked(port)
{
    const type = port.type === types.predicate
        ? words.conditionLink
        : port.type;
    const name = port.type === types.effects
        ? words.nested
        : type;
    return El(
        DomTag.Span,
        styles.typed,
        [port.name, name].join(author.arrow),
    );
}

function property(context, port)
{
    const value = context.node[port.name];
    const label = [port.name, port.source ?? port.type].join(author.separator);
    if (value !== null && typeof value === typeof {})
    {
        return linked(port);
    }
    const field = control(port, value);
    field.required = port.required;
    field.addEventListener(DomEvent.Change, () =>
    {
        try
        {
            commit(
                context,
                port,
                field,
            );
        }
        catch (error)
        {
            Report(
                context.feedback,
                error.message,
                true,
            );
            field.value = value ?? '';
        }
    });
    return Field(label, field);
}

function available(node, port)
{
    // Composite inputs are managed by their own editors. Don't replace their objects with text.
    if (Object.hasOwn(node, port.name))
    {
        return true;
    }
    return port.type === types.boolean || port.type === types.number
        || port.type === types.integer || choices(port)?.length;
}

function inputsOf(node)
{
    const inputs = node.p
        ? predicates.get(node.p)
        : EffectInputs(node.op);
    return inputs?.filter(port => available(node, port)) ?? [];
}

/**
 * Create property controls from the same type and choice definitions used by the engine.
 * @param {object} view Current graph session.
 * @param {object} node Action or predicate from the current draft.
 * @param {Function} edit Shared undoable revision.
 * @returns {HTMLElement[]} Measured values and editable primitive inputs.
 */
export function Ports(
    view,
    node,
    edit,
)
{
    const key = view.monitor.paths.get(node);
    if (!key)
    {
        return [];
    }
    const ports = inputsOf(node);
    const badge = view.monitor.badge(node);
    if (!ports.length)
    {
        return [badge];
    }
    const panel = El(DomTag.Details, styles.port);
    const grid = El(DomTag.Div, styles.inputGrid);
    const feedback = Feedback();
    const context = {
        key,
        edit,
        view,
        node,
        feedback,
    };
    grid.append(...ports.map(port => property(context, port)));
    panel.append(
        El(
            DomTag.Summary,
            '',
            [words.properties, ports.length].join(author.space),
        ),
        grid,
        feedback,
    );
    return [badge, panel];
}
