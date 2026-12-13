import { Button, Feedback, Report } from '../authorControls.js';
import { Modal } from '../kit/modal.js';
import { DomAttr } from '../../kit/dom.js';
import { StudioBalance } from './host.js';
import { BalanceSession } from './session.js';
import { ShowWeights } from './sheet.js';
import { ShowReport } from './reports.js';
import { ShowHistory, ShowProfiles } from './library.js';
import { BalanceControls } from './controls.js';
import table from './balance.json' with { type: 'json' };
import shared from '../authoring.json' with { type: 'json' };

const {
    action,
    bar,
    css,
    div,
    label,
    words,
} = BalanceControls;

const {
    views,
    metrics,
    analysis,
} = table;
const sections = new Map([
    [views.weights, ShowWeights],
    [views.profiles, ShowProfiles],
    [views.history, ShowHistory],
]);

function switchView(view, mode)
{
    view.mode = mode;
    view.draw();
}

function navigation(view)
{
    const tabs = div(css.tabs);
    for (const mode of Object.values(views))
    {
        const tab = action(mode, () => switchView(view, mode));
        view.tabs.set(mode, tab);
        tabs.append(tab);
    }
    return tabs;
}

function review(view)
{
    view.query = '';
    view.group = words.all;
    view.changed = true;
    switchView(view, views.impact);
}

async function discard(view)
{
    const answer = await Modal({
        title: words.confirmDiscard,
        confirm: words.discard,
        danger: true,
    });
    if (answer && !view.closed)
    {
        view.session.discard();
        view.draw();
    }
}

function toolbar(view)
{
    const operate = task => () => view.run(() =>
    {
        task();
        view.draw();
    });
    view.undo = Button(shared.words.undo, operate(view.session.undo));
    view.redo = Button(shared.words.redo, operate(view.session.redo));
    view.review = Button(words.review, () => review(view));
    view.discard = Button(words.discard, () => view.run(() => discard(view)));
    view.apply = Button(
        words.apply,
        () => view.run(() =>
        {
            view.session.apply();
            view.draw();
            view.message(words.applied);
        }),
        shared.classes.primary,
    );
    const tools = bar(
        view.undo,
        view.redo,
        view.discard,
        view.review,
        view.apply,
    );
    const header = div(css.header);
    header.append(view.metrics, tools);
    return header;
}

function sync(view)
{
    const {
        totals,
        draft,
        appliedUndo,
        appliedRedo,
    } = view.session;
    view.undo.disabled = !draft.canUndo && !(appliedUndo && !totals.edits);
    view.redo.disabled = !draft.canRedo && !(appliedRedo && !totals.edits);
    view.undo.textContent = draft.canUndo || !appliedUndo
        ? words.undo
        : words.undoLive;
    view.redo.textContent = draft.canRedo || !appliedRedo
        ? words.redo
        : words.redoLive;
    view.apply.disabled = !totals.edits;
    view.review.disabled = !totals.edits;
    view.discard.disabled = !totals.edits;
    view.metrics.replaceChildren();
    for (const [key, text] of Object.entries(metrics))
    {
        const entry = div(css.metric);
        entry.append(label(text, css.muted), label(totals[key]));
        view.metrics.append(entry);
    }
    for (const [mode, button] of view.tabs)
    {
        button.setAttribute(DomAttr.ariaPressed, view.mode === mode);
    }
    view.message(
        totals.edits
            ? words.staged
            : words.unchanged,
    );
}

function draw(view)
{
    const prior = view.body.querySelector(table.scroll);
    const position = view.mode === view.previous
        ? prior?.scrollTop
        : 0;
    view.previous = view.mode;
    view.sync();
    view.body.replaceChildren();
    const render = sections.get(view.mode) ?? ShowReport;
    render(view);
    const scroll = view.body.querySelector(table.scroll);
    if (scroll && position)
    {
        scroll.scrollTop = position;
    }
}

async function run(view, task)
{
    try
    {
        await task();
    }
    catch (error)
    {
        if (!view.closed)
        {
            view.draw();
            view.message(error.message || words.error, true);
        }
    }
}

function createView(options, host)
{
    const sim = Object.entries(table.draws).map(([id, rule]) => [id, rule.value]);
    const view = {
        options,
        session: BalanceSession(host),
        metrics: div(css.metrics),
        body: div(css.body),
        status: Feedback(),
        mode: views.weights,
        tabs: new Map(),
        selected: new Set(),
        group: words.all,
        section: words.all,
        query: '',
        weightQuery: '',
        threshold: analysis.threshold,
        order: table.order.change,
        changed: false,
        sim: Object.fromEntries(sim),
        operation: table.operations.add,
        amount: analysis.initialValue,
    };
    view.run = task => run(view, task);
    view.sync = () => sync(view);
    view.draw = () => draw(view);
    view.stage = next =>
    {
        view.session.edit(next);
        view.draw();
    };
    view.message = (text, error) =>
        Report(
            view.status,
            text,
            error,
        );
    return view;
}

/**
 * Mounts the balancing workspace inside a Studio document.
 * @param {HTMLElement} root The document content slot.
 * @param {object} [options] Optional storage and Studio adapters.
 * @returns {object} Methods for host refresh, close checks and disposal.
 */
export function MountBalance(root, options = {})
{
    const host = options.host ?? StudioBalance;
    const view = createView(options, host);
    const shell = div(css.shell);
    shell.append(
        navigation(view),
        toolbar(view),
        view.status,
        view.body,
    );
    root.replaceChildren(shell);
    view.draw();
    const refresh = () => view.run(() =>
    {
        if (!view.closed && view.session.refresh())
        {
            view.draw();
        }
    });
    const unsubscribe = host.subscribe(refresh);
    return {
        refresh,
        // Edits go straight to Studio's persistent pending weights, even before Apply.
        canClose: () => true,
        dispose()
        {
            view.closed = true;
            unsubscribe();
            shell.remove();
        },
    };
}
