// The update modal: check, offer, a progress bar with stage labels, then Update ready.
// It draws desktopUpdateModel.js's state and runs the bridge calls between phases.
import uiConfig from './desktopUi.json' with { type: 'json' };
import {
    Action,
    ActionLabel,
    EventType,
    InitialUpdateState,
    Kind,
    OverallPercent,
    Phase,
    ReduceUpdate,
    StageRows,
    UpdateView,
} from './desktopUpdateModel.js';
import { CreateButton, CreateElement, DialogClass, FailureMessage } from './desktopDialogs.js';
import { DomTag, DomEvent } from './studio/kit/dom.js';

const config = uiConfig.update;
const PRIMARY_ACTIONS = Object.freeze(
    [
        Action.update,
        Action.download,
        Action.run,
        Action.restart,
        Action.reload,
    ],
);
const CssClass = Object.freeze(
    {
        panel: 'desktop-update',
        lines: 'desktop-update-lines',
        stages: 'desktop-update-stages',
        stage: 'desktop-update-stage',
        stageStatusPrefix: 'is-',
        bar: 'desktop-update-bar',
    },
);
const DATA_STAGE = 'data-stage';
const DATA_STATUS = 'data-status';

function renderStages(state)
{
    const list = CreateElement(DomTag.UnorderedList, CssClass.stages);
    list.id = config.stagesId;
    for (const row of StageRows(state))
    {
        const item = CreateElement(DomTag.ListItem, CssClass.stage, row.label);
        item.classList.add(`${CssClass.stageStatusPrefix}${row.status}`);
        item.setAttribute(DATA_STAGE, row.id);
        item.setAttribute(DATA_STATUS, row.status);
        list.append(item);
    }
    return list;
}

function renderBar(state)
{
    const bar = document.createElement('progress');
    bar.id = config.barId;
    bar.className = CssClass.bar;
    bar.max = config.maxPercent;
    bar.value = OverallPercent(state);
    return bar;
}

function renderLines(lines)
{
    const box = CreateElement(DomTag.Div, CssClass.lines);
    box.id = config.statusId;
    lines.forEach((line) => box.append(CreateElement(DomTag.Paragraph, '', line)));
    return box;
}

/**
 * Builds the update modal over a bridge adapter; returns open(info).
 * `toast` shows one short line when a bridge call fails outright.
 */
export function CreateUpdateModal({ adapter, toast })
{
    let state = InitialUpdateState();
    let info = null;
    let unsubscribe = () => undefined;
    // Each opening is a session; a check that resolves after its dialog closed is dropped.
    let session = 0;
    const dialog = CreateElement(DomTag.Dialog, `${DialogClass.modal} ${CssClass.panel}`);
    dialog.id = config.dialogId;
    // A running update cannot be dismissed with Escape.
    dialog.addEventListener(DomEvent.Cancel, (event) =>
    {
        if (state.phase === Phase.progress)
        {
            event.preventDefault();
        }
    });

    function dispatch(event)
    {
        state = ReduceUpdate(state, event);
        render();
    }

    function actionButton(action)
    {
        const handler = () => runAction(action);
        return CreateButton(
            ActionLabel(action),
            handler,
            {
                id: `${config.actionIdPrefix}${action}`,
                primary: PRIMARY_ACTIONS.includes(action),
            },
        );
    }

    function render()
    {
        const view = UpdateView(state, info);
        const heading = document.createElement(DomTag.Heading3);
        heading.textContent = view.heading;
        const parts = [heading, renderLines(view.lines)];
        if (state.phase === Phase.progress || state.phase === Phase.ready)
        {
            parts.push(renderBar(state), renderStages(state));
        }
        const actions = CreateElement(DomTag.Div, DialogClass.actions);
        actions.append(...view.actions.map(actionButton));
        dialog.replaceChildren(...parts, actions);
    }

    async function checkChannel()
    {
        try
        {
            return await adapter.checkForUpdate(info.channel);
        }
        catch (error)
        {
            return { status: 'error', message: FailureMessage(error) };
        }
    }

    async function startInstall()
    {
        const isInstaller = state.kind === Kind.installer;
        dispatch({ type: EventType.start, kind: state.kind });
        unsubscribe = adapter.onUpdateProgress((event) =>
        {
            dispatch({ type: EventType.progress, ...event });
        });
        try
        {
            const result = isInstaller
                ? await adapter.downloadInstaller(info.channel)
                : await adapter.installUpdate(info.channel);
            finishInstall(result);
        }
        catch (error)
        {
            dispatch({ type: EventType.fail, message: FailureMessage(error) });
        }
        finally
        {
            unsubscribe();
        }
    }

    function finishInstall(result)
    {
        if (!result?.ok)
        {
            dispatch({ type: EventType.fail, message: result?.message ?? '' });
            return;
        }
        dispatch({ type: EventType.done, version: result.version, kept: result.kept });
    }

    async function restart()
    {
        dialog.close();
        try
        {
            await adapter.restartStudio();
        }
        catch (error)
        {
            toast(FailureMessage(error));
        }
    }

    async function runInstaller()
    {
        const result = await adapter.runInstaller();
        if (!result?.ok)
        {
            dispatch({ type: EventType.fail, message: result?.message ?? '' });
        }
    }

    const ACTIONS = {
        [Action.update]: startInstall,
        [Action.download]: startInstall,
        [Action.restart]: restart,
        [Action.run]: runInstaller,
        [Action.reload]: () => window.location.reload(),
        [Action.later]: () => dialog.close(),
        [Action.cancel]: () => dialog.close(),
        [Action.close]: () => dialog.close(),
    };

    function runAction(action)
    {
        return ACTIONS[action]();
    }

    async function open()
    {
        if (dialog.open)
        {
            return;
        }
        session += 1;
        const openedSession = session;
        info = await adapter.getInfo();
        state = ReduceUpdate(InitialUpdateState(), { type: EventType.check });
        render();
        document.body.append(dialog);
        dialog.showModal();
        const result = await checkChannel();
        if (openedSession !== session || !dialog.open)
        {
            return;
        }
        dispatch({ type: EventType.checked, result });
    }

    dialog.addEventListener(DomEvent.Close, () =>
    {
        session += 1;
        unsubscribe();
        dialog.remove();
    });

    return Object.freeze({ open });
}
