// Passive & conditional modifier rows for Equipment & Relics, built from the card inspector's
// parts: one dense line per modifier (target chip, op chip, stepper, + when, × on hover) and its
// condition tree as indented rows under it.
import { FieldRenderer } from '../fieldRenderer.js';
import { DomEvent, DomTag } from '../../studio/kit/dom.js';
import inspector from '../../studio/workspace/config/inspector.json' with { type: 'json' };
import { El } from '../../studio/workspace/kit/el.js';
import { BlankLeaf } from '../../studio/workspace/inspector/conditionModel.js';
import conditionRegistry from '../../studio/workspace/inspector/conditionRegistry.json' with { type: 'json' };
import { LoadInspectorParts } from './inspectorParts.js';
import config from './modifiersField.json' with { type: 'json' };

const { text } = config;
const classes = {
    ...conditionRegistry.classes,
    grow: inspector.classes.grow,
    remove: inspector.classes.remove,
};

function statChoices(field, context)
{
    let attributeIds = [];
    try
    {
        attributeIds = context?.options?.(field?.from || config.attributesSource) || [];
    }
    catch
    {
        attributeIds = [];
    }
    return attributeIds.map((id) => (
        {
            value: config.statPrefix + id,
            label: text.statLabelPrefix + id,
        }
    ));
}

function setCondition(mod, condition)
{
    if (condition)
    {
        mod.if = condition;
        return;
    }
    delete mod.if;
}

function readDelta(mod)
{
    return mod.delta ?? mod.amount ?? mod.value ?? config.defaultDelta;
}

function writeDelta(mod, next)
{
    mod.delta = next;
    delete mod.amount;
    delete mod.value;
}

function writeOp(mod, op)
{
    if (op === config.defaultOp)
    {
        delete mod.op;
        return;
    }
    mod.op = op;
}

function modifierChips(parts, mod, targets, redraw)
{
    const target = parts.choiceChip.ChoiceChip({
        choices: targets,
        current: mod.target || config.defaultTarget,
        shown: text.targetPlaceholder,
        tip: text.targetTip,
        placeholder: text.targetSearch,
        onPick: (picked) =>
        {
            mod.target = picked;
            redraw();
        },
    });
    const op = parts.choiceChip.ChoiceChip({
        choices: config.ops,
        current: mod.op || config.defaultOp,
        shown: text.opPlaceholder,
        tip: text.opTip,
        placeholder: text.opSearch,
        onPick: (picked) =>
        {
            writeOp(mod, picked);
            redraw();
        },
    });
    const delta = parts.stepper.InlineNumberStepper({
        value: Number(readDelta(mod)),
        range: config.deltaRange,
        signed: true,
        title: text.deltaTip,
        onChange: (next) =>
        {
            writeDelta(mod, next);
            redraw();
        },
    });
    return [target, op, delta];
}

function whenLink(parts, mod, redraw)
{
    return parts.ui.AddLink(
        text.when,
        text.whenTip,
        () =>
        {
            const kinds = conditionRegistry.contexts[config.conditionContext].kinds;
            setCondition(mod, BlankLeaf(kinds[0]));
            redraw();
        },
    );
}

function modifierLine(parts, mod, targets, handlers)
{
    const line = El(DomTag.Div, classes.row);
    line.append(
        ...modifierChips(parts, mod, targets, handlers.redraw),
        El(DomTag.Span, classes.grow),
    );
    if (!mod.if)
    {
        line.append(whenLink(parts, mod, handlers.redraw));
    }
    const remove = El(DomTag.Button, classes.remove, text.remove);
    remove.title = text.removeTip;
    remove.addEventListener(DomEvent.Click, handlers.onRemove);
    line.append(remove);
    return line;
}

function conditionRows(parts, mod, redraw)
{
    if (!mod.if)
    {
        return [];
    }
    const children = El(DomTag.Div, classes.children);
    children.append(...parts.conditionTree.ConditionNodes(mod.if, {
        contextId: config.conditionContext,
        onChange: (next) =>
        {
            setCondition(mod, next);
            redraw();
        },
        onRemove: () =>
        {
            setCondition(mod, undefined);
            redraw();
        },
    }));
    return [children];
}

/** Renders modifiers[] as dense one-line rows with the condition tree indented beneath. */
export class ModifiersFieldRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const rows = Array.isArray(value) ? structuredClone(value) : [];
        const targets = [...statChoices(field, context), ...config.fixedTargets];
        const host = El(DomTag.Div, classes.tree);
        const draw = (parts) =>
        {
            const redraw = () =>
            {
                context.onChange(rows.length
                    ? structuredClone(rows)
                    : (field.omitEmpty ? undefined : []));
                draw(parts);
            };
            const addRow = parts.ui.AddLink(
                text.add,
                text.addTip,
                () =>
                {
                    rows.push({
                        target: targets[0]?.value || config.defaultTarget,
                        delta: config.defaultDelta,
                    });
                    redraw();
                },
            );
            host.replaceChildren(addRow, ...rows.flatMap((mod, index) => (
                [
                    modifierLine(parts, mod, targets, {
                        redraw,
                        onRemove: () =>
                        {
                            rows.splice(index, 1);
                            redraw();
                        },
                    }),
                    ...conditionRows(parts, mod, redraw),
                ]
            )));
        };
        LoadInspectorParts().then(draw).catch(() => undefined);
        return host;
    }
}
