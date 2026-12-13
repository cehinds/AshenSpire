import config from './instance.json' with { type: 'json' };
import { PlanPanelChanges } from './merge.js';
import { Ids, PaneConfig } from '../panels/panelsShared.js';
import { IsNeverRendered, TitleOf } from '../panels/panelsContext.js';
import { GetPanels } from '../panels/panelsStore.js';
import { InspectorTarget } from '../inspector/inspectorState.js';
import { CustomModal } from '../kit/modal.js';
import { El } from '../kit/el.js';
import { Button, CanDiscard, Feedback, Group, Report, Select } from '../authorControls.js';
import { SnapshotState, PushHistory, RestoreSnapshot } from '../../history.js';
import { PendingWeightCount } from '../../weightStaging.js';
import { StudioUi } from '../../studioState.js';

const { words } = config;
let serial = 0;

function panes()
{
    const model = GetPanels();
    const available = PaneConfig.panes.filter(row => !row.hidden && !IsNeverRendered(row.id));
    const ids = new Set([Ids.galleryTab, ...available.map(row => row.id)]);
    const excluded = new Set([...config.excluded, ...PaneConfig.gitViewPanes]);
    return [...ids].filter(id => !excluded.has(id))
        .map(value => ({ value, label: TitleOf(model, value) || value }));
}

function preferences()
{
    const entries = [];
    try
    {
        for (const key of config.keep)
        {
            const value = localStorage.getItem(key);
            if (value !== null)
            {
                entries.push([key, value]);
            }
        }
    }
    catch
    {
        // A private session works with default preferences if storage is unavailable.
    }
    return entries;
}

function snapshot()
{
    const values = JSON.parse(SnapshotState());
    for (const key of config.ignore)
    {
        delete values[key];
    }
    return values;
}

function plan(view)
{
    const child = view.child;
    if (!child || view.project !== StudioUi.projectSession?.Id || child.changedProject())
    {
        throw new Error(words.reject);
    }
    if (child.editing())
    {
        throw new Error(words.busy);
    }
    if (child.pending())
    {
        throw new Error(words.pending);
    }
    const result = PlanPanelChanges(
        child.baseline,
        child.read(),
        snapshot(),
    );
    if (result.conflicts.length)
    {
        throw new Error([words.stale, ...result.conflicts].join(config.separator));
    }
    if (result.changed.includes(config.scoring) && PendingWeightCount())
    {
        throw new Error(words.weights);
    }
    return result;
}

function apply(view)
{
    try
    {
        const { proposed, changed } = plan(view);
        if (changed.length)
        {
            PushHistory();
            RestoreSnapshot(JSON.stringify(proposed));
        }
        return true;
    }
    catch (error)
    {
        Report(
            view.status,
            error.message,
            true,
        );
        return false;
    }
}

function dirty(view)
{
    const child = view.child;
    return child && (child.editing() || child.pending()
        || JSON.stringify(child.baseline) !== JSON.stringify(child.read()));
}

function controls(view)
{
    const picker = Select(panes(), view.source.pane);
    picker.setAttribute(config.name, words.select);
    picker.onchange = () => view.child.choose(picker.value);
    const mode = Button(words.workspace, () =>
    {
        view.focused = !view.focused;
        mode.textContent = view.focused
            ? words.workspace
            : words.single;
        view.child.focus(view.focused);
    });
    const copy = Button(words.newCopy, () => OpenPanelCopy({ ...view.source, pane: picker.value }));
    const undo = Button(words.undo, () => view.child.undo());
    const redo = Button(words.redo, () => view.child.redo());
    const group = Group(
        picker,
        mode,
        undo,
        redo,
        copy,
    );
    group.inert = true;
    return group;
}

function load(view)
{
    const { frame, source } = view;
    view.confirm.disabled = true;
    Report(view.status, words.loading);
    const timeout = setTimeout(() =>
        Report(
            view.status,
            words.failed,
            true,
        ), config.timeout);
    frame[config.flag] = {
        ...source,
        snapshot: snapshot(),
        preferences: preferences(),
        ready(child)
        {
            clearTimeout(timeout);
            view.child = child;
            view.controls.inert = false;
            view.confirm.disabled = false;
            Report(view.status, words.ready);
        },
        fail(error)
        {
            clearTimeout(timeout);
            Report(
                view.status,
                error.message || words.failed,
                true,
            );
        },
    };
    frame.src = config.page;
    return () => clearTimeout(timeout);
}

function guardPage(event, view)
{
    if (dirty(view))
    {
        event.preventDefault();
    }
}

function fill(box, source)
{
    const frame = El(config.frame, config.className);
    frame.title = source.title;
    const view = {
        source,
        frame,
        project: StudioUi.projectSession?.Id,
        status: Feedback(),
        focused: true,
    };
    view.controls = controls(view);
    box.classList.add(config.body);
    box.append(view.controls, frame);
    const guard = event => guardPage(event, view);
    return {
        read: () => true,
        feedback: view.status,
        focus(confirm, cancel)
        {
            view.confirm = confirm;
            view.cancel = cancel;
            view.stop = load(view);
            window.addEventListener(config.beforeUnload, guard);
        },
        canClose: answer =>
            answer
                ? apply(view)
                : CanDiscard(view, dirty(view)),
        dispose()
        {
            window.removeEventListener(config.beforeUnload, guard);
            view.stop?.();
            view.child?.dispose();
        },
    };
}

/**
 * Open a new mounted workspace with a private history and panel selection.
 * @param {object} options Optional pane, record or scoring preset.
 * @returns {Promise} Resolves when the private editor closes.
 */
export function OpenPanelCopy(options = {})
{
    const pane = options.pane ?? Ids.galleryTab;
    const selected = options.selected === undefined
        ? InspectorTarget()
        : options.selected;
    const index = ++serial;
    const heading = options.name ?? TitleOf(GetPanels(), pane) ?? words.draft;
    const title = [heading, index].join(config.separator);
    const source = {
        ...options,
        pane,
        selected,
        title,
    };
    return CustomModal({
        documentKey: config.entryPrefix + index,
        title,
        confirm: words.apply,
        cancelLabel: words.close,
        fill: box => fill(box, source),
    });
}
