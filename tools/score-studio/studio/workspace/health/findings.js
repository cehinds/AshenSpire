import { DomAttr, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Group } from '../authorControls.js';
import config from './diagnostics.json' with { type: 'json' };
import health from './projectHealth.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const {
    marks,
    words,
    kinds,
} = config;

function finding(entry, source)
{
    const detail = config.rules[entry.kind];
    return {
        ...entry,
        ...detail,
        affected: entry.affected || source.name,
        automatic: entry.kind === kinds.missing,
    };
}

/**
 * Combine source validation, terminal problems, missing references and recovery suggestions.
 * @param {object} view Detached report.
 * @param {object} source Checked project.
 * @returns {object[]} Findings with stable severity, cause, affected records and remedy.
 */
export function Findings(view, source)
{
    const records = [...view.findings];
    for (
        const {
            path,
            text,
            target,
            kind,
        } of view.problems
    )
    {
        records.push({
            message: text,
            affected: [path, target?.fieldId].filter(Boolean).join(author.separator),
            kind: kind ?? kinds.deck,
            target,
        });
    }
    view.broken.forEach((link, position) =>
    {
        const deck = view.snapshot.customDecks[link.index];
        records.push({
            message: link.message,
            affected: [deck.name || deck.id, link.id].join(author.separator),
            kind: kinds.missing,
            position,
        });
    });
    if (source.dirty)
    {
        records.push({ message: words.saveSuggestion, kind: kinds.dirty });
    }
    return records.map(entry => finding(entry, source));
}

function link(entry, actions)
{
    if (entry.automatic)
    {
        return Button(words.review, () => actions.review(entry.position));
    }
    if (entry.action === config.actions.settings)
    {
        return Button(health.words.providers, actions.settings);
    }
    if (entry.target)
    {
        const label = entry.target.cardId
            ? words.card
            : health.words.open;
        return Button(label, () => actions.open(entry.target));
    }
    return Button(words.source, () => actions.inspect(entry));
}

function detail(label, text)
{
    const line = El(DomTag.Div, marks.row);
    line.append(
        El(
            DomTag.Strong,
            '',
            label,
        ),
        El(
            DomTag.Span,
            '',
            text,
        ),
    );
    return line;
}

function render(entry, actions)
{
    const node = El(DomTag.Details, marks.finding);
    const summary = El(DomTag.Summary);
    const label = El(
        DomTag.Span,
        marks.label,
        config.levelNames[entry.level],
    );
    label.dataset.level = entry.level;
    summary.append(
        label,
        El(
            DomTag.Span,
            '',
            entry.message,
        ),
    );
    node.append(
        summary,
        detail(words.affected, entry.affected),
        detail(words.cause, entry.cause),
        detail(words.remedy, entry.remedy),
        detail(
            words.automatic,
            entry.automatic
                ? words.available
                : words.manual,
        ),
        Group(link(entry, actions)),
    );
    return node;
}

/**
 * Filter the report by severity without losing the repair controls or their choices.
 * @param {object[]} entries Report rows.
 * @param {object} actions Navigation and recovery actions.
 * @returns {HTMLElement} Counts and findings.
 */
export function FindingList(entries, actions)
{
    const area = El(DomTag.Section);
    const list = El(DomTag.Div);
    list.id = config.selectors.list;
    const filters = Group();
    filters.id = config.selectors.counts;
    filters.classList.add(marks.bar);
    const levels = Object.entries(config.levels);
    const show = level =>
    {
        const selected = entries.filter(entry => !level || entry.level === level);
        list.replaceChildren(...selected.map(entry => render(entry, actions)));
        for (const button of filters.children)
        {
            button.setAttribute(DomAttr.ariaPressed, String(level === button.dataset.level));
        }
    };
    for (const [level, label] of [['', words.all], ...levels])
    {
        const count = entries.filter(entry => !level || entry.level === level).length;
        const button = Button([label, count].join(author.space), () => show(level));
        button.dataset.level = level;
        button.disabled = !count;
        filters.append(button);
    }
    show('');
    area.append(filters, list);
    return area;
}
