// The Desktop panel: version, channel, update, mode and repo rows, shown only in the desktop app.
import { CreateDesktopAdapter, FindDesktopBridge } from './desktopBridge.js';
import {
    ChannelOptions,
    CopyButtonState,
    CopySummary,
    KeptSummary,
    Mode,
    ModeLabel,
    ModeOptions,
    RepoFolderLabel,
    UpdateConfirmText,
    UpdateRowState,
    UpdateStatus,
    UpdateStep,
    VersionHover,
    VersionLabel,
} from './desktopPanelModel.js';
import { StudioText } from './studioText.js';

const ElementId = Object.freeze(
    {
        panel: 'desktop-modal',
        body: 'desktop-modal-body',
        menuEntry: 'menu-desktop',
        confirm: 'desktop-confirm-modal',
        confirmYes: 'desktop-confirm-yes',
        channel: 'desktop-channel',
        mode: 'desktop-mode',
        updateButton: 'desktop-update-button',
        linkButton: 'desktop-link-button',
        copyButton: 'desktop-copy-button',
    },
);
const CssClass = Object.freeze(
    {
        modal: 'studio-modal',
        panel: 'desktop-panel',
        row: 'desktop-row',
        label: 'desktop-row-label',
        value: 'desktop-row-value',
        text: 'desktop-text',
        path: 'desktop-path',
        note: 'desktop-note',
        button: 's-btn',
        primary: 's-btn-primary',
        actions: 'modal-actions',
        question: 'desktop-question',
        tonePrefix: 'desktop-tone-',
    },
);
const CONFIRM_VALUE = 'confirm';
const CANCEL_VALUE = 'cancel';
const DIALOG_FORM_METHOD = 'dialog';

