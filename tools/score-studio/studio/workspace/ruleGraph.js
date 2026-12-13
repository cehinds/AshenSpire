// Graph nodes bind to the same trigger and nested action addresses as the guided editor.
import { DomAttr, DomEvent, DomTag } from '../kit/dom.js';
import { TriggerEffectRows } from '../../engineAdapter.js';
import { El } from './kit/el.js';
import { Button, Field, Group, Input, Select } from './authorControls.js';
import { TriggerEventChoices, TriggerRows } from './inspector/triggersModel.js';
import { TriggersAddLink } from './inspector/triggersEditor.js';
import { TriggerEffectChoices } from './inspector/triggerEffectChoices.js';
import { OpenConditionPicker, pick } from './inspector/triggerConditionPicker.js';
import { RankFeatureChoices } from '../addFeatureSearch.js';
import {
    AddConditionPredicate,
    AddTriggerEffect,
    DuplicateTriggerEffect,
    DuplicateTriggerIn,
    EffectPlace,
    MoveTriggerEffect,
    RemoveIfPredicate,
    RemoveTriggerEffect,
    RemoveTriggerFrom,
    SetIfCombinator,
    SetTriggerCount,
    ToggleIfPredicateNegation,
} from './inspector/triggersEdits.js';
import { TriggerLimitWords } from '../triggerWords.js';
import inspector from './config/inspector.json' with { type: 'json' };
import triggerConfig from '../config/cardTriggers.json' with { type: 'json' };
import config from './authoring.json' with { type: 'json' };
import lab from './ruleLab.json' with { type: 'json' };

const supported = new Set(TriggerEffectRows().map(row => row.id));
const { classes, words } = lab;
const { triggersSection } = inspector;
const { filterPredicates } = triggerConfig;
const { separator, space } = config;

function stage(label, style)
{
    const node = El(DomTag.Div, [classes.stage, style].join(space));
    node.append(El(DomTag.Strong, classes.header, label));
    return node;
}

function smallAction(label, subject, run, disabled = false)
{
    const button = Button(label, run);
    button.setAttribute(DomAttr.ariaLabel, [label, subject].join(space));
    button.disabled = disabled;
    return button;
}

function conditionNode(row, condition, edit)
{
    const { index } = row;
    const { position, negated, label } = condition;
    const text = negated ? [words.not, label].join(space) : label;
    const invert = smallAction(words.invert, label, () =>
        edit(card => ToggleIfPredicateNegation(card, index, position)));
    const remove = smallAction(words.remove, label, () =>
        edit(card => RemoveIfPredicate(card, index, position)));
    return Group(El(DomTag.Span, classes.path, text), invert, remove);
}

function operator(row, edit)
{
    const choices = [
        { value: filterPredicates.join, label: words.all },
        { value: filterPredicates.any, label: words.any },
    ];
    const select = Select(choices, row.combinator);
    select.addEventListener(DomEvent.Change, () =>
        edit(card => SetIfCombinator(card, row.index, select.value)));
    return Field(words.if, select);
}

function gate(row, trigger, edit)
{
    const node = stage(words.if, classes.guard);
    if (row.conditions.length >= triggersSection.combinatorMinConditions)
    {
        node.append(operator(row, edit));
    }
    const add = Button(words.addCondition, () =>
        OpenConditionPicker(add, predicate =>
            edit(card => AddConditionPredicate(card, row.index, predicate))));
    const tail = Group(add);
    if (row.conditions.length)
    {
        tail.append(El(DomTag.Span, config.classes.hint, words.skip));
    }
    node.append(...row.conditions.map(condition => conditionNode(row, condition, edit)), tail);
    const limit = TriggerLimitWords(trigger);
    if (limit)
    {
        node.append(El(DomTag.Span, config.classes.hint, limit));
    }
    return node;
}

function numberField(part, row, edit)
{
    const { count, doIndex } = part;
    const input = Input(count.value, config.types.number);
    const range = triggersSection.ranges[count.rangeKey] ?? triggersSection.ranges.amount;
    input.min = range.min;
    input.max = range.max;
    input.required = true;
    input.addEventListener(DomEvent.Change, () =>
    {
        if (!input.reportValidity())
        {
            input.value = count.value;
            return;
        }
        edit(card => SetTriggerCount(
            card,
            row.index,
            doIndex,
            count.field,
            input.valueAsNumber,
            count.rangeKey,
        ));
    });
    const field = Field([part.name, count.field].join(space), input);
    field.classList.add(classes.value);
    return field;
}

