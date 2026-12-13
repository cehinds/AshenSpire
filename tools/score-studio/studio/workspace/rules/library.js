import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Feedback, Field, Group, Input, Report, Select } from '../authorControls.js';
import { RuleProblems } from '../ruleSimulation.js';
import author from '../authoring.json' with { type: 'json' };
import config from './debug.json' with { type: 'json' };

const { styles, words } = config;
let transient = null;

function copies()
{
    if (transient)
    {
        return transient;
    }
    try
    {
        const raw = globalThis.localStorage?.getItem(config.storage);
        return raw
            ? new Map(JSON.parse(raw))
            : new Map();
    }
    catch
    {
        transient = new Map();
        return transient;
    }
}

function store(entries)
{
    try
    {
        const storage = globalThis.localStorage;
        if (storage && !transient)
        {
            storage.setItem(config.storage, JSON.stringify([...entries]));
            return words.saved;
        }
    }
    catch
    {
        // Storage limits do not prevent use of a copy within this session.
    }
    transient = entries;
    return words.localOnly;
}

/**
 * Insert an independent rule or just its action branch through the live trigger validator.
 * @param {object} card Draft to update.
 * @param {object} copy Saved trigger and optional destination trigger index.
 */
export function InsertCopy(card, { trigger, destination })
{
    const rules = structuredClone(card.triggers ?? []);
    const copy = structuredClone(trigger);
    if (destination === undefined)
    {
        rules.push(copy);
    }
    else
    {
        rules[destination].do.push(...copy.do);
    }
    const problems = RuleProblems(rules);
    if (problems.length)
    {
        throw new Error(problems.join(author.line));
    }
    card.triggers = rules;
}

function triggerChoices(card)
{
    return (card.triggers ?? []).map((row, index) => ({
        label: [index + 1, row.on].join(author.separator),
        value: String(index),
    }));
}

function saveCopy(form)
{
    form.entries = copies();
    const name = form.name.value.trim();
    if (!name || form.entries.has(name))
    {
        Report(
            form.feedback,
            name
                ? words.duplicate
                : words.empty,
            true,
        );
        return;
    }
    const row = form.rules[Number(form.target.value)];
    const problems = RuleProblems([row]);
    if (problems.length)
    {
        Report(
            form.feedback,
            problems.join(author.line),
            true,
        );
        return;
    }
    form.entries.set(name, structuredClone(row));
    Report(form.feedback, store(form.entries));
    form.name.value = '';
    form.draw(name);
}

function insert(form, actionsOnly)
{
    try
    {
        const trigger = form.entries.get(form.pick.value);
        const destination = actionsOnly
            ? Number(form.target.value)
            : undefined;
        form.edit(card => InsertCopy(card, { trigger, destination }));
    }
    catch (error)
    {
        Report(
            form.feedback,
            error.message,
            true,
        );
    }
}

function forget(form)
{
    const name = form.pick.value;
    form.entries = copies();
    const trigger = form.entries.get(name);
    if (!trigger)
    {
        form.draw();
        return;
    }
    form.entries.delete(name);
    store(form.entries);
    form.draw();
    const restore = Button(author.words.undo, () =>
    {
        form.entries = copies();
        if (!form.entries.has(name))
        {
            form.entries.set(name, trigger);
            Report(form.feedback, store(form.entries));
        }
        form.draw(name);
    });
    form.feedback.replaceChildren(
        El(
            DomTag.Span,
            '',
            words.removed,
        ),
        restore,
    );
}

function drawSaved(form, selected)
{
    if (!form.entries.size)
    {
        form.saved.replaceChildren();
        return;
    }
    const names = [...form.entries.keys()].map(label => ({ label, value: label }));
    form.pick = Select(names, selected ?? names[0].value);
    const append = Button(words.append, () => insert(form, true));
    append.disabled = !form.rules.length;
    const summary = El(DomTag.Div, styles.small);
    const describe = () =>
    {
        const trigger = form.entries.get(form.pick.value);
        summary.textContent = [
            trigger?.on,
            trigger?.do?.length,
            words.moves,
        ].join(author.space);
    };
    form.pick.addEventListener(DomEvent.Change, describe);
    describe();
    form.saved.replaceChildren(
        Field(words.choose, form.pick),
        summary,
        Group(
            Button(words.insert, () => insert(form, false)),
            append,
            Button(words.remove, () => forget(form)),
        ),
        El(
            DomTag.Div,
            styles.small,
            words.appendHelp,
        ),
    );
}

/**
 * Expose a reusable catalog of detached rule templates for this browser.
 * @param {object} card Active draft.
 * @param {Function} edit Commit one undoable edit.
 * @returns {HTMLElement} Library disclosure and insertion controls.
 */
export function Subgraphs(card, edit)
{
    const form = {
        rules: card.triggers ?? [],
        entries: copies(),
        target: Select(triggerChoices(card), String(0)),
        name: Input(''),
        saved: El(DomTag.Div, styles.grid),
        feedback: Feedback(),
        edit,
    };
    form.draw = selected => drawSaved(form, selected);
    const panel = El(DomTag.Details, styles.library);
    panel.append(
        El(
            DomTag.Summary,
            '',
            words.subgraphs,
        ),
        El(
            DomTag.Paragraph,
            styles.small,
            words.libraryHelp,
        ),
    );
    if (form.rules.length)
    {
        panel.append(Group(
            Field(words.pickTrigger, form.target),
            Field(words.name, form.name),
            Button(words.save, () => saveCopy(form)),
        ));
    }
    form.draw();
    panel.append(form.feedback, form.saved);
    return panel;
}
