// A feature's `rules`: one line per rule with its event and its steps; each step names a method
// from methods.json and gets one input per setting, typed by `paramInputs` in config.
import { El, Option } from '../dom.js';
import { GetFieldValue } from '../fieldPaths.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { ChildPath } from '../formKit/fieldProblems.js';
import { Choices, METHOD_KEY, ParamInputs, StepFor } from './featureForm.js';
import { DomTag, DomAttr } from '../../studio/kit/dom.js';

const EVENT_KEY = 'on';
const STEPS_KEY = 'do';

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

export class FeatureRulesRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const rules = Array.isArray(value)
            ? value
            : [];
        const lists = this.Lists(field, context);
        const rows = rules.map((rule, index) =>
        {
            const ruleContext = {
                ...context,
                path: ChildPath(context.path, index),
                onChange: () => context.onChange(rules),
            };
            const remove = () => this.Change(context, rules, () => rules.splice(index, 1));
            return this.Row([this.Rule(rule, lists, ruleContext)], remove);
        });
        const addRule = () =>
        {
            this.Change(context, rules, () => rules.push(this.NewRule(lists)));
        };
        return this.RowList(rows, addRule);
    }

    // The event words and the methods, read from the files the field names.
    Lists(field, context)
    {
        const events = GetFieldValue(context.root(field.events.file), field.events.path);
        const methods = GetFieldValue(context.root(field.methods.file), field.methods.path) || {};
        return {
            field,
            methods,
            events: Choices(events),
            methodChoices: Choices(methods, field.methods.labelKey),
        };
    }

    NewRule(lists)
    {
        return {
            [EVENT_KEY]: lists.events[0]?.value,
            [STEPS_KEY]: [],
        };
    }

    Rule(rule, lists, context)
    {
        const classes = this.ui.mechanics.classes;
        const eventSelect = this.ChoiceSelect({
            choices: lists.events,
            current: rule[EVENT_KEY],
            path: ChildPath(context.path, EVENT_KEY),
            context,
            onPick: (picked) =>
            {
                rule[EVENT_KEY] = picked;
                context.onChange();
            },
        });
        const children = [
            eventSelect,
            this.Steps(rule, lists, context),
        ];
        return El(DomTag.Div, { className: classes.rule }, children);
    }

    Steps(rule, lists, context)
    {
        const steps = Array.isArray(rule[STEPS_KEY])
            ? rule[STEPS_KEY]
            : [];
        const stepsPath = ChildPath(context.path, STEPS_KEY);
        const rows = steps.map((step, index) =>
        {
            const stepContext = {
                ...context,
                path: ChildPath(stepsPath, index),
            };
            const remove = () => this.Change(context, steps, () => steps.splice(index, 1));
            return this.Row(this.Step(steps, index, lists, stepContext), remove);
        });
        const addStep = () =>
        {
            const firstMethod = lists.methodChoices[0]?.value;
            const newStep = StepFor(firstMethod, lists.methods[firstMethod]);
            this.Change(context, steps, () =>
            {
                steps.push(newStep);
                rule[STEPS_KEY] = steps;
            });
        };
        return this.RowList(rows, addStep);
    }

    Step(steps, index, lists, context)
    {
        const step = steps[index];
        const methodSelect = this.ChoiceSelect({
            choices: lists.methodChoices,
            current: step[METHOD_KEY],
            path: context.path,
            context,
            onPick: (picked) =>
            {
                steps[index] = StepFor(picked, lists.methods[picked], step);
                context.onChange();
                context.refresh();
            },
        });
        const method = lists.methods[step[METHOD_KEY]];
        const { paramInputs, defaultParamInput } = lists.field;
        const params = ParamInputs(method, paramInputs, defaultParamInput).map((param) =>
        {
            return this.Param(step, param, context);
        });
        return [
            methodSelect,
            ...params,
        ];
    }

    Param(step, param, context)
    {
        const paramContext = {
            ...context,
            path: ChildPath(context.path, param.name),
            onChange: (paramValue) =>
            {
                step[param.name] = paramValue;
                context.onChange();
            },
        };
        const paramField = {
            ...param.field,
            compact: true,
        };
        const renderer = this.registry[paramField.type];
        const control = renderer.Control(paramField, step[param.name], paramContext);
        control.title = param.name;
        control.setAttribute(DomAttr.ariaLabel, param.name);
        context.slots.Add({
            path: paramContext.path,
            control,
        });
        return control;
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
