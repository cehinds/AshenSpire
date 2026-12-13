import { DomAttr, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Field, Group, Input, Report } from '../authorControls.js';
import { ReplayRules } from '../ruleSimulation.js';
import author from '../authoring.json' with { type: 'json' };
import config from './debug.json' with { type: 'json' };
import { Advance, Inspect, ReadWatches, ResetRun } from './debugger.js';
import { Highlight } from './syntax.js';
import { Reading } from './profileDisplay.js';

const { words, styles } = config;
const text = (...parts) => parts.join(author.space);
const note = label =>
    El(
        DomTag.Div,
        styles.small,
        label,
    );
const duration = elapsed => text(elapsed.toFixed(config.profileDigits), words.ms);

function section(title, children)
{
    const area = El(DomTag.Section, styles.panel);
    area.append(
        El(
            DomTag.Strong,
            '',
            title,
        ),
        ...children,
    );
    return area;
}

/**
 * A trigger breakpoint is shared by its graph entry and its debugger switch.
 * @param {object} state Editor debugger.
 * @param {number} number One-based trigger number from the runtime decision.
 * @returns {HTMLButtonElement} Accessible toggle.
 */
export function Breakpoint(state, number)
{
    const button = Button('', () =>
    {
        if (state.breaks.has(number))
        {
            state.breaks.delete(number);
        }
        else
        {
            state.breaks.add(number);
        }
        paint();
    });
    const paint = () =>
    {
        const active = state.breaks.has(number);
        button.textContent = text(
            active
                ? words.removePause
                : words.pause,
            number,
        );
        button.setAttribute(DomAttr.ariaPressed, String(active));
        button.classList.toggle(styles.active, active);
    };
    paint();
    return button;
}

function breakpoints(view)
{
    const picks = (view.card.triggers ?? []).map((row, index) =>
        Group(Breakpoint(view.debugger, index + 1), note(row.on))
    );
    return section(words.breaks, [...picks, note(words.pauseHint)]);
}

function advance(view, single)
{
    try
    {
        const settings = view.readScenario();
        if (!settings)
        {
            return;
        }
        const record = Advance(view.debugger, {
            card: view.card,
            settings,
            single,
        });
        view.present(
            record,
            null,
            record.result.steps.length - 1,
        );
        view.drawDebug();
    }
    catch (error)
    {
        ResetRun(view.debugger);
        view.drawDebug();
        Report(
            view.output,
            error.message,
            true,
        );
    }
}

function statusLine(state, done)
{
    const stopped = state.frames.length
        ? words.stop
        : words.first;
    const status = done
        ? words.ended
        : stopped;
    const message = state.pause && !done
        ? text(words.paused, state.pause)
        : status;
    const timing = state.frames.reduce((sum, frame) => sum + frame.elapsed, 0);
    const report = [
        message,
        text(state.frames.length, words.steps),
        duration(timing),
    ];
    return El(
        DomTag.Strong,
        styles.value,
        report.join(author.separator),
    );
}

/**
 * Share one set of stepping semantics between the editor and the debugger.
 * @param {object} view Current Rule Lab.
 * @returns {HTMLElement} Buttons and current breakpoint status.
 */
export function RunControls(view)
{
    const state = view.debugger;
    const step = Button(
        words.step,
        () => advance(view, true),
        author.classes.primary,
    );
    const resume = Button(words.cont, () => advance(view, false));
    const restart = Button(words.reset, () =>
    {
        ResetRun(state);
        view.check();
        view.drawDebug();
    });
    const done = state.session?.done();
    step.disabled = Boolean(view.run.disabled || done);
    resume.disabled = step.disabled;
    restart.disabled = !state.session;
    return section(words.controls, [
        note(words.pausedHint),
        Group(
            step,
            resume,
            restart,
        ),
        statusLine(state, done),
    ]);
}

function watchRow(
    view,
    row,
    index,
)
{
    const remove = Button(words.remove, () =>
    {
        view.debugger.watches.splice(index, 1);
        view.drawDebug();
    });
    const reading = El(DomTag.Div, styles.item);
    const value = row.error ?? String(row.value ?? words.noData);
    reading.append(
        Highlight(JSON.stringify(row.expression)),
        El(
            DomTag.Strong,
            styles.value,
            value,
        ),
        remove,
    );
    return reading;
}

