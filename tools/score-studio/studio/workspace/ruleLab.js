import surfaces from './documents/documents.json' with { type: 'json' };
import { CustomModal, Modal } from './kit/modal.js';
import { DomAttr, DomEvent, DomTag } from '../kit/dom.js';
import { El } from './kit/el.js';
import { state, StudioUi } from '../studioState.js';
import { WithCardSelected } from './inspector/cardFieldEdits.js';
import { MutateSelectedCard, SelectedCardDef } from '../cardEdit.js';
import { TagChoices } from './inspector/triggerTagChoices.js';
import { TriggerRowNodes } from './inspector/triggersEditor.js';
import { TriggerEventChoices } from './inspector/triggersModel.js';
import { TriggerTemplateChoices, AddTriggerTemplateTo } from './inspector/triggersEdits.js';
import { RuleProblems } from './ruleSimulation.js';
import { DraftDocument } from './systems/document.js';
import { RuleGraph } from './ruleGraph.js';
import { DebugPanel } from './rules/debugPanel.js';
import { ResetRun } from './rules/debugger.js';
import { FormulaPanel } from './rules/formulaPanel.js';
import { SuggestionsFor } from './rules/completion.js';
import { Highlight } from './rules/syntax.js';
import { Subgraphs } from './rules/library.js';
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

function validate(view, sourceInput = false)
{
    const pending = view.formulaDirty || view.code.value !== (view.synced ?? codeOf(view.card));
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
    if (sourceInput && view.linked && view.parsed && pending)
    {
        commitSource(view, true);
        return;
    }
    lockControls(view, pending, issues);
}

