// An ordered list of blocks: each block names its kind from a catalog file and shows only that
// kind's settings, typed by `paramInputs[<setting type>]`. A new block starts at the catalog's
// defaults. Field config: `methods: { file, path, labelKey }` (the catalog), `methodKey` (the
// key that names the kind), `paramInputs`, `paramInputsByParam` (`<kind>.<setting>`), `reorder`.
import { Button, El, Option } from '../dom.js';
import { GetFieldValue } from '../fieldPaths.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { ChildPath } from './fieldProblems.js';
import {
    BLANK_VALUE,
    Choices,
    METHOD_KEY,
    ParamInputs,
    StepFor,
} from '../mechanics/featureForm.js';
import { DomAttr, DomTag } from '../../studio/kit/dom.js';

const MOVE_UP = -1;
const MOVE_DOWN = 1;

function withStored(choices, current)
{
    const known = choices.some((choice) => choice.value === current);
    if (known || current === undefined)
    {
        return choices;
    }
    return [
        {
            value: String(current),
            text: String(current),
        },
        ...choices,
    ];
}

// Moves the item at `index` one place, or leaves the list when it is at that end.
function moved(items, index, direction)
{
    const target = index + direction;
    if (target < 0 || target >= items.length)
    {
        return false;
    }
    [items[index], items[target]] = [items[target], items[index]];
    return true;
}

export class BlockListRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const blocks = Array.isArray(value)
            ? value
            : [];
        const lists = this.Lists(field, context);
        return this.Blocks(blocks, lists, context);
    }

    // The kinds, read from the catalog file the field names.
    Lists(field, context)
    {
        const methods = GetFieldValue(context.root(field.methods.file), field.methods.path) || {};
        return {
            field,
            methods,
            methodKey: field.methodKey ?? METHOD_KEY,
            methodChoices: Choices(methods, field.methods.labelKey),
        };
    }

    // One row per block and an Add button. `onAdd` runs after a block is pushed, so a caller
    // that holds the list inside another object can attach it.
    Blocks(
        steps,
        lists,
        context,
        onAdd = () =>
        {},
    )
    {
        const rows = steps.map((step, index) =>
        {
            const stepContext = {
                ...context,
                path: ChildPath(context.path, index),
                onChange: () => context.onChange(steps),
            };
            const remove = () => this.Change(context, steps, () => steps.splice(index, 1));
            const inputs = this.Step(steps, index, lists, stepContext);
            const moves = this.MoveButtons(steps, index, lists, context);
            return this.BlockRow([...inputs, ...moves], remove, lists);
        });
        const addStep = () =>
        {
            const firstMethod = lists.methodChoices[0]?.value;
            const newStep = StepFor(
                firstMethod,
                lists.methods[firstMethod],
                undefined,
                lists.methodKey,
            );
            this.Change(context, steps, () =>
            {
                steps.push(newStep);
                onAdd();
            });
        };
        return this.RowList(rows, addStep);
    }

    BlockRow(children, onRemove, lists)
    {
        const row = this.Row(children, onRemove);
        if (lists.field.labelled)
        {
            row.classList.add(this.classes.objectRow);
        }
        return row;
    }

    MoveButtons(steps, index, lists, context)
    {
        if (!lists.field.reorder)
        {
            return [];
        }
        const { text, classes } = this.ui;
        const move = (direction) => () =>
        {
            this.Change(context, steps, () => moved(steps, index, direction));
        };
        return [
            Button(text.moveUp, classes.move, move(MOVE_UP), text.moveUpTitle),
            Button(text.moveDown, classes.move, move(MOVE_DOWN), text.moveDownTitle),
        ];
    }

    Step(steps, index, lists, context)
    {
        const step = steps[index];
        const methodId = step[lists.methodKey];
        const methodSelect = this.ChoiceSelect({
            choices: lists.methodChoices,
            current: methodId,
            path: context.path,
            context,
            onPick: (picked) =>
            {
                steps[index] = StepFor(
                    picked,
                    lists.methods[picked],
                    step,
                    lists.methodKey,
                );
                context.onChange();
                context.refresh();
            },
        });
        const { paramInputs, defaultParamInput, paramInputsByParam } = lists.field;
        const method = lists.methods[methodId];
        const inputs = ParamInputs(
            method,
            paramInputs,
            defaultParamInput,
            {
                byParam: paramInputsByParam,
                methodId,
            },
        );
        const params = inputs.map((param) => this.Param(step, param, context, lists.field));
        return [
            methodSelect,
            ...params,
        ];
    }

    Param(step, param, context, listField)
    {
        const paramContext = {
            ...context,
            path: ChildPath(context.path, param.name),
            onChange: (paramValue) =>
            {
                if (param.optional && paramValue === BLANK_VALUE)
                {
                    delete step[param.name];
                }
                else
                {
                    step[param.name] = paramValue;
                }
                context.onChange();
            },
        };
        const paramField = {
            ...param.field,
            compact: true,
        };
        const renderer = this.registry[paramField.type];
        const control = renderer.Control(paramField, step[param.name], paramContext);
        control.title = paramField.hint ?? param.name;
        control.setAttribute(DomAttr.ariaLabel, param.name);
        context.slots.Add({
            path: paramContext.path,
            control,
        });
        return listField.labelled
            ? this.LabelledCell(paramField, control)
            : control;
    }

    LabelledCell(paramField, control)
    {
        const label = El(DomTag.Span, {
            className: this.classes.sublabel,
            text: paramField.label,
        });
        return El(
            DomTag.Div,
            { className: this.classes.subcell },
            [
                label,
                control,
            ],
        );
    }

    // A dropdown that shows words but stores ids; a stored id the list lacks still shows.
    ChoiceSelect({ choices, current, path, context, onPick })
    {
        const shown = withStored(choices, current);
        const options = shown.map((choice) => Option(choice.text, choice.value));
        const select = El(
            DomTag.Select,
            {
                className: this.classes.control,
                on: {
                    change: () => onPick(select.value),
                },
            },
            options,
        );
        select.value = current ?? '';
        context.slots.Add({
            path,
            control: select,
        });
        return select;
    }
}
