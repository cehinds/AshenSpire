import config from './objectDocument.json' with { type: 'json' };
import design from './inspectorDesigner.json' with { type: 'json' };
import surfaces from '../documents/documents.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { El } from '../kit/el.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { Button, CanDiscard, Feedback, Field, Input, Report, Select } from '../authorControls.js';
import {
    CommitObject,
    ObjectGroups,
    ObjectIsCurrent,
    ObjectPlan,
    ObjectSnapshot,
} from './objectModel.js';

const { classes, words, types } = config;
const { button } = design.classes;

function message(plan)
{
    const { score, draft, dirty } = plan;
    const details = score
        ? [words.cp, score.cp, words.rank, score.rank]
        : [words.points, Object.values(draft.attributes).reduce((sum, n) => sum + n, 0)];
    return [dirty ? words.changed : words.saved, ...details].join(config.join);
}

function update(view)
{
    view.confirm.disabled = true;
    view.undo.disabled = !view.back.length;
    view.redo.disabled = !view.forward.length;
    view.revert.disabled = !view.edits.size;
    view.preview.textContent = '';
    try
    {
        if (!ObjectIsCurrent(view.snapshot))
        {
            throw new Error(words.stale);
        }
        const next = ObjectPlan(view.snapshot, view.edits);
        view.plan = next;
        view.confirm.disabled = !next.dirty;
        const changes = Object.fromEntries(
            next.changes.map(({ field, value }) => [field.id, value]),
        );
        view.preview.textContent = next.dirty
            ? JSON.stringify(changes, null, design.jsonSpaces)
            : words.empty;
        Report(view.status, message(next));
        return true;
    }
    catch (error)
    {
        Report(view.status, error.message, true);
        return false;
    }
}

function fieldNode(field, value)
{
    if (field.choices)
    {
        const choices = [...field.choices];
        if (!choices.some(row => String(row.value) === value))
        {
            choices.unshift({ label: field.text || value, value });
        }
        return Select(choices, value);
    }
    if (field.type === types.paragraph)
    {
        const input = El(DomTag.TextArea);
        input.value = value;
        return input;
    }
    if (field.range)
    {
        const input = Input(value, field.type === types.range ? InputType.range : InputType.number);
        input.min = field.range.min;
        input.max = field.range.max;
        input.step = design.form.step;
        input.value = value;
        return input;
    }
    return Input(value);
}

function originalValue(view, field)
{
    return String(view.originals.get(field.id) ?? field.value ?? '');
}

function remember(view)
{
    if (!view.pending)
    {
        view.back.push(new Map(view.edits));
        view.forward.length = 0;
        view.pending = true;
    }
}

function property(view, field)
{
    const { id, label } = field;
    const value = view.edits.get(id) ?? String(field.value ?? '');
    const input = fieldNode(field, value);
    const line = El(DomTag.Div, classes.field);
    const numeric = field.type === types.range;
    const output = El(DomTag.Span, design.classes.tag, numeric ? value : '');
    const reset = Button(surfaces.words.back, () =>
    {
        remember(view);
        view.edits.delete(id);
        repaint(view, id);
    }, button);
    reset.title = words.reset;
    reset.setAttribute(DomAttr.ariaLabel, [words.reset, label].join(config.space));
    reset.disabled = !view.edits.has(id);
    input.disabled = !!field.locked || field.choices?.length === 0;
    input.title = field.tip || label;
    input.addEventListener(DomEvent.Input, () =>
    {
        remember(view);
        if (input.value === originalValue(view, field))
        {
            view.edits.delete(id);
        }
        else
        {
            view.edits.set(id, input.value);
        }
        if (numeric)
        {
            output.textContent = input.value;
        }
        reset.disabled = !view.edits.has(id);
        update(view);
    });
    input.addEventListener(DomEvent.Change, () =>
    {
        view.pending = false;
        if (field.choices && !view.confirm.disabled)
        {
            repaint(view, id);
        }
    });
    line.append(Field(label, input), output, reset);
    if (field.display?.description)
    {
        line.append(El(DomTag.Div, design.classes.description, field.display.description));
    }
    view.controls.set(id, input);
    return line;
}