function actionButtons(part, row, edit)
{
    const { index } = row;
    const { doIndex, name, position, siblings } = part;
    const move = delta => edit(card => MoveTriggerEffect(card, index, doIndex, delta));
    const copy = () => edit(card => DuplicateTriggerEffect(card, index, doIndex));
    const remove = () => edit(card => RemoveTriggerEffect(card, index, doIndex));
    const actions = Group(
        smallAction(words.up, name, () => move(-1), position === 0),
        smallAction(words.down, name, () => move(1), position + 1 >= siblings),
        smallAction(words.copy, name, copy),
        smallAction(words.remove, name, remove),
    );
    actions.classList.add(classes.actions);
    return actions;
}

function addAction(row, edit, listPath)
{
    const button = Button(words.addEffect, () => pick(
        button,
        TriggerEffectChoices(),
        null,
        feature => edit(card => AddTriggerEffect(card, row.index, feature, listPath)),
        triggersSection.wordIds.searchEffect,
        { grouped: true, rank: RankFeatureChoices },
    ));
    return button;
}

function actionNode(part, row, edit, trigger)
{
    if (!supported.has(part.op))
    {
        const { list, position } = EffectPlace(trigger, part.doIndex);
        const node = stage([words.extension, part.op].join(separator), classes.action);
        const source = JSON.stringify(list[position], null, config.indent);
        node.append(El(DomTag.Pre, classes.path, source), actionButtons(part, row, edit));
        return node;
    }
    const label = [part.name, part.targetText].filter(Boolean).join(separator);
    const node = stage(label, classes.action);
    if (part.count?.editable)
    {
        node.append(numberField(part, row, edit));
    }
    else if (part.count)
    {
        node.append(El(DomTag.Pre, classes.path, JSON.stringify(part.count.raw)));
    }
    node.append(actionButtons(part, row, edit));
    for (const condition of part.conditions)
    {
        const summary = [condition.label, condition.text].join(separator);
        node.append(El(DomTag.Span, classes.path, summary));
    }
    for (const child of part.children)
    {
        const branch = stage(child.label, classes.branch);
        branch.append(
            ...child.parts.map(effect => actionNode(effect, row, edit, trigger)),
            addAction(row, edit, child.listPath),
        );
        node.append(branch);
    }
    return node;
}

function lane(card, row, edit)
{
    const trigger = card.triggers[row.index];
    const choices = TriggerEventChoices();
    if (!choices.some(choice => choice.value === trigger.on))
    {
        choices.push({ value: trigger.on, label: row.eventText });
    }
    const event = Select(choices, trigger.on);
    event.title = words.whenHint;
    event.addEventListener(DomEvent.Change, () => edit(draft =>
    {
        // Switching here keeps the existing predicates, targets and extension fields.
        draft.triggers[row.index].on = event.value;
    }));
    const node = El(DomTag.Section, classes.lane);
    const entry = stage([words.rule, row.index + 1].join(space), classes.event);
    const copy = () => edit(draft => DuplicateTriggerIn(draft, row.index));
    const remove = () => edit(draft => RemoveTriggerFrom(draft, row.index));
    entry.append(Group(
        Field(words.when, event),
        smallAction(words.copyTrigger, row.index + 1, copy),
        smallAction(words.removeTrigger, row.index + 1, remove),
    ));
    const effects = stage(words.then, classes.nodes);
    effects.append(
        ...row.effects.map(part => actionNode(part, row, edit, trigger)),
        addAction(row, edit),
    );
    node.append(entry, gate(row, trigger, edit), effects);
    return node;
}

/**
 * Render an editable event, gate and ordered action tree for each trigger.
 * @param {object} card A detached draft.
 * @param {Function} edit Commit an edit through the shared document.
 * @returns {HTMLElement[]} Graph lanes.
 */
export function RuleGraph(card, edit)
{
    const rows = TriggerRows(card);
    const lanes = rows.length
        ? rows.map(row => lane(card, row, edit))
        : [El(DomTag.Span, config.classes.hint, config.words.noRules)];
    const add = TriggersAddLink({ edit, announce: () => {} });
    return [...lanes, Group(add)];
}
