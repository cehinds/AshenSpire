import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Feedback, Field, Group, Report, Select } from '../authorControls.js';
import { RepairSnapshot } from './healthReport.js';
import { RepairPlan } from './repairPlan.js';
import config from './diagnostics.json' with { type: 'json' };
import health from './projectHealth.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const {
    selectors,
    words,
    marks,
} = config;
const label = (name, parts) => [name, ...parts].join(author.separator);

function lines(change)
{
    const node = El(DomTag.Div, marks.result);
    const title = [
        change.name,
        change.count,
        words.counts,
    ].join(author.space);
    node.append(
        El(
            DomTag.Strong,
            '',
            title,
        ),
        El(
            DomTag.Div,
            '',
            label(words.from, change.before),
        ),
        El(
            DomTag.Div,
            '',
            label(words.to, change.after),
        ),
    );
    return node;
}

function preview(form)
{
    form.apply.disabled = true;
    form.result.replaceChildren();
    try
    {
        form.plan = RepairPlan(form.view, form.read());
        const rows = form.plan.changes.map(lines);
        const warnings = form.actions.validate?.(form.plan) ?? [];
        form.result.replaceChildren(...rows);
        form.apply.disabled = Boolean(warnings.length);
        Report(
            form.status,
            warnings.join(author.line) || words.reviewHelp,
            warnings.length > 0,
        );
    }
    catch (error)
    {
        Report(
            form.status,
            error.message,
            true,
        );
    }
}

function controls(form)
{
    form.export = Button(
        health.words.repair,
        () => form.actions.export(RepairSnapshot(form.view, form.read())),
    );
    form.export.id = health.ids.repaired;
    form.preview = Button(words.preview, () => preview(form));
    form.preview.id = selectors.preview;
    form.apply = Button(
        words.apply,
        async () =>
        {
            form.apply.disabled = true;
            await form.actions.apply(form.plan);
        },
        author.classes.primary,
    );
    form.apply.id = selectors.apply;
    form.apply.disabled = true;
    form.preview.disabled = true;
    form.export.disabled = true;
    return form.actions.apply
        ? Group(
            form.preview,
            form.apply,
            form.export,
        )
        : Group(form.export);
}

function choices(view)
{
    const rows = [...view.cards].map(([value, name]) => ({
        value,
        label: name
            ? label(name, [value])
            : value,
    })).sort((left, right) => left.label.localeCompare(right.label));
    return [{
        label: health.words.choose,
        value: '',
    }, ...rows];
}

function pickers(form)
{
    const options = choices(form.view);
    const inputs = [];
    form.read = () => inputs.map(input => input.value);
    const rows = form.view.broken.map(link =>
    {
        const input = Select(options, '');
        inputs.push(input);
        input.addEventListener(DomEvent.Change, () =>
        {
            form.apply.disabled = true;
            form.plan = null;
            form.preview.disabled = form.read().some(value => !value);
            form.export.disabled = form.preview.disabled;
            form.result.replaceChildren();
            Report(form.status, '');
        });
        return Field(link.message, input);
    });
    form.review = position =>
    {
        inputs[position].focus();
        inputs[position].scrollIntoView?.();
    };
    return rows;
}

/**
 * Review a full repair and invalidate the preview whenever a replacement changes.
 * @param {object} view Project check.
 * @param {object} actions Export and optional guarded apply.
 * @returns {object} Repair section and missing-link navigation.
 */
export function RepairControls(view, actions)
{
    const node = El(DomTag.Section, marks.result);
    const form = {
        view,
        actions,
        status: Feedback(),
        result: El(DomTag.Div),
    };
    const buttons = controls(form);
    node.append(
        El(
            DomTag.Strong,
            '',
            words.review,
        ),
        El(
            DomTag.Div,
            '',
            words.linkHint,
        ),
        ...pickers(form),
        form.result,
        form.status,
        buttons,
    );
    return { node, review: form.review };
}
