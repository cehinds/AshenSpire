import { CustomModal, Modal } from './kit/modal.js';
import { DomAttr, DomEvent, DomTag } from '../kit/dom.js';
import { El } from './kit/el.js';
import { MutateSelectedCard, SelectedCardDef } from '../cardEdit.js';
import { TagChoices } from './inspector/triggerTagChoices.js';
import { TriggerRowNodes } from './inspector/triggersEditor.js';
import { TriggerEventChoices } from './inspector/triggersModel.js';
import { TriggerTemplateChoices, AddTriggerTemplateTo } from './inspector/triggersEdits.js';
import { RuleProblems } from './ruleSimulation.js';
import { DraftDocument } from './systems/document.js';
import { RuleGraph } from './ruleGraph.js';
import { RuleBench } from './ruleTrace.js';
import lab from './ruleLab.json' with { type: 'json' };
import {
    Button,
    CanDiscard,
    Feedback,
    Field,
    Group,
    Report,
    Select,
} from './authorControls.js';
import config from './authoring.json' with { type: 'json' };

const { classes, words } = config;
const codeOf = card => JSON.stringify(card.triggers ?? [], null, config.indent);

function revision(view, change)
{
    const next = view.document.read();
    change(next);
    if (codeOf(next) !== codeOf(view.card))
    {
        view.document.replace(next);
    }
    refresh(view);
}

function validate(view)
{
    const pending = view.code.value !== codeOf(view.card);
    let issues = [];
    view.parsed = null;
    try
    {
        const rules = JSON.parse(view.code.value);
        issues = RuleProblems(rules);
        if (!issues.length)
        {
            view.parsed = rules;
        }
    }
    catch (error)
    {
        issues.push(error.message);
    }
    const invalid = Boolean(issues.length);
    const locked = invalid || pending;
    view.insert.disabled = pending;
    view.undo.disabled = pending || !view.document.canUndo;
    view.redo.disabled = pending || !view.document.canRedo;
    view.sync.disabled = invalid || !pending;
    view.format.disabled = invalid;
    view.guided.disabled = pending;
    view.graph.disabled = pending;
    view.pending = pending;
    view.run.disabled = locked || !view.card.triggers?.length;
    view.confirm.disabled = locked || codeOf(view.card) === view.original;
    const message = pending ? words.pending : words.valid;
    Report(view.status, issues.join(config.line) || message, invalid);
    const ready = view.card.triggers?.length ? words.testReady : words.noRules;
    view.trace.replaceChildren();
    Report(view.output, locked ? words.invalid : ready);
}

function updateEvent(view, previous)
{
    const latest = view.card.triggers?.at(-1)?.on;
    if (!latest || latest === previous)
    {
        return;
    }
    view.event.value = latest;
    if (!view.event.value)
    {
        view.event.append(...Select([{ label: latest, value: latest }]).children);
        view.event.value = latest;
    }
}

function refresh(view)
{
    const previous = view.card?.triggers?.at(-1)?.on;
    view.card = view.document.read();
    view.code.value = codeOf(view.card);
    updateEvent(view, previous);
    switchView(view, view.mode);
    validate(view);
}

function codePanel(view)
{
    const panel = El(DomTag.Div, lab.classes.code);
    view.sync = Button(words.refresh, () =>
    {
        if (view.parsed)
        {
            revision(view, card =>
            {
                card.triggers = view.parsed;
            });
        }
    }, classes.primary);
    view.format = Button(lab.words.format, () =>
    {
        view.code.value = JSON.stringify(view.parsed, null, config.indent);
        validate(view);
    });
    view.code.spellcheck = false;
    view.code.addEventListener(DomEvent.Input, () => validate(view));
    panel.append(
        Field(words.source, view.code),
        Group(view.sync, view.format, Button(words.discard, () => refresh(view))),
        El(DomTag.Div, classes.hint, lab.words.codeHelp),
    );
    return panel;
}

