import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Field, Group, Report, Select } from '../authorControls.js';
import { Findings, FindingList } from './findings.js';
import { RepairControls } from './repairView.js';
import { SelectProperty } from './selectProperty.js';
import diagnostics from './diagnostics.json' with { type: 'json' };
import config from './projectHealth.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };
import systems from '../systems/systems.json' with { type: 'json' };

const { ids, words } = config;
const { classes } = author;
const styles = systems.classes;

function hint(message)
{
    return El(
        DomTag.Div,
        styles.text,
        message,
    );
}

/**
 * Create a named control.
 * @param {string} id Control ID.
 * @param {string} label Display text.
 * @param {Function} run Click handler.
 * @param {string} style Optional class.
 * @returns {HTMLElement} Action control.
 */
export function Action(
    id,
    label,
    run,
    style,
)
{
    const button = Button(
        label,
        run,
        style,
    );
    button.id = id;
    return button;
}

function sections(view)
{
    return [
        [words.working, view.snapshot],
        [words.savedData, view.saved?.snapshot],
        [words.draftData, view.draft],
        [words.profile, view.profile],
    ].filter(([, data]) => data != null);
}

function reader()
{
    const output = El(DomTag.TextArea, classes.code);
    output.id = ids.data;
    output.readOnly = true;
    output.setAttribute(DomAttr.ariaLabel, words.data);
    return output;
}

function inspect(view)
{
    const options = sections(view);
    const details = El(DomTag.Details, classes.group);
    details.id = ids.inspect;
    const controls = El(DomTag.Div, styles.panel);
    const picker = Select(options.map(([label], value) => ({ label, value })), 0);
    const output = reader();
    const paint = () =>
    {
        if (details.open)
        {
            output.value = JSON.stringify(
                options[Number(picker.value)][1],
                null,
                author.indent,
            );
        }
    };
    details.ontoggle = paint;
    picker.addEventListener(DomEvent.Change, paint);
    controls.append(Field(words.section, picker), output);
    details.append(
        El(
            DomTag.Summary,
            '',
            words.details,
        ),
        controls,
    );
    function reveal(entry)
    {
        const index = options.findIndex(([label]) => label === words[entry.source]);
        picker.value = String(Math.max(index, 0));
        details.open = true;
        paint();
        SelectProperty(output, entry.property);
    }
    return { details, reveal };
}

function title(text)
{
    return El(
        DomTag.Strong,
        '',
        text,
    );
}

function recovery(
    view,
    source,
    actions,
)
{
    const side = El(DomTag.Div, classes.side);
    const last = view.saved?.savedAt ?? words.never;
    const draft = source.pending
        ? words.pending
        : view.draft?.savedAt ?? words.none;
    side.append(
        title(words.recover),
        hint(words.help),
        Action(
            ids.export,
            words.export,
            () => actions.export(view.snapshot, source.context),
            classes.primary,
        ),
        hint([words.saved, last].join(author.separator)),
    );
    if (view.saved?.snapshot)
    {
        side.append(
            Action(
                ids.saved,
                words.source,
                () => actions.export(view.saved.snapshot, view.saved.workingContext),
            ),
        );
    }
    draftBackup({
        side,
        view,
        actions,
        draft,
    });
    return side;
}

function draftBackup({
    side,
    view,
    actions,
    draft,
})
{
    if (!view.draftInvalid && !view.draftUnavailable)
    {
        side.append(hint([words.draft, draft].join(author.separator)));
        if (view.draft)
        {
            side.append(
                hint(words.local),
                Action(
                    ids.draft,
                    words.autosave,
                    () => actions.export(view.draft),
                ),
            );
        }
    }
}

function detailsOf(view, source)
{
    const summary = El(DomTag.Div, styles.summary);
    const counts = [
        [source.cards.length, words.cards],
        [view.snapshot.customDecks?.length ?? 0, words.decks],
        [view.entries, words.refs],
        [Object.keys(view.snapshot.gameContent ?? {}).length, words.content],
    ];
    const totals = counts.map(pair => pair.join(author.space)).join(author.separator);
    summary.append(
        El(
            DomTag.Strong,
            styles.title,
            source.name,
        ),
        El(
            DomTag.Span,
            styles.badge,
            [
                config.stores[source.store.kind],
                source.id,
                source.dirty
                    ? words.dirty
                    : words.ready,
            ]
                .join(author.separator),
        ),
        hint(totals),
    );
    return summary;
}

function issueCount(view)
{
    const issues = El(DomTag.Div);
    const count = view.issues.length + view.broken.length + view.problems.length;
    const text = count
        ? [words.issues, count].join(author.separator)
        : words.ok;
    Report(
        issues,
        text,
        Boolean(count),
    );
    return issues;
}

function findings(
    body,
    view,
    source,
    actions,
)
{
    body.append(issueCount(view));
    const data = inspect(view);
    const repair = view.broken.length
        ? RepairControls(view, actions)
        : null;
    if (actions.undo)
    {
        const undo = Action(
            diagnostics.selectors.undo,
            diagnostics.words.undo,
            actions.undo,
        );
        body.append(Group(undo));
    }
    const links = {
        ...actions,
        review: repair?.review,
        inspect: data.reveal,
    };
    body.append(FindingList(Findings(view, source), links));
    if (repair)
    {
        body.append(repair.node);
    }
    return data.details;
}

function systemLink(view, actions)
{
    const settings = Action(
        ids.systems,
        words.providers,
        actions.settings,
    );
    return Group(
        settings,
        hint(
            view.systemsOk
                ? words.providerOk
                : words.providerHint,
        ),
    );
}

/**
 * Draw current findings and recovery options without changing any checked data.
 * @param {HTMLElement} host Document body.
 * @param {object} view Checked project.
 * @param {object} source Original project version.
 * @param {object} actions Navigation, repair and export actions.
 */
export function ShowHealth(
    host,
    view,
    source,
    actions,
)
{
    const split = El(DomTag.Div, classes.split);
    const body = El(DomTag.Div, classes.body);
    body.append(detailsOf(view, source));
    const details = findings(
        body,
        view,
        source,
        actions,
    );
    body.append(systemLink(view, actions), details);
    split.append(
        body,
        recovery(
            view,
            source,
            actions,
        ),
    );
    host.replaceChildren(split);
}