function createElement(tag, className, text = '')
{
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

function createButton(label, onClick, options = {})
{
    const button = createElement('button', CssClass.button, label);
    button.type = 'button';
    button.id = options.id ?? '';
    button.disabled = Boolean(options.disabled);
    button.title = options.title ?? '';
    button.addEventListener('click', onClick);
    return button;
}

function createSelect(id, options, onChange)
{
    const select = document.createElement('select');
    select.id = id;
    for (const option of options)
    {
        const optionElement = new Option(option.label, option.value, false, option.selected);
        select.append(optionElement);
    }
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

function createRow(labelText, valueNodes, title = '')
{
    const row = createElement('div', CssClass.row);
    const value = createElement('div', CssClass.value);
    value.append(...valueNodes);
    row.append(createElement('span', CssClass.label, labelText), value);
    row.title = title;
    return row;
}

function createStatus(text, tone, title = '')
{
    const status = createElement('span', `${CssClass.text} ${CssClass.tonePrefix}${tone}`, text);
    status.title = title;
    return status;
}

// Resolves true when the owner confirms; Cancel and Escape resolve false.
function askConfirm(question, yesLabel)
{
    return new Promise((resolve) =>
    {
        const dialog = createElement('dialog', CssClass.modal);
        dialog.id = ElementId.confirm;
        const form = document.createElement('form');
        form.method = DIALOG_FORM_METHOD;
        const actions = createElement('div', CssClass.actions);
        const cancelLabel = StudioText('desktopPanel.confirm.cancel');
        const cancel = createElement('button', CssClass.button, cancelLabel);
        cancel.value = CANCEL_VALUE;
        const yes = createElement('button', `${CssClass.button} ${CssClass.primary}`, yesLabel);
        yes.value = CONFIRM_VALUE;
        yes.id = ElementId.confirmYes;
        actions.append(cancel, yes);
        form.append(createElement('p', CssClass.question, question), actions);
        dialog.append(form);
        dialog.addEventListener('close', () =>
        {
            resolve(dialog.returnValue === CONFIRM_VALUE);
            dialog.remove();
        });
        document.body.append(dialog);
        dialog.showModal();
    });
}

function failureMessage(error)
{
    return error?.message || StudioText('desktopPanel.panel.unavailable');
}

function createPanelDialog(onClose)
{
    const dialog = createElement('dialog', `${CssClass.modal} ${CssClass.panel}`);
    dialog.id = ElementId.panel;
    const form = document.createElement('form');
    form.method = DIALOG_FORM_METHOD;
    const heading = document.createElement('h3');
    heading.textContent = StudioText('desktopPanel.panel.heading');
    const body = createElement('div', '');
    body.id = ElementId.body;
    const actions = createElement('div', CssClass.actions);
    const closeLabel = StudioText('desktopPanel.panel.close');
    actions.append(createElement('button', CssClass.button, closeLabel));
    form.append(heading, body, actions);
    dialog.append(form);
    dialog.addEventListener('close', onClose);
    return { dialog, body };
}

/**
 * Builds the Desktop panel over a bridge adapter; returns open().
 * `toast` shows one short line; tests pass a fake adapter and toast.
 */
export function CreateDesktopPanel({ adapter, toast })
{
    const session = {
        info: null,
        check: null,
        busyText: '',
        // Kept apart from busyText, which any finished panel action clears.
        updating: false,
        copySummary: null,
        keptSummary: null,
    };
    const { dialog, body } = createPanelDialog(() => body.replaceChildren());

    async function refreshInfo()
    {
        session.info = await adapter.getInfo();
        const kept = session.info?.lastUpdate?.kept;
        if (kept)
        {
            session.keptSummary = KeptSummary(kept);
        }
    }

    async function run(task)
    {
        try
        {
            await task();
        }
        catch (error)
        {
            toast(failureMessage(error));
        }
        finally
        {
            session.busyText = '';
        }
        if (session.info)
        {
            render();
        }
    }

    function updateRow()
    {
        const { info } = session;
        const state = UpdateRowState(session.check, info.channel);
        const updatingText = session.updating
            ? StudioText('desktopPanel.update.applying')
            : '';
        const busyText = updatingText || session.busyText;
        const busy = Boolean(busyText);
        const button = createButton(
            state.buttonLabel,
            () => run(() => onUpdateClick(state.step)),
            {
                id: ElementId.updateButton,
                disabled: busy,
            },
        );
        const status = createStatus(busyText || state.text, state.tone, state.text);
        return createRow(StudioText('desktopPanel.panel.updateRow'), [status, button]);
    }

    function repoRow()
    {
        const { info } = session;
        const pathClass = `${CssClass.text} ${CssClass.path}`;
        const path = createElement('span', pathClass, RepoFolderLabel(info));
        path.title = info.repoFolder || '';
        const link = createButton(
            StudioText('desktopPanel.repo.link'),
            () => run(onLinkClick),
            { id: ElementId.linkButton },
        );
        return createRow(StudioText('desktopPanel.panel.repoRow'), [path, link]);
    }

    function editsRow()
    {
        const copyState = CopyButtonState(session.info);
        const nodes = [];
        if (session.copySummary)
        {
            nodes.push(
                createStatus(
                    session.copySummary.text,
                    session.copySummary.tone,
                    session.copySummary.hover,
                ),
            );
        }
        nodes.push(
            createButton(
                StudioText('desktopPanel.copy.button'),
                () => run(onCopyClick),
                {
                    id: ElementId.copyButton,
                    disabled: copyState.disabled,
                    title: copyState.title,
                },
            ),
        );
        return createRow(StudioText('desktopPanel.panel.editsRow'), nodes, copyState.title);
    }

    function render()
    {
        const { info } = session;
        const channel = createSelect(
            ElementId.channel,
            ChannelOptions(info),
            (value) => run(() => onChannelChange(value)),
        );
        const mode = createSelect(
            ElementId.mode,
            ModeOptions(info),
            (value) => run(() => onModeChange(value)),
        );
        const version = createStatus(VersionLabel(info), 'neutral', VersionHover(info));
        const rows = [
            createRow(StudioText('desktopPanel.panel.versionRow'), [version], VersionHover(info)),
            createRow(StudioText('desktopPanel.panel.channelRow'), [channel]),
            updateRow(),
        ];
        if (session.keptSummary)
        {
            const note = createElement('div', CssClass.note, session.keptSummary.text);
            note.title = session.keptSummary.hover;
            rows.push(note);
        }
        rows.push(
            createRow(StudioText('desktopPanel.panel.modeRow'), [mode]),
            repoRow(),
            editsRow(),
        );
        body.replaceChildren(...rows);
    }

    async function onChannelChange(channel)
    {
        const result = await adapter.setChannel(channel);
        session.info = { ...session.info, channel: result?.channel ?? channel };
        session.check = null;
        session.keptSummary = null;
    }

    async function checkChannel(channel)
    {
        try
        {
            return await adapter.checkForUpdate(channel);
        }
        catch (error)
        {
            return {
                status: UpdateStatus.error,
                message: failureMessage(error),
            };
        }
    }

    // A rejected bridge call becomes an error result, and the busy state always clears.
    async function applyUpdate(channel)
    {
        session.updating = true;
        render();
        try
        {
            return await adapter.applyUpdate(channel);
        }
        catch (error)
        {
            return { ok: false, message: failureMessage(error) };
        }
        finally
        {
            session.updating = false;
        }
    }

    // The update installs from the channel that was checked, never from a later selection.
    async function applyChecked(check, channel)
    {
        const confirmed = await askConfirm(
            UpdateConfirmText(check, channel),
            StudioText('desktopPanel.confirm.updateYes'),
        );
        if (!confirmed)
        {
            return;
        }
        const result = await applyUpdate(channel);
        session.keptSummary = KeptSummary(result?.kept);
        if (!result?.ok)
        {
            session.check = {
                status: UpdateStatus.error,
                message: result?.message || StudioText('desktopPanel.update.failed'),
            };
        }
    }

    async function onUpdateClick(step)
    {
        const channel = session.info.channel;
        if (step === UpdateStep.install)
        {
            const result = await applyUpdate(channel);
            if (!result?.ok)
            {
                toast(result?.message || StudioText('desktopPanel.update.failed'));
            }
            return;
        }
        session.busyText = StudioText('desktopPanel.update.checking');
        render();
        const check = await checkChannel(channel);
        session.busyText = '';
        const stillSelected = session.info.channel === channel;
        session.check = stillSelected
            ? check
            : null;
        render();
        if (stillSelected && check.status === UpdateStatus.available)
        {
            await applyChecked(check, channel);
        }
    }

    async function onModeChange(mode)
    {
        const confirmed = await askConfirm(
            StudioText('desktopPanel.confirm.mode', { mode: ModeLabel(mode) }),
            StudioText('desktopPanel.confirm.modeYes'),
        );
        if (!confirmed)
        {
            return;
        }
        const result = await adapter.setMode(mode);
        if (result?.ok === false)
        {
            toast(result.message || StudioText('desktopPanel.panel.unavailable'));
            return;
        }
        session.info = { ...session.info, mode: result?.mode ?? mode };
    }

    async function onLinkClick()
    {
        const result = await adapter.chooseRepoFolder();
        if (!result?.ok)
        {
            if (result?.message)
            {
                toast(result.message);
            }
            return;
        }
        await refreshInfo();
    }

    async function onCopyClick()
    {
        const confirmed = await askConfirm(
            StudioText('desktopPanel.confirm.copy'),
            StudioText('desktopPanel.confirm.copyYes'),
        );
        if (!confirmed)
        {
            return;
        }
        const result = await adapter.copyEditsToRepo();
        if (!result?.ok)
        {
            toast(result?.message || StudioText('desktopPanel.copy.failed'));
            return;
        }
        session.copySummary = CopySummary(result);
        toast(session.copySummary.text);
    }

    async function open()
    {
        if (!dialog.isConnected)
        {
            document.body.append(dialog);
        }
        await run(refreshInfo);
        if (session.info && !dialog.open)
        {
            dialog.showModal();
        }
    }

    return Object.freeze({ open });
}

/** Adds the Desktop menu entry and builds the panel, only when the desktop bridge exists. */
export function InitDesktopPanel({ toast, addMenuEntry, scope = globalThis })
{
    const bridge = FindDesktopBridge(scope);
    if (!bridge)
    {
        return null;
    }
    const panel = CreateDesktopPanel(
        {
            adapter: CreateDesktopAdapter(bridge),
            toast,
        },
    );
    addMenuEntry(
        {
            group: StudioText('desktopPanel.menu.group'),
            id: ElementId.menuEntry,
            text: StudioText('desktopPanel.menu.open'),
            run: panel.open,
        },
    );
    return panel;
}