function switchView(view, selected)
{
    view.mode = selected;
    for (const mode of view.modes)
    {
        mode.setAttribute(DomAttr.ariaPressed, String(mode === selected));
    }
    const graph = selected === view.graph;
    view.blocks.classList.toggle(lab.classes.graph, graph);
    if (selected === view.source)
    {
        view.blocks.replaceChildren(view.panel);
        return;
    }
    const edit = change => revision(view, change);
    try
    {
        const rows = graph
            ? RuleGraph(view.card, edit)
            : TriggerRowNodes({
                record: view.card,
                edit,
                announce: () => {},
                tagChoices: TagChoices,
                isolated: true,
            });
        view.blocks.replaceChildren(...rows);
    }
    catch (error)
    {
        // An unsupported extension node must remain editable and recoverable in source.
        const hint = [lab.words.drawError, error.message].join(config.line);
        view.blocks.replaceChildren(El(DomTag.Div, classes.error, hint));
    }
}

function modes(view)
{
    view.guided = Button(lab.modes.guided, () => switchView(view, view.guided));
    view.graph = Button(lab.modes.graph, () => switchView(view, view.graph));
    view.source = Button(lab.modes.source, () => switchView(view, view.source));
    view.mode = view.guided;
    view.modes = [view.guided, view.graph, view.source];
    const bar = Group(...view.modes);
    bar.classList.add(lab.classes.modes);
    bar.setAttribute(DomAttr.ariaLabel, lab.words.authoring);
    return bar;
}

function toolbar(view)
{
    const choices = Select(TriggerTemplateChoices());
    const add = () => revision(view, card => AddTriggerTemplateTo(card, choices.value));
    view.insert = Button(words.addTemplate, add, classes.primary);
    view.undo = Button(words.undo, () =>
    {
        view.document.undo();
        refresh(view);
    });
    view.redo = Button(words.redo, () =>
    {
        view.document.redo();
        refresh(view);
    });
    return Group(Field(words.template, choices), view.insert, view.undo, view.redo);
}

/**
 * Attach an isolated editor to a Studio surface. Only the host can commit its draft.
 * @param {HTMLElement} box Surface root.
 * @param {object} card Selected card.
 * @returns {object} Read, dismissal and focus hooks for the host.
 */
export function BuildRuleLab(box, card)
{
    const view = {
        original: codeOf(card),
        document: new DraftDocument(card),
        event: Select(TriggerEventChoices()),
        status: Feedback(),
        code: El(DomTag.TextArea, classes.code),
        blocks: El(DomTag.Div, classes.body),
    };
    view.panel = codePanel(view);
    box.classList.add(classes.shell, lab.classes.root);
    const body = El(DomTag.Div, classes.body);
    const split = El(DomTag.Div, classes.split);
    body.append(toolbar(view), modes(view), view.blocks, view.status);
    split.append(body, RuleBench(view, validate));
    box.append(split);
    return {
        read: () => view.card,
        canClose: result => result !== null ||
            CanDiscard(view, view.code.value !== view.original ||
                codeOf(view.card) !== view.original),
        focus(confirm, cancel)
        {
            view.cancel = cancel;
            view.confirm = confirm;
            refresh(view);
            view.insert.focus();
        },
    };
}

export async function OpenRuleLab()
{
    const card = SelectedCardDef();
    if (!card)
    {
        return Modal({ title: words.lab, text: words.empty });
    }
    const original = codeOf(card);
    const draft = await CustomModal({
        title: words.lab + config.separator + card.name,
        text: words.intro,
        confirm: words.apply,
        fill: box => BuildRuleLab(box, card),
    });
    if (!draft)
    {
        return;
    }
    const selected = SelectedCardDef();
    if (selected?.id !== card.id || codeOf(selected) !== original)
    {
        return Modal({ title: words.lab, text: words.old });
    }
    MutateSelectedCard(def =>
    {
        if (draft.triggers?.length)
        {
            def.triggers = draft.triggers;
        }
        else
        {
            delete def.triggers;
        }
    });
}
