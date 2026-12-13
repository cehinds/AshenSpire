import { Impact } from './rules/comparison.js';
import { DebugState, ResetRun, TestScenario } from './rules/debugger.js';
import { DomEvent, DomTag } from '../kit/dom.js';
import { El } from './kit/el.js';
import { Button, Feedback, Field, Group, Input, Report, Select } from './authorControls.js';
import { Opponents, ReplayRules } from './ruleSimulation.js';
import project from '../config/studioSettings.json' with { type: 'json' };
import config from './authoring.json' with { type: 'json' };
import lab from './ruleLab.json' with { type: 'json' };

const { classes, words, scenario } = config;
const labels = lab.words;
const styles = lab.classes;

function number(value, max, min = scenario.min)
{
    const field = Input(value, config.types.number);
    field.min = min;
    field.max = max;
    field.required = true;
    return field;
}

function summary(result)
{
    const count = result.fires.length
        ? words.fired + config.space + result.fires.join(config.separator)
        : words.noSource;
    return result.waiting
        ? [count, words.waiting].join(config.line)
        : count;
}

function readings(result)
{
    const rows = El(DomTag.Div, styles.facts);
    for (const { key, label } of scenario.trace)
    {
        const before = result.before[key];
        const after = result.after[key];
        const value = El(DomTag.Strong, '', [before, after].join(config.arrow));
        rows.append(El(DomTag.Span, '', words[label]), value);
    }
    return rows;
}

function sourceLine(decision, reveal)
{
    const { key, number, fired, reason, trigger } = decision;
    const label = [labels.rule, number].join(config.space);
    const title = fired ? [reason, fired].join(config.space) : reason;
    const node = El(DomTag.Details, styles.result);
    node.append(
        El(DomTag.Summary, '', [label, title].join(config.separator)),
        El(DomTag.Span, classes.hint, key),
        El(DomTag.Pre, '', JSON.stringify(trigger, null, config.indent)),
    );
    if (reveal)
    {
        node.append(Button(labels.showRule, () => reveal(number)));
    }
    return node;
}

function timeline(result, first = 0, reveal)
{
    const panel = El(DomTag.Section, styles.trace);
    const page = El(DomTag.Strong);
    const content = El(DomTag.Div, styles.step);
    const last = result.steps.length - 1;
    let index = Math.min(first, last);
    const previous = Button(labels.back, () => show(index - 1));
    const next = Button(labels.next, () => show(index + 1));
    function show(at)
    {
        index = at;
        const entry = result.steps[index];
        page.textContent = [labels.step, index + 1, lab.of, result.steps.length].join(config.space);
        previous.disabled = index === 0;
        next.disabled = index === last;
        const events = entry.events.join(config.arrow);
        content.replaceChildren(
            ...entry.decisions.map(decision => sourceLine(decision, reveal)),
            readings(entry),
            El(DomTag.Div, classes.hint, events),
        );
    }
    if (last < 0)
    {
        panel.append(El(DomTag.Div, classes.hint, labels.unavailable));
        return panel;
    }
    content.setAttribute(config.live, config.polite);
    panel.append(page, content);
    if (last > 0)
    {
        panel.append(Group(previous, next));
    }
    show(index);
    return panel;
}

function receipt(result, card)
{
    const details = El(DomTag.Details, styles.digest);
    const title = [labels.capture, result.digest].join(config.space);
    const { runtime, settings } = result;
    const source = { runtime, settings, triggers: card.triggers };
    const text = JSON.stringify(source, null, config.indent);
    details.append(El(DomTag.Summary, '', title), El(DomTag.Pre, '', text));
    return details;
}