function watchButton(view, field)
{
    const state = view.debugger;
    const add = Button(words.addWatch, () =>
    {
        try
        {
            const expression = JSON.parse(field.value);
            Inspect(state.session, expression);
            state.watches.push(expression);
            view.drawDebug();
        }
        catch (error)
        {
            Report(
                view.output,
                error.message,
                true,
            );
        }
    });
    add.disabled = !state.session;
    return add;
}

function watches(view)
{
    const state = view.debugger;
    const rows = state.session
        ? ReadWatches(state)
        : state.watches.map(expression => ({ expression }));
    const field = Input('');
    const reset = Button(words.resetWatch, () =>
    {
        state.watches = structuredClone(config.watches);
        view.drawDebug();
    });
    const add = watchButton(view, field);
    return section(words.watched, [
        ...rows.map((row, index) =>
            watchRow(
                view,
                row,
                index,
            )
        ),
        Group(
            Field(words.watchName, field),
            add,
            reset,
        ),
        note(words.watchHint),
    ]);
}

function nodeReading(node)
{
    return note([
        node.key,
        node.label,
        Reading(node),
    ].join(author.separator));
}

function profile(state)
{
    const rows = state.frames.map((frame, index) =>
    {
        const line = El(DomTag.Details, styles.saved);
        const {
            step,
            elapsed,
            before,
            after,
        } = frame;
        const fires = step.decisions.reduce((sum, row) => sum + row.fired, 0);
        const title = [
            text(words.step, index + 1),
            text(fires, words.fired),
            text(step.events.length, words.events),
            duration(elapsed),
        ].join(author.separator);
        line.append(
            El(
                DomTag.Summary,
                '',
                title,
            ),
            note(step.events.join(author.arrow)),
            ...frame.nodes.map(nodeReading),
            ...after.map((row, position) =>
            {
                const old = before[position];
                const values = [old.error ?? old.value, row.error ?? row.value];
                return note(
                    JSON.stringify(row.expression) + config.equals
                        + values.join(author.arrow),
                );
            }),
        );
        return line;
    });
    return section(words.profile, [note(words.profileHint), ...rows]);
}

function historyActions(
    view,
    record,
    edit,
)
{
    const recall = Button(words.replay, () =>
    {
        try
        {
            view.present(record, ReplayRules(record));
        }
        catch (error)
        {
            Report(
                view.output,
                error.message,
                true,
            );
        }
    });
    const restore = Button(words.restore, () => edit(card =>
    {
        card.triggers = structuredClone(record.card.triggers);
    }));
    return Group(recall, restore);
}

function historyRow(
    view,
    record,
    edit,
)
{
    const { settings, digest } = record.result;
    const title = [
        settings.event,
        settings.seed,
        digest,
    ].join(author.separator);
    const row = El(DomTag.Details, styles.saved);
    row.append(
        El(
            DomTag.Summary,
            '',
            title,
        ),
        historyActions(
            view,
            record,
            edit,
        ),
        Highlight(
            JSON.stringify(
                { settings, triggers: record.card.triggers },
                null,
                author.indent,
            ),
        ),
    );
    return row;
}

function history(view, edit)
{
    const { history } = view.debugger;
    if (!history.length)
    {
        return section(words.history, [note(words.historyEmpty)]);
    }
    const clear = Button(words.clear, () =>
    {
        history.length = 0;
        view.debugger.lastRun = null;
        view.drawDebug();
    });
    return section(words.history, [
        note(words.historyHint),
        ...history.map(record =>
            historyRow(
                view,
                record,
                edit,
            )
        ),
        clear,
    ]);
}

/**
 * Show the actual paused simulation and traces from completed or partial runs.
 * @param {object} view Rule Lab surface.
 * @param {Function} edit Apply the chosen historical trigger list.
 * @returns {HTMLElement} Execution controls.
 */
export function DebugPanel(view, edit)
{
    const panel = El(DomTag.Div, styles.grid);
    view.drawDebug = () =>
    {
        const frames = view.debugger.frames;
        panel.replaceChildren(
            RunControls(view),
            breakpoints(view),
            watches(view),
            ...(frames.length
                ? [profile(view.debugger)]
                : []),
            history(view, edit),
        );
    };
    view.drawDebug();
    return panel;
}
