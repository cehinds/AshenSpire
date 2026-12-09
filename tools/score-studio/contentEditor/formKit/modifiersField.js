// Structured passive & conditional modifier editor for Equipment & Relics (no raw JSON typing).
import { El, Option } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { DomTag, InputType } from '../../studio/kit/dom.js';
import config from './modifiersField.json' with { type: 'json' };

function buildTargetChoices(field, context)
{
    let attrIds = [];
    try
    {
        attrIds = context?.options?.(field?.from || config.attributesSource) || [];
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
    const select = El(DomTag.Select, {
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
    const base = mod.if && mod.if.p === kind ? { ...mod.if } : { p: kind };
    if (field)
    {
        base[field] = value;
    }
    mod.if = base;
}

function readDelta(mod)
{
    return mod.delta ?? mod.amount ?? mod.value ?? config.defaultDelta;
}

function writeDelta(mod, raw)
{
    const trimmed = String(raw ?? '').trim();
    if (!trimmed)
    {
        return false;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num))
    {
        return false;
    }
    mod.delta = num;
    delete mod.amount;
    delete mod.value;
    return true;
}

function buildConditionControls(classes, mod, emit)
{
    const kind = conditionKindOf(mod);
    const argInput = El(DomTag.Input, {
        className: `${classes.control} ${config.classes.condValue}`,
        attributes: {
            type: InputType.text,
            placeholder: config.text.conditionPlaceholder,
        },
        on: {
            input: () =>
            {
                setCondition(mod, condSel.value, argInput.value.trim());
                emit();
            },
        },
    });
    argInput.value = conditionArgOf(mod);
    argInput.hidden = !kind || !config.conditionFields[kind];
    const condSel = makeSelect(
        config.conditions,
        kind,
        `${classes.control} ${config.classes.cond}`,
        (val) =>
        {
            const hasField = Boolean(val && config.conditionFields[val]);
            argInput.hidden = !hasField;
            setCondition(mod, val, argInput.value.trim());
            emit();
        },
    );
    return [condSel, argInput];
}

function buildModifierInputs(classes, targets, mod, emit)
{
    const targetSel = makeSelect(
        targets,
        mod.target || config.defaultTarget,
        `${classes.control} ${config.classes.target}`,
        (val) =>
        {
            mod.target = val;
            emit();
        },
    );
    const opSel = makeSelect(
        config.ops,
        mod.op || config.defaultOp,
        `${classes.control} ${config.classes.op}`,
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
    const deltaInput = El(DomTag.Input, {
        className: `${classes.control} ${config.classes.delta}`,
        attributes: { type: InputType.number, step: 'any' },
        on: {
            input: () =>
            {
                if (writeDelta(mod, deltaInput.value))
                {
                    emit();
                }
            },
        },
    });
    deltaInput.value = String(readDelta(mod));
    return [targetSel, opSel, deltaInput, ...buildConditionControls(classes, mod, emit)];
}

/** Renders modifiers[] as structured Target · Op · Delta · Condition rows. */
export class ModifiersFieldRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const rows = Array.isArray(value) ? structuredClone(value) : [];
        const targets = buildTargetChoices(field, context);
        const emit = () =>
        {
            const next = rows.length
                ? structuredClone(rows)
                : (field.omitEmpty ? undefined : []);
            context.onChange(next);
        };
        const rowNodes = rows.map((mod, index) => this.Row(
            buildModifierInputs(this.classes, targets, mod, emit),
            () =>
            {
                rows.splice(index, 1);
                emit();
                context.refresh();
            },
        ));
        return this.RowList(rowNodes, () =>
        {
            rows.push({
                target: targets[0]?.value || config.defaultTarget,
                delta: config.defaultDelta,
            });
            emit();
            context.refresh();
        });
    }
}