function lockControls(view, pending, issues)
{
    const invalid = Boolean(issues.length);
    const locked = invalid || pending;
    view.insert.disabled = pending;
    view.blocks.inert = Boolean(view.linked && pending);
    view.link.disabled = pending;
    view.code.setAttribute(lab.invalid, String(invalid));
    view.undo.disabled = pending || !view.document.canUndo;
    view.redo.disabled = pending || !view.document.canRedo;
    view.sync.disabled = invalid || !pending;
    view.format.disabled = invalid;
    for (const mode of view.modes)
    {
        mode.disabled = Boolean(pending && (!view.parsed || view.formulaDirty) && mode !== view.mode);
    }
    if (view.mode === view.source || view.linked)
    {
        view.highlight.replaceChildren(Highlight(view.code.value));
    }
    view.pending = pending;
    view.run.disabled = locked || !view.card.triggers?.length;
    view.compare.disabled = locked || codeOf(view.card) === view.original;
    view.confirm.disabled = view.compare.disabled;
    const prompt = view.formulaDirty ? lab.words.formulaPending : words.pending;
    const message = pending ? prompt : words.valid;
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

function refresh(view, preserveSource = false)
{
    const previous = view.card?.triggers?.at(-1)?.on;
    view.card = view.document.read();
    view.formulaDirty = false;
    view.debugger.breaks.clear();
    ResetRun(view.debugger);
    if (!preserveSource)
    {
        view.code.value = codeOf(view.card);
        view.suggestions.clear();
    }
    view.synced = view.code.value;
    updateEvent(view, previous);
    if (preserveSource)
    {
        lockControls(view, false, []);
    }
    else
    {
        validate(view);
    }
    switchView(view, view.mode);
}

function commitSource(view, preserveSource = false)
{
    const next = view.document.read();
    next.triggers = view.parsed;
    if (codeOf(next) !== codeOf(view.card))
    {
        view.document.replace(next);
    }
    refresh(view, preserveSource);
}

function codePanel(view)
{
    const panel = El(DomTag.Div, lab.classes.code);
    view.sync = Button(words.refresh, () => commitSource(view), classes.primary);
    view.suggestions = SuggestionsFor(view.code);
    view.format = Button(lab.words.format, () =>
    {
        view.code.value = JSON.stringify(view.parsed, null, config.indent);
        validate(view, true);
    });
    view.highlight = El(DomTag.Div);
    const details = El(DomTag.Details);
    details.append(El(DomTag.Summary, '', lab.words.highlight), view.highlight);
    view.code.spellcheck = false;
    view.code.addEventListener(DomEvent.Input, () => validate(view, true));
    view.notice = El(DomTag.Div, classes.hint);
    panel.append(
        Field(words.source, view.code),
        view.suggestions.panel,
        Group(
            view.sync,
            view.format,
            Button(lab.words.hint, view.suggestions.open),
            Button(words.discard, () => refresh(view)),
        ),
        details,
        view.notice,
    );
    return panel;
}

function linkedPanel(view, selected)
{
    const visual = selected === view.guided || selected === view.graph;
    view.link.hidden = !visual;
    view.linked = Boolean(view.linkedRequested && visual);
    view.link.setAttribute(DomAttr.ariaPressed, String(view.linked));
    view.notice.textContent = view.linked
        ? lab.words.linkHelp
        : lab.words.codeHelp;
    view.pair.classList.toggle(lab.classes.linked, view.linked);
    view.sync.hidden = view.linked;
    if (view.linked && view.panel.parentNode !== view.pair)
    {
        view.pair.append(view.panel);
    }
    else if (!view.linked && view.panel.parentNode === view.pair)
    {
        view.panel.remove();
    }
}

function switchView(view, selected)
{
    if (view.formulaDirty || (view.pending && !view.parsed && selected !== view.source))
    {
        return;
    }
    if (view.pending && view.parsed && selected !== view.source)
    {
        view.mode = selected;
        commitSource(view);
        return;
    }
    linkedPanel(view, selected);
    view.drawDebug = null;
    view.scenarioChanged = null;
    view.mode = selected;
    for (const mode of view.modes)
    {
        mode.setAttribute(DomAttr.ariaPressed, String(mode === selected));
    }
    const graph = selected === view.graph;
    view.blocks.classList.toggle(lab.classes.graph, graph);
    if (selected === view.source)
    {
        view.highlight.replaceChildren(Highlight(view.code.value));
        view.blocks.replaceChildren(view.panel);
        return;
    }
    const edit = change => revision(view, change);
    if (selected === view.formula || selected === view.debug)
    {
        const draw = selected === view.formula ? FormulaPanel : DebugPanel;
        view.blocks.replaceChildren(draw(view, edit));
        return;
    }
    try
    {
        const rows = graph
            ? [Subgraphs(view.card, edit), ...RuleGraph(view.card, edit, view)]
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
    view.formula = Button(lab.modes.formula, () => switchView(view, view.formula));
    view.debug = Button(lab.modes.debug, () => switchView(view, view.debug));
    view.mode = view.guided;
    view.modes = [view.guided, view.graph, view.formula, view.source, view.debug];
    view.link = Button(lab.words.link, () =>
    {
        view.linkedRequested = !view.linkedRequested;
        linkedPanel(view, view.mode);
        if (view.linked)
        {
            view.highlight.replaceChildren(Highlight(view.code.value));
            view.code.focus();
        }
    });
    const bar = Group(...view.modes, view.link);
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
        baseline: structuredClone(card),
        document: new DraftDocument(card),
        event: Select(TriggerEventChoices()),
        status: Feedback(),
        code: El(DomTag.TextArea, classes.code),
        blocks: El(DomTag.Div, classes.body),
    };
    view.check = () => validate(view);
    view.revealRule = number =>
    {
        view.graph.click();
        const lane = view.blocks.querySelectorAll(lab.lane)[number - 1];
        lane?.focus();
    };
    view.panel = codePanel(view);
    box.classList.add(classes.shell, lab.classes.root);
    const body = El(DomTag.Div, classes.body);
    const split = El(DomTag.Div, classes.split);
    view.pair = El(DomTag.Div, lab.classes.pair);
    view.pair.append(view.blocks);
    body.append(toolbar(view), modes(view), view.status, view.pair);
    split.append(body, RuleBench(view, validate));
    box.append(split);
    return {
        read: () => view.card,
        canClose: result => result !== null ||
            CanDiscard(view, view.formulaDirty || view.pending ||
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
    const project = StudioUi.projectSession?.Id;
    const draft = await CustomModal({
        documentKey: [surfaces.ids.rule, card.id].join(surfaces.symbols.key),
        title: words.lab + config.separator + card.name,
        text: words.intro,
        confirm: words.apply,
        fill(box)
        {
            const editor = BuildRuleLab(box, card);
            return {
                ...editor,
                canClose(result)
                {
                    if (result)
                    {
                        const selected = state.cards.find(row => row.id === card.id);
                        if (!selected || project !== StudioUi.projectSession?.Id || codeOf(selected) !== original)
                        {
                            Modal({ title: words.lab, text: words.old });
                            return false;
                        }
                    }
                    return editor.canClose(result);
                },
            };
        },
    });
    if (!draft)
    {
        return;
    }
    WithCardSelected(card.id, () => MutateSelectedCard(def =>
    {
        if (draft.triggers?.length)
        {
            def.triggers = draft.triggers;
        }
        else
        {
            delete def.triggers;
        }
    }));
}
