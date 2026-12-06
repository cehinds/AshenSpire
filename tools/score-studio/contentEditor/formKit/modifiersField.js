// Structured passive & conditional modifier editor for Equipment & Relics (no raw JSON typing).
import { El, Option } from '../dom.js';
import { FieldRenderer, NUMBER_TYPE, TEXT_TYPE } from '../fieldRenderer.js';
import config from './modifiersField.json' with { type: 'json' };

function buildTargetChoices(context)
{
    let attrIds = [];
    try
    {
        attrIds = context?.options?.('attributes') || [];
    }
    catch
    {
        attrIds = [];
    }
    const statChoices = (attrIds || []).map((id) => ({
        value: config.statPrefix + id,
        label: config.text.statLabelPrefix + id,
    }));
    return [...statChoices, ...config.fixedTargets];
}

function makeSelect(choices, current, className, onChange)
{
    const known = choices.some((c) => c.value === current);
    const list = known || !current
        ? choices
        : [{ value: current, label: current }, ...choices];
    const select = El('select', {
        className,
        on: { change: () => onChange(select.value) },
    }, list.map((c) => Option(c.label, c.value)));
    select.value = current || list[0]?.value || '';
    return select;
}

function conditionKindOf(mod)
{
    return mod?.if?.p || '';
}

function conditionArgOf(mod)
{
    const kind = conditionKindOf(mod);
    const field = config.conditionFields[kind];
    return field ? String(mod.if[field] || '') : '';
}

function setCondition(mod, kind, value)
{
    if (!kind)
    {
        delete mod.if;
        return;
    }
    const field = config.conditionFields[kind];
    mod.if = field ? { p: kind, [field]: value } : { p: kind };
}

/** Renders modifiers[] as structured Target · Op · Delta · Condition rows. */
export class ModifiersFieldRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const rows = Array.isArray(value) ? structuredClone(value) : [];
        const targets = buildTargetChoices(context);
        const emit = () =>
        {
            const next = rows.length
                ? structuredClone(rows)
                : (field.omitEmpty ? undefined : []);
            context.onChange(next);
        };
        const buildRow = (mod, index) =>
        {
            const targetSel = makeSelect(
                targets,
                mod.target || config.defaultTarget,
                `${this.classes.control} ${config.classes.target}`,
                (val) =>
                {
                    mod.target = val;
                    emit();
                },
            );
            const opSel = makeSelect(
                config.ops,
                mod.op || config.defaultOp,
                `${this.classes.control} ${config.classes.op}`,
                (val) =>
                {
                    if (val === config.defaultOp)
                    {
                        delete mod.op;
                    }
                    else
                    {
                        mod.op = val;
                    }
                    emit();
                },
            );
            const deltaInput = El('input', {
                className: `${this.classes.control} ${config.classes.delta}`,
                attributes: { type: NUMBER_TYPE, step: 'any' },
                on: {
                    input: () =>
                    {
                        const n = Number(deltaInput.value);
                        if (Number.isFinite(n))
                        {
                            mod.delta = n;
                            emit();
                        }
                    },
                },
            });
            deltaInput.value = String(mod.delta ?? config.defaultDelta);
            const condArgInput = El('input', {
                className: `${this.classes.control} ${config.classes.condValue}`,
                attributes: {
                    type: TEXT_TYPE,
                    placeholder: config.text.conditionPlaceholder,
                },
                on: {
                    input: () =>
                    {
                        setCondition(mod, condSel.value, condArgInput.value.trim());
                        emit();
                    },
                },
            });
            condArgInput.value = conditionArgOf(mod);
            condArgInput.hidden = !conditionKindOf(mod);
            const condSel = makeSelect(
                config.conditions,
                conditionKindOf(mod),
                `${this.classes.control} ${config.classes.cond}`,
                (val) =>
                {
                    condArgInput.hidden = !val;
                    setCondition(mod, val, condArgInput.value.trim());
                    emit();
                },
            );
            return this.Row(
                [targetSel, opSel, deltaInput, condSel, condArgInput],
                () =>
                {
                    rows.splice(index, 1);
                    emit();
                    context.refresh();
                },
            );
        };
        return this.RowList(
            rows.map(buildRow),
            () =>
            {
                rows.push({
                    target: targets[0]?.value || config.defaultTarget,
                    delta: config.defaultDelta,
                });
                emit();
                context.refresh();
            },
        );
    }
}
