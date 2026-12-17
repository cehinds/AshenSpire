// A feature's `rules`: one line per rule with its event and its steps; each step names a method
// from methods.json and gets one input per setting, typed by `paramInputs` in config.
import { El } from '../dom.js';
import { GetFieldValue } from '../fieldPaths.js';
import { BlockListRenderer } from '../formKit/blockList.js';
import { ChildPath } from '../formKit/fieldProblems.js';
import { Choices } from './featureForm.js';
import { DomTag } from '../../studio/kit/dom.js';

const EVENT_KEY = 'on';
const STEPS_KEY = 'do';

export class FeatureRulesRenderer extends BlockListRenderer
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
        return {
            ...super.Lists(field, context),
            events: Choices(events),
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
        const stepsContext = {
            ...context,
            path: stepsPath,
        };
        return this.Blocks(
            steps,
            lists,
            stepsContext,
            () =>
            {
                rule[STEPS_KEY] = steps;
            },
        );
    }
}
