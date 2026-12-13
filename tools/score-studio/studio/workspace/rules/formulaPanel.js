import { FormulaField } from '../quickControls/formula.js';
import { DescribeFormula, FORMULA_OF } from '../../../engineAdapter.js';
import { DomEvent, DomTag, KeyName } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Feedback, Field, Group, Input, Report, Select } from '../authorControls.js';
import { StartRuleSession } from '../ruleSimulation.js';
import author from '../authoring.json' with { type: 'json' };
import config from './debug.json' with { type: 'json' };
import { Example, FormulaRules, FormulaSlots, Suggestions } from './expressions.js';
import { Inspect } from './debugger.js';
import { Highlight } from './syntax.js';
import { Bindings } from './bindings.js';

const { styles, words } = config;
const display = value =>
    JSON.stringify(
        value,
        null,
        author.indent,
    );
const note = text =>
    El(
        DomTag.Div,
        styles.small,
        text,
    );

function sampleValue(form)
{
    const { view } = form;
    const settings = view.readScenario();
    if (!settings)
    {
        throw new Error(words.badScenario);
    }
    form.sample ??= StartRuleSession({ ...view.card, triggers: form.rules }, settings);
    const result = Inspect(form.sample, form.expression);
    const description = DescribeFormula(form.expression);
    const message = [
        words.preview,
        String(result),
        description,
    ].filter(Boolean);
    Report(form.feedback, message.join(author.separator));
}

function evaluate(form)
{
    const {
        view,
        field,
        slot,
    } = form;
    view.formulaDirty = field.value !== display(slot.expression);
    form.pick.disabled = view.formulaDirty;
    form.apply.disabled = true;
    form.expression = null;
    form.valid = false;
    form.watch.disabled = true;
    form.syntax.replaceChildren(Highlight(field.value));
    if (view.pending !== view.formulaDirty)
    {
        view.check();
    }
    try
    {
        form.expression = JSON.parse(field.value);
        form.rules = FormulaRules(view.card, { path: slot.path, expression: form.expression });
        form.valid = true;
        form.apply.disabled = !view.formulaDirty;
        sampleValue(form);
        form.watch.disabled = false;
    }
    catch (error)
    {
        Report(
            form.feedback,
            error.message,
            true,
        );
    }
    form.drawBindings();
}

function replaceValue(form, value)
{
    form.field.value = display(value);
    evaluate(form);
}

function addWatch(form)
{
    const watches = form.view.debugger.watches;
    if (watches.some(entry => display(entry) === display(form.expression)))
    {
        Report(form.feedback, words.duplicateWatch);
        return;
    }
    watches.push(structuredClone(form.expression));
    Report(form.feedback, words.savedWatch);
}

function exampleButton({
    form,
    entity,
    row,
})
{
    const insert = () =>
        replaceValue(
            form,
            Example(row.id, {
                entity: entity.value,
                expression: form.expression ?? form.slot.expression,
            }),
        );
    const choice = Button(row.id, insert);
    choice.title = row.words;
    choice.append(El(
        DomTag.Span,
        styles.small,
        row.words,
    ));
    return choice;
}

function acceptMatch(search, list)
{
    search.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key !== KeyName.Enter)
        {
            return;
        }
        const match = list.querySelector(DomTag.Button);
        if (match)
        {
            event.preventDefault();
            event.stopPropagation();
            match.click();
        }
    });
}

function palette(form)
{
    const search = Input('');
    const entities = FORMULA_OF.map(value => ({ value, label: value }));
    const entity = Select(entities, config.reference);
    const list = El(DomTag.Div, styles.tokens);
    const draw = () =>
    {
        const matches = Suggestions(search.value);
        if (!matches.length)
        {
            list.replaceChildren(note(words.noMatch));
            return;
        }
        list.replaceChildren(...matches.map(row => exampleButton({
            form,
            entity,
            row,
        })));
    };
    acceptMatch(search, list);
    search.addEventListener(DomEvent.Input, draw);
    draw();
    return [
        Group(Field(words.autocomplete, search), Field(words.variable, entity)),
        note(words.sourceHint),
        list,
    ];
}

function fieldPicker(form)
{
    const { view, slots } = form;
    const choices = slots.map((slot, index) => ({
        label: [
            slot.op,
            slot.path.join(config.path),
            words.typed,
        ].join(author.separator),
        value: String(index),
    }));
    const index = Math.min(view.slotIndex ?? 0, slots.length - 1);
    form.slot = slots[index];
    form.pick = Select(choices, String(index));
    form.pick.addEventListener(DomEvent.Change, () =>
    {
        view.slotIndex = Number(form.pick.value);
        form.slot = slots[view.slotIndex];
        replaceValue(form, form.slot.expression);
    });
    return Field(words.path, form.pick);
}

function editControls(form, edit)
{
    form.field = El(DomTag.TextArea, styles.formula);
    form.field.spellcheck = false;
    form.apply = Button(
        words.apply,
        () => edit(card =>
        {
            card.triggers = form.rules;
        }),
        author.classes.primary,
    );
    form.watch = Button(words.addWatch, () => addWatch(form));
    const reset = Button(words.resetFormula, () => replaceValue(form, form.slot.expression));
    return Group(
        form.apply,
        reset,
        form.watch,
    );
}

/**
 * Edit the numeric input of an action without committing incomplete formulas to the draft.
 * @param {object} view Shared Rule Lab surface.
 * @param {Function} edit Apply a validated revision.
 * @returns {HTMLElement} Formula editor and live inspection.
 */
export function FormulaPanel(view, edit)
{
    const slots = FormulaSlots(view.card);
    if (!slots.length)
    {
        return note(words.noSlots);
    }
    const panel = El(DomTag.Section, styles.grid);
    const form = {
        view,
        slots,
        feedback: Feedback(),
        syntax: El(DomTag.Div),
    };
    const controls = editControls(form, edit);
    form.replace = value => replaceValue(form, value);
    panel.append(
        fieldPicker(form),
        FormulaField(words.source, form.field),
        controls,
        form.feedback,
        form.syntax,
        note(words.previewHint),
        Bindings(form),
        ...palette(form),
    );
    form.field.addEventListener(DomEvent.Input, () => evaluate(form));
    view.scenarioChanged = () =>
    {
        form.sample = null;
        evaluate(form);
    };
    replaceValue(form, form.slot.expression);
    return panel;
}
