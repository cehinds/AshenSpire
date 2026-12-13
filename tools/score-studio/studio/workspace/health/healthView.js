import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Field, Group, Report, Select } from '../authorControls.js';
import { RepairSnapshot } from './healthReport.js';
import config from './projectHealth.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };
import systems from '../systems/systems.json' with { type: 'json' };

const { ids, words } = config;
const { classes } = author;
const styles = systems.classes;

function hint(message)
{
    return El(DomTag.Div, styles.text, message);
}

export function Action(id, label, run, style)
{
    const button = Button(label, run, style);
    button.id = id;
    return button;
}

function inspect(view)
{
    const options = [
        [words.working, view.snapshot],
        [words.savedData, view.saved?.snapshot],
        [words.draftData, view.draft],
        [words.profile, view.profile],
    ].filter(([, data]) => data != null);
    const details = El(DomTag.Details, classes.group);
    details.id = ids.inspect;
    const controls = El(DomTag.Div, styles.panel);
    const picker = Select(options.map(([label], value) => ({ label, value })), 0);
    const output = El(DomTag.TextArea, classes.code);
    output.id = ids.data;
    output.readOnly = true;
    output.setAttribute(DomAttr.ariaLabel, words.data);
    const paint = () =>
    {
        if (details.open)
        {
            output.value = JSON.stringify(options[Number(picker.value)][1], null, author.indent);
        }
    };
    details.ontoggle = paint;
    picker.addEventListener(DomEvent.Change, paint);
    controls.append(Field(words.section, picker), output);
    details.append(El(DomTag.Summary, '', words.details), controls);
    return details;
}

function repair(view, actions)
{
    const block = El(DomTag.Div, styles.summary);
    block.append(El(DomTag.Strong, '', words.repair), hint(words.explain));
    const options = [...view.cards].map(([value, name]) => ({
        value, label: name ? [name, value].join(author.separator) : value,
    })).sort((a, b) => a.label.localeCompare(b.label));
    options.unshift({ label: words.choose, value: '' });
    const pickers = [];
    const download = Action(ids.repaired, words.repair, () =>
    {
        actions.export(RepairSnapshot(view, pickers.map(input => input.value)));
    });
    download.disabled = true;
    for (const { message } of view.broken)
    {
        const input = Select(options);
        input.addEventListener(DomEvent.Change, () =>
        {
            download.disabled = pickers.some(control => !control.value);
        });
        pickers.push(input);
        block.append(Field(message, input));
    }
    block.append(Group(download));
    return block;
}

function recovery(view, source, actions)
{
    const side = El(DomTag.Div, classes.side);
    const last = view.saved?.savedAt ?? words.never;
    const draft = source.pending ? words.pending : view.draft?.savedAt ?? words.none;
    side.append(
        El(DomTag.Strong, '', words.recover),
        hint(words.help),
        Action(ids.export, words.export, () => actions.export(view.snapshot, source.context), classes.primary),
        hint([words.saved, last].join(author.separator)),
    );
    if (view.saved?.snapshot)
    {
        side.append(Action(ids.saved, words.source, () =>
            actions.export(view.saved.snapshot, view.saved.workingContext)));
    }
    if (!view.draftInvalid && !view.draftUnavailable)
    {
        side.append(hint([words.draft, draft].join(author.separator)));
        if (view.draft)
        {
            side.append(hint(words.local), Action(ids.draft, words.autosave, () =>
                actions.export(view.draft)));
        }
    }
    return side;
}

export function ShowHealth(host, view, source, actions)
{
    const split = El(DomTag.Div, classes.split);
    const body = El(DomTag.Div, classes.body);
    const summary = El(DomTag.Div, styles.summary);
    const counts = [
        [source.cards.length, words.cards],
        [view.snapshot.customDecks?.length ?? 0, words.decks],
        [view.entries, words.refs],
        [Object.keys(view.snapshot.gameContent ?? {}).length, words.content],
    ];
    const totals = counts.map(pair => pair.join(author.space)).join(author.separator);
    summary.append(
        El(DomTag.Strong, styles.title, source.name),
        El(DomTag.Span, styles.badge, [config.stores[source.store.kind], source.id,
            source.dirty ? words.dirty : words.ready].join(author.separator)),
        hint(totals),
    );
    body.append(summary);
    const issues = El(DomTag.Div);
    const count = view.issues.length + view.broken.length + view.problems.length;
    const text = count
        ? [words.issues, count].join(author.separator)
        : words.ok;
    Report(issues, text, Boolean(count));
    body.append(issues);
    for (const issue of view.issues)
    {
        body.append(hint(issue));
    }
    for (const { path, text, target } of view.problems)
    {
        const detail = hint([path, text].filter(Boolean).join(author.separator));
        body.append(target ? Group(Button(words.open, () => actions.open(target)), detail) : detail);
    }
    if (view.broken.length)
    {
        body.append(repair(view, actions));
    }
    const settings = Action(ids.systems, words.providers, actions.settings);
    body.append(
        Group(settings, hint(view.systemsOk ? words.providerOk : words.providerHint)),
        inspect(view),
    );
    split.append(body, recovery(view, source, actions));
    host.replaceChildren(split);
}
