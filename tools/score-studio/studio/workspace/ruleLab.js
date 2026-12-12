import { CustomModal, Modal } from './kit/modal.js';
import { DomEvent, DomTag } from '../kit/dom.js';
import { El } from './kit/el.js';
import { MutateSelectedCard, SelectedCardDef } from '../cardEdit.js';
import { TagChoices } from './inspector/triggerTagChoices.js';
import { TriggerRowNodes } from './inspector/triggersEditor.js';
import { TriggerEventChoices } from './inspector/triggersModel.js';
import { TriggerTemplateChoices, AddTriggerTemplateTo } from './inspector/triggersEdits.js';
import { Opponents, RuleProblems, RunRules } from './ruleSimulation.js';
import { Button, CanDiscard, Feedback, Field, Group, Input, Report, Select } from './authorControls.js';
import config from './authoring.json' with { type: 'json' };

const { classes, words, scenario } = config;
const codeOf = card => JSON.stringify(card.triggers ?? [], null, config.indent);

function number(value, max)
{
    const field = Input(value, config.types.number);
    field.min = scenario.min;
    field.max = max;
    return field;
}

function trace(view, result)
{
    const lines = scenario.trace.map(({ key, label }) =>
        words[label] + config.space + result.before[key] + config.arrow + result.after[key]);
    const count = result.fires.length
        ? words.fired + config.space + result.fires.join(config.separator)
        : words.noSource;
    lines.unshift(count);
    lines.push(result.events.join(config.arrow));
    if (result.waiting)
    {
        lines.push(words.waiting);
    }
    Report(view.output, lines.join(config.line));
}

function simulation(view)
{
    const opponents = Opponents();
    const enemy = Select(opponents, opponents[0]?.value);
    const hp = number(scenario.hero.hp, scenario.hero.maxHp);
    const times = number(scenario.repeats, scenario.maxRepeats);
    const amount = number(scenario.eventAmount, scenario.maxAmount);
    amount.min = scenario.minAmount;
    amount.required = true;
    const run = () =>
    {
        if (!hp.reportValidity() || !times.reportValidity() || !amount.reportValidity())
        {
            return;
        }
        try
        {
            trace(view, RunRules(view.card, {
                event: view.event.value,
                enemy: enemy.value,
                hp: hp.valueAsNumber,
                times: times.valueAsNumber,
                amount: amount.valueAsNumber,
            }));
        }
        catch (error)
        {
            Report(view.output, error.message, true);
        }
    };
    hp.required = times.required = true;
    view.run = Button(words.test, run, classes.primary);
    const side = El(DomTag.Div, classes.side);
    side.append(
        El(DomTag.Strong, '', words.scenario),
        Field(words.event, view.event),
        Field(words.enemy, enemy),
        Field(words.amount, amount),
        Group(Field(words.hp, hp), Field(words.times, times)),
        view.run,
        view.output,
        El(DomTag.Paragraph, classes.hint, words.context),
    );
    side.addEventListener(DomEvent.Input, () => validate(view));
    return side;
}

function revision(view, change)
{
    const next = structuredClone(view.card);
    change(next);
    if (codeOf(next) !== codeOf(view.card))
    {
        view.past.push(view.card);
        view.future.length = 0;
        view.card = next;
    }
    refresh(view);
}

function history(view, source, destination)
{
    if (source.length)
    {
        destination.push(view.card);
        view.card = source.pop();
        refresh(view);
    }
}

function validate(view)
{
    const pending = view.code.value !== codeOf(view.card);
    let issues = [];
    try
    {
        const rules = JSON.parse(view.code.value);
        issues = RuleProblems(rules);
        view.parsed = rules;
    }
    catch (error)
    {
        issues.push(error.message);
    }
    const invalid = Boolean(issues.length);
    const locked = invalid || pending;
    view.blocks.inert = pending;
    view.insert.disabled = pending;
    view.undo.disabled = pending || !view.past.length;
    view.redo.disabled = pending || !view.future.length;
    view.sync.disabled = invalid || !pending;
    view.run.disabled = locked || !view.card.triggers?.length;
    view.confirm.disabled = locked || view.code.value === view.original;
    const message = pending ? words.pending : words.valid;
    Report(view.status, issues.join(config.line) || message, invalid);
    const ready = view.card.triggers?.length ? words.testReady : words.noRules;
    Report(view.output, locked ? words.invalid : ready);
}

function refresh(view)
{
    const card = view.card;
    const rows = TriggerRowNodes({
        record: card,
        edit: change => revision(view, change),
        announce: () => {},
        tagChoices: TagChoices,
        isolated: true,
    });
    view.blocks.replaceChildren(...rows);
    view.code.value = codeOf(card);
    const last = card.triggers?.at(-1);
    if (last)
    {
        view.event.value = last.on;
        if (!view.event.value)
        {
            view.event.append(...Select([{ label: last.on, value: last.on }]).children);
            view.event.value = last.on;
        }
    }
    validate(view);
}

function source(view)
{
    const details = El(DomTag.Details, classes.group);
    const sync = () => revision(view, card => { card.triggers = view.parsed; });
    view.sync = Button(words.refresh, sync);
    view.code.spellcheck = false;
    view.code.addEventListener(DomEvent.Input, () => validate(view));
    details.append(
        El(DomTag.Summary, '', words.code),
        Field(words.source, view.code),
        Group(view.sync, Button(words.discard, () => refresh(view))),
    );
    return details;
}

function toolbar(view)
{
    const choices = Select(TriggerTemplateChoices());
    const add = () => revision(view, card => AddTriggerTemplateTo(card, choices.value));
    view.insert = Button(words.addTemplate, add, classes.primary);
    view.undo = Button(words.undo, () => history(view, view.past, view.future));
    view.redo = Button(words.redo, () => history(view, view.future, view.past));
    return Group(Field(words.template, choices), view.insert, view.undo, view.redo);
}

function fill(box, card)
{
    const view = {
        original: codeOf(card),
        card: structuredClone(card),
        past: [],
        future: [],
        event: Select(TriggerEventChoices()),
        status: Feedback(),
        output: Feedback(),
        code: El(DomTag.TextArea, classes.code),
        blocks: El(DomTag.Div, classes.body),
    };
    box.classList.add(classes.shell);
    const body = El(DomTag.Div, classes.body);
    const split = El(DomTag.Div, classes.split);
    body.append(toolbar(view), view.blocks, source(view), view.status);
    split.append(body, simulation(view));
    box.append(split);
    return {
        read: () => view.card,
        canClose: result => result !== null ||
            CanDiscard(view, view.code.value !== view.original || codeOf(view.card) !== view.original),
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
        fill: box => fill(box, card),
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