function trace(view, result, replay, focus = 0)
{
    const messages = [summary(result)];
    if (replay)
    {
        messages.unshift(replay.matches ? labels.matched : labels.different);
        const changed = view.recordedRevision !== view.document.revision;
        if (changed || view.inputsChanged || view.pending)
        {
            messages.push(labels.previous);
        }
    }
    Report(view.output, messages.join(config.line), replay && !replay.matches);
    const totals = result.steps.length > 1 ? [readings(result)] : [];
    view.trace.replaceChildren(
        ...totals,
        timeline(result, replay?.firstDifference ?? focus, replay ? null : view.revealRule),
        receipt(result, view.recording.card),
    );
}

function scenarioControls(event)
{
    const opponents = Opponents();
    const enemy = Select(opponents, opponents[0]?.value);
    const hp = number(scenario.hero.hp, scenario.hero.maxHp);
    const times = number(scenario.repeats, scenario.maxRepeats);
    const amount = number(scenario.eventAmount, scenario.maxAmount, scenario.minAmount);
    const initial = project.sandbox?.seed ?? scenario.seed;
    const seed = number(initial, lab.seed.max, lab.seed.min);
    const controls = El(DomTag.Div, styles.inputs);
    controls.append(
        Field(words.event, event),
        Field(words.enemy, enemy),
        Group(Field(words.hp, hp), Field(words.amount, amount)),
        Group(Field(labels.seed, seed), Field(words.times, times)),
    );
    return {
        controls,
        read: () => [hp, amount, times, seed].every(field => field.reportValidity()) && {
            event: event.value,
            enemy: enemy.value,
            hp: hp.valueAsNumber,
            times: times.valueAsNumber,
            amount: amount.valueAsNumber,
            seed: seed.valueAsNumber,
        },
    };
}

function attempt(view, read, compare = false)
{
    try
    {
        if (!read)
        {
            const replay = ReplayRules(view.recording);
            trace(view, replay.result, replay);
            return;
        }
        const settings = read();
        if (!settings)
        {
            return;
        }

        const record = TestScenario(view.debugger, { card: view.card, settings });
        view.present(record);
        if (compare)
        {
            view.trace.replaceChildren(Impact(view.baseline, record.result), ...view.trace.children);
        }
        view.drawDebug?.();
    }
    catch (error)
    {
        ResetRun(view.debugger);
        view.drawDebug?.();
        view.trace.replaceChildren();
        Report(view.output, error.message, true);
    }
}

/**
 * Create a repeatable combat test and keep the previous recording isolated from the draft.
 * @param {object} view Lab view state.
 * @param {Function} validate Recheck the draft after a scenario edit.
 * @returns {HTMLElement} Scenario controls and trace.
 */
export function RuleBench(view, validate)
{
    const { controls, read } = scenarioControls(view.event);
    view.debugger ??= DebugState();
    view.readScenario = read;
    view.present = (recording, replay, focus) =>
    {
        view.recording = recording;
        view.recordedRevision = replay ? null : view.document.revision;
        view.inputsChanged = false;
        view.replay.disabled = false;
        trace(view, replay?.result ?? recording.result, replay, focus);
    };
    const side = El(DomTag.Div, classes.side);
    view.output = Feedback();
    view.trace = El(DomTag.Div, styles.result);
    view.run = Button(words.test, () => attempt(view, read), classes.primary);
    view.replay = Button(labels.replay, () => attempt(view), styles.replay);
    view.replay.disabled = true;
    view.compare = Button(labels.impact, () => attempt(view, read, true));
    view.compare.title = labels.impactHint;
    view.compare.hidden = !view.baseline;
    view.changeInputs = () =>
    {
        view.inputsChanged = true;
        ResetRun(view.debugger);
        validate(view);
        view.scenarioChanged?.();
        view.drawDebug?.();
    };
    controls.addEventListener(DomEvent.Input, view.changeInputs);
    side.append(
        El(DomTag.Strong, '', words.scenario),
        controls,
        Group(view.run, view.compare, view.replay),
        view.output,
        view.trace,
        El(DomTag.Paragraph, classes.hint, words.context),
    );
    return side;
}
