import config from './triggerBuilder.json' with { type: 'json' };
import { ComponentField, ComponentSelect } from './designComponentFields.js';
import { CombatVisualKinds, CombatVisualEvents } from '../../../src/model/combatVisualBindings.js';
import { MoveReactionEffect } from './triggerBuilderModel.js';

const words = config.text;
const codes = config.codes;

export function TriggerButton(text, callback)
{
    const button = document.createElement(codes.button);
    button.type = codes.button;
    button.textContent = text;
    button.title = text;
    button.addEventListener(codes.click, callback);
    return button;
}

export function TriggerChoice(label, options, value, change)
{
    const rows = options.map((entry) => typeof entry === codes.string
        ? { id: entry, label: entry }
        : entry);
    return ComponentField(label, ComponentSelect(rows, value, label, change));
}

export function TriggerNumber(label, value, change)
{
    const input = document.createElement(codes.input);
    input.type = codes.number;
    input.value = typeof value === codes.number ? value : '';
    input.setAttribute(codes.ariaLabel, label);
    input.addEventListener(codes.change, () => change(input.valueAsNumber));
    return ComponentField(label, input);
}

function listActions(row, entries, index, change)
{
    const actions = [
        [words.up, () => change(MoveReactionEffect(entries, index, index - 1))],
        [words.down, () => change(MoveReactionEffect(entries, index, index + 1))],
        [words.duplicate, () => change(entries.toSpliced(index + 1, 0,
            structuredClone(entries[index])))],
        [words.remove, () => change(entries.filter((entry, at) => at !== index))],
    ];
    for (const [label, callback] of actions)
    {
        row.append(TriggerButton(label, callback));
    }
    row.draggable = true;
    row.addEventListener(codes.dragstart, (event) =>
    {
        event.dataTransfer.setData(codes.dragData, String(index));
    });
    row.addEventListener(codes.dragover, (event) => event.preventDefault());
    row.addEventListener(codes.drop, (event) =>
    {
        event.preventDefault();
        const from = Number(event.dataTransfer.getData(codes.dragData));
        if (Number.isInteger(from))
        {
            change(MoveReactionEffect(entries, from, index));
        }
    });
}

function effectControls(row, effect, update, references)
{
    row.append(TriggerChoice(words.operation, Object.entries(config.operations).map(([id, spec]) =>
    {
        return { id, label: spec.label };
    }), effect.op, (op) =>
    {
        const spec = config.operations[op];
        const changed = { ...effect, op };
        delete changed.amount;
        delete changed.stacks;
        delete changed.status;
        changed[spec.value] = 1;
        if (spec.status)
        {
            changed.status = references.status[0]?.id;
        }
        update(changed);
    }));
    row.append(TriggerChoice(words.target, config.targets, effect.target, (target) =>
    {
        update({ ...effect, target });
    }));
    const operation = config.operations[effect.op];
    if (!operation)
    {
        return;
    }
    row.append(TriggerNumber(words.amount, effect[operation.value], (amount) =>
    {
        update({ ...effect, [operation.value]: amount });
    }));
    if (operation.status)
    {
        row.append(TriggerChoice(words.status, references.status, effect.status, (status) =>
        {
            update({ ...effect, status });
        }));
    }
}

function visualControls(row, visual, update, event)
{
    row.append(TriggerChoice(words.kind, CombatVisualKinds, visual.kind, (kind) =>
    {
        update({ ...visual, kind });
    }));
    row.append(TriggerChoice(words.recipient, CombatVisualEvents[event] || [],
        visual.recipient, (recipient) => update({ ...visual, recipient })));
}

export function TriggerRows(entries, change, { visual = false, event, references } = {})
{
    const list = document.createElement(codes.div);
    entries.forEach((entry, index) =>
    {
        const row = document.createElement(codes.div);
        row.className = config.classes.form;
        const update = (value) => change(entries.map((existing, at) =>
        {
            return at === index ? value : existing;
        }));
        if (visual)
        {
            visualControls(row, entry, update, event);
        }
        else
        {
            effectControls(row, entry, update, references);
        }
        listActions(row, entries, index, change);
        list.append(row);
    });
    const prototype = visual ? config.defaults.visual : config.defaults.effect;
    list.append(TriggerButton(words.add, () => change([
        ...entries,
        structuredClone(prototype),
    ])));
    return list;
}
