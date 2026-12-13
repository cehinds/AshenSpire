import { DomAttr, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Report } from '../authorControls.js';
import author from '../authoring.json' with { type: 'json' };
import { Comparison } from './controls.js';
import { FieldOptions, TestProfile } from './preferences.js';
import config from './systems.json' with { type: 'json' };

const { classes, words, sample } = config;

function display(field, value)
{
    return field.options
        ? FieldOptions(field).find(option => option.value === value)?.label ?? value
        : value;
}

function difference(view, field, draft)
{
    const row = Comparison(
        field.label,
        display(field, view.initial[field.id]),
        display(field, draft[field.id]),
    );
    const restore = Button(words.restoreOne, () => view.restoreField(field));
    restore.setAttribute(DomAttr.ariaLabel, [words.restoreOne, field.label].join(author.space));
    restore.disabled = view.pending || view.busy || draft[field.id] === view.baseline[field.id];
    const label = row.firstElementChild;
    const actions = El(DomTag.Div, classes.card);
    label.replaceWith(actions);
    actions.append(label, restore);
    return row;
}

/** Compare the effective values, keeping the original identifier visible during recovery. */
export function Compare(view, draft)
{
    const groups = config.groups.flatMap(group =>
    {
        const changed = group.fields.filter(field => draft[field.id] !== view.initial[field.id]);
        return changed.length ? [{ label: group.label, changed }] : [];
    });
    const count = groups.reduce((sum, group) => sum + group.changed.length, 0);
    const heading = El(DomTag.Strong, '', [words.summary, count].join(author.separator));
    const details = groups.flatMap(group => [
        El(DomTag.Div, classes.badge, group.label),
        ...group.changed.map(field => difference(view, field, draft)),
    ]);
    view.summary.replaceChildren(heading, ...(count
        ? [Comparison('', words.savedLabel, words.draftLabel), ...details]
        : [El(DomTag.Span, author.classes.hint, words.noChanges)]), view.test);
    view.test.disabled = view.pending || view.busy;
}

function baseline(profile)
{
    try
    {
        return TestProfile(profile);
    }
    catch
    {
        // A missing saved provider must not prevent testing a repair.
        return {};
    }
}

/** Run on demand so a third-party provider never runs on each keystroke. */
export function TestSettings(view)
{
    Compare(view, view.doc.read());
    try
    {
        const next = TestProfile(view.doc.read());
        const old = baseline(view.initial);
        const rows = [
            [[words.sampleCost, sample.cost].join(author.space), old.cost, next.cost],
            [[words.sampleChange, sample.change].join(author.space), old.review, next.review],
            [words.trialHistory, old.history, next.history],
            [words.trialScene, old.scene, next.scene],
            [words.trialAssets, old.artwork, next.artwork],
        ];
        view.summary.append(
            El(DomTag.Strong, '', words.tests),
            Comparison('', words.savedLabel, words.draftLabel),
            ...rows.map(([name, a, b]) => Comparison(name, a ?? words.noPreview, b)),
        );
        Report(view.status, words.testOk);
    }
    catch (error)
    {
        Report(view.status, error.message, true);
        view.save.disabled = true;
    }
    view.test.focus();
}
