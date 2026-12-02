import config from './triggerBuilder.json' with { type: 'json' };
import { ComponentField, ComponentSelect } from './designComponentFields.js';
import { CombatVisualKinds, CombatVisualEvents } from '../../../src/model/combatVisualBindings.js';
import { MoveReactionEffect, ReactionDropIndex } from './triggerBuilderModel.js';

const words = config.text;
const codes = config.codes;
let listSerial = 0;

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

function listActions(row, entries, index, change, scope)
{
    const actionsHost = document.createElement(codes.div);
    actionsHost.className = config.classes.actions;
    const actions = [
        [config.icons.up, words.up, () => change(MoveReactionEffect(entries, index, index - 1))],
        [config.icons.down, words.down, () => change(MoveReactionEffect(entries, index, index + 1))],
        [config.icons.duplicate, words.duplicate, () => change(entries.toSpliced(index + 1, 0,
            structuredClone(entries[index])))],
        [config.icons.remove, words.remove, () => change(entries.filter((entry, at) => at !== index))],
    ];
    for (const [icon, label, callback] of actions)
    {
        const button = TriggerButton(icon, callback);
        button.title = label;
        button.setAttribute(codes.ariaLabel, label);
        actionsHost.append(button);
    }
    addDragHandle(actionsHost, index, scope);
    row.append(actionsHost);
    row.addEventListener(codes.dragover, (event) => event.preventDefault());
    row.addEventListener(codes.drop, (event) =>
    {
        event.preventDefault();
        const from = ReactionDropIndex(event.dataTransfer.getData(codes.dragData), scope);
        scope.activeIndex = null;
        if (from !== null)
        {
            change(MoveReactionEffect(entries, from, index));
        }
    });
}

function addDragHandle(host, index, scope)
{
    const handle = TriggerButton(config.icons.drag, () => {});
    handle.className = config.classes.drag;
    handle.title = words.drag;
    handle.setAttribute(codes.ariaLabel, words.drag);
    handle.draggable = true;
    handle.addEventListener(codes.dragstart, (event) =>
    {
        scope.activeIndex = index;
        event.dataTransfer.effectAllowed = codes.move;
        event.dataTransfer.setData(codes.dragData, JSON.stringify({
            listId: scope.listId,
            kind: scope.kind,
            index,
        }));
    });
    handle.addEventListener(codes.dragend, () =>
    {
        scope.activeIndex = null;
    });
    host.append(handle);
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
    list.className = config.classes.list;
    const scope = {
        listId: ++listSerial,
        kind: visual ? codes.visualList : codes.gameplayList,
        activeIndex: null,
        length: entries.length,
    };
    entries.forEach((entry, index) =>
    {
        const row = document.createElement(codes.div);
        row.className = config.classes.effectRow;
        const fields = document.createElement(codes.div);
        fields.className = config.classes.rowFields;
        const update = (value) => change(entries.map((existing, at) =>
        {
            return at === index ? value : existing;
        }));
        if (visual)
        {
            visualControls(fields, entry, update, event);
        }
        else
        {
            effectControls(fields, entry, update, references);
        }
        row.append(fields);
        listActions(row, entries, index, change, scope);
        list.append(row);
    });
    const prototype = visual ? config.defaults.visual : config.defaults.effect;
    list.append(TriggerButton(words.add, () => change([
        ...entries,
        structuredClone(prototype),
    ])));
    return list;
}