function repaint(view, focus)
{
    view.pending = false;
    const valid = update(view);
    const draft = valid ? view.plan.draft : view.snapshot.original;
    const groups = ObjectGroups(view.snapshot, draft, view.all.checked || !valid);
    const filter = view.filter.value.trim().toLowerCase();
    const nodes = [];
    view.controls.clear();
    view.identity.replaceChildren(property(view, {
        id: config.nameKey,
        label: words.name,
        value: draft.name,
        tip: view.card ? words.newName : words.name,
    }));
    for (const group of groups)
    {
        const fields = group.fields.filter(row => [group.label, row.label, row.id]
            .join(config.space).toLowerCase().includes(filter));
        if (!fields.length)
        {
            continue;
        }
        const block = El(DomTag.Div, classes.group);
        block.append(
            El(DomTag.Div, design.classes.title, group.label),
            ...fields.map(row => property(view, row)),
        );
        nodes.push(block);
    }
    view.grid.replaceChildren(...(nodes.length ? nodes : [El(DomTag.Div, '', words.none)]));
    view.controls.get(focus)?.focus();
}

function move(view, from, to)
{
    if (from.length)
    {
        to.push(view.edits);
        view.edits = from.pop();
        repaint(view);
    }
}

/** Mount an independent form. Its record, undo stack and validation are local to this document. */
export function BuildObjectDocument(box, snapshot)
{
    const fields = ObjectGroups(snapshot, snapshot.original, true).flatMap(group => group.fields);
    const originals = new Map(fields.map(row => [row.id, row.value]));
    originals.set(config.nameKey, snapshot.original.name);
    const view = {
        snapshot,
        originals,
        card: snapshot.kind === config.card,
        edits: new Map(),
        controls: new Map(),
        back: [],
        forward: [],
        identity: El(DomTag.Div),
        all: Input('', InputType.checkbox),
        filter: Input('', InputType.search),
        grid: El(DomTag.Div, classes.grid),
        status: Feedback(),
        preview: El(DomTag.Pre, classes.preview),
    };
    const tools = El(DomTag.Div, classes.head);
    view.undo = Button(words.undo, () => move(view, view.back, view.forward), button);
    view.redo = Button(words.redo, () => move(view, view.forward, view.back), button);
    view.revert = Button(words.revert, () =>
    {
        remember(view);
        view.edits.clear();
        repaint(view);
    }, button);
    view.filter.placeholder = words.filter;
    view.filter.setAttribute(DomAttr.ariaLabel, words.filter);
    view.filter.addEventListener(DomEvent.Input, () => repaint(view));
    tools.append(view.filter, view.undo, view.redo, view.revert);
    if (view.card)
    {
        view.all.addEventListener(DomEvent.Change, () => repaint(view));
        tools.append(Field(words.advanced, view.all));
    }
    const details = El(DomTag.Details, design.classes.scope);
    details.append(El(DomTag.Summary, '', words.preview), view.preview);
    box.classList.add(classes.view);
    box.append(view.identity, tools, view.status, view.grid, details);
    const dispose = OnStudioEvent(StudioEventNames.content, () => view.confirm && update(view));
    return {
        read: () => new Map(view.edits),
        focus(confirm, cancel)
        {
            view.confirm = confirm;
            view.cancel = cancel;
            repaint(view, config.nameKey);
        },
        canClose(result)
        {
            if (result == null)
            {
                if (!CanDiscard(view, view.edits.size > 0))
                {
                    return false;
                }
                dispose();
                return true;
            }
            try
            {
                CommitObject(snapshot, result);
                dispose();
                return true;
            }
            catch (error)
            {
                Report(view.status, error.message, true);
                return false;
            }
        },
        dispose,
    };
}

/** Opens a unique edit document for an existing card or character. Reopening selects its tab. */
export function OpenObjectDocument({ kind, id })
{
    const snapshot = ObjectSnapshot({ kind, id });
    if (!snapshot)
    {
        return Modal({ title: words.editor, text: words.missing });
    }
    return CustomModal({
        documentKey: [config.key, kind, id].join(surfaces.symbols.key),
        title: [words.editor, snapshot.original.name || id].join(config.join),
        text: words.help,
        confirm: words.apply,
        cancelLabel: words.cancel,
        fill: box => BuildObjectDocument(box, snapshot),
    });
}
