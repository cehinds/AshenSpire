// The Advanced settings modal (File > Advanced settings…): dense one-line rows, a hint on hover.
// Desktop rows (channel, mode, folders) show only in the desktop app; the Studio rows edit the
// page's own controls, so the old More menu's fields live here.
import {
    AdvancedConfig,
    ChoiceOptions,
    ModeName,
    PathText,
    RowHint,
    RowLabel,
    RowType,
    VisibleRows,
} from './advancedSettingsModel.js';
import {
    AskConfirm,
    CreateButton,
    CreateElement,
    CreateSelect,
    DialogClass,
    FailureMessage,
} from './desktopDialogs.js';
import { StudioText } from './studioText.js';
import {
    DisabledFeatureIds,
    KnownFeatures,
    SetFeatureEnabled,
} from './studio/features/featureRegistry.js';

const CssClass = Object.freeze(
    {
        panel: 'desktop-panel',
        row: 'desktop-row',
        label: 'desktop-row-label',
        value: 'desktop-row-value',
        path: 'desktop-path',
        input: 'desktop-input',
    },
);
const DIALOG_FORM_METHOD = 'dialog';
const FIELD_ID_PREFIX = 'advanced-';
const EVENT_INPUT = 'input';
const EVENT_CHANGE = 'change';

function pageControl(row)
{
    return document.getElementById(row.elementId);
}

function createRow(row, valueNodes)
{
    const line = CreateElement('div', CssClass.row);
    const value = CreateElement('div', CssClass.value);
    value.append(...valueNodes);
    line.append(CreateElement('span', CssClass.label, RowLabel(row)), value);
    line.title = RowHint(row);
    return line;
}

function toggleRow(row)
{
    const control = pageControl(row);
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.id = `${FIELD_ID_PREFIX}${row.id}`;
    box.checked = Boolean(control?.checked);
    box.disabled = !control;
    box.addEventListener(EVENT_CHANGE, () =>
    {
        control.checked = box.checked;
        control.dispatchEvent(new Event(EVENT_CHANGE, { bubbles: true }));
    });
    return createRow(row, [box]);
}

function readoutRow(row)
{
    const text = CreateElement('span', CssClass.path, pageControl(row)?.textContent ?? '');
    return createRow(row, [text]);
}

function textRow(row)
{
    const control = pageControl(row);
    const input = document.createElement('input');
    input.type = 'text';
    input.id = `${FIELD_ID_PREFIX}${row.id}`;
    input.className = CssClass.input;
    input.spellcheck = false;
    input.value = control?.value ?? '';
    input.addEventListener(EVENT_INPUT, () =>
    {
        control.value = input.value;
        control.dispatchEvent(new Event(EVENT_INPUT, { bubbles: true }));
    });
    const button = CreateButton(
        StudioText(row.buttonKey),
        () => document.getElementById(row.actionButtonId)?.click(),
        { disabled: !control },
    );
    return createRow(row, [input, button]);
}

// One box for each feature: ticked while it is on. Switching one takes effect at once.
function featureRows(row)
{
    const off = DisabledFeatureIds();
    return KnownFeatures().map((feature) =>
    {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.id = `${FIELD_ID_PREFIX}feature-${feature.id}`;
        box.checked = feature.enabled !== false && !off.includes(feature.id);
        box.addEventListener(EVENT_CHANGE, () => SetFeatureEnabled(feature.id, box.checked));
        return createRow({
            ...row,
            labelKey: feature.titleKey ?? feature.viewTitleKey,
        }, [box]);
    });
}

/**
 * Builds the modal over a bridge adapter (null in the browser); returns open().
 * `toast` shows one short line; tests pass a fake adapter and toast.
 */
export function CreateAdvancedSettings({ adapter, toast })
{
    let info = null;
    const dialog = CreateElement('dialog', `${DialogClass.modal} ${CssClass.panel}`);
    dialog.id = AdvancedConfig.dialogId;
    const body = CreateElement('div', '');
    body.id = AdvancedConfig.bodyId;

    async function run(task)
    {
        try
        {
            await task();
        }
        catch (error)
        {
            toast(FailureMessage(error));
        }
        render();
    }

    async function refreshInfo()
    {
        info = await adapter.getInfo();
    }

    async function changeChoice(row, value)
    {
        if (row.confirmKey)
        {
            const question = StudioText(row.confirmKey, { mode: ModeName(row, value) });
            const confirmed = await AskConfirm(
                question,
                StudioText(row.confirmYesKey),
                StudioText('advancedSettings.confirm.cancel'),
            );
            if (!confirmed)
            {
                return;
            }
        }
        const result = await adapter[row.call](value);
        if (result?.ok === false && result.message)
        {
            toast(result.message);
        }
        await refreshInfo();
    }

    function choiceRow(row)
    {
        const select = CreateSelect(
            `${FIELD_ID_PREFIX}${row.id}`,
            ChoiceOptions(row, info),
            (value) => run(() => changeChoice(row, value)),
        );
        return createRow(row, [select]);
    }

    async function pressPathButton(row)
    {
        const result = await adapter[row.call](row.callArgument);
        if (result?.ok === false && result.message)
        {
            toast(result.message);
        }
        await refreshInfo();
    }

    async function runAction(row)
    {
        if (row.confirmKey)
        {
            const confirmed = await AskConfirm(
                StudioText(row.confirmKey),
                StudioText(row.confirmYesKey),
                StudioText('advancedSettings.confirm.cancel'),
            );
            if (!confirmed)
            {
                return;
            }
        }
        const result = await adapter[row.call](row.callArgument);
        if (result?.message)
        {
            toast(result.message);
        }
    }

    function actionRow(row)
    {
        const button = CreateButton(
            StudioText(row.buttonKey),
            () => run(() => runAction(row)),
            { id: `${FIELD_ID_PREFIX}${row.id}-button` },
        );
        return createRow(row, [button]);
    }

    function pathRow(row)
    {
        const text = CreateElement('span', CssClass.path, PathText(row, info));
        text.title = info[row.setting] || '';
        const button = CreateButton(
            StudioText(row.buttonKey),
            () => run(() => pressPathButton(row)),
            { id: `${FIELD_ID_PREFIX}${row.id}-button` },
        );
        return createRow(row, [text, button]);
    }

    const ROW_BUILDERS = {
        [RowType.choice]: choiceRow,
        [RowType.path]: pathRow,
        [RowType.toggle]: toggleRow,
        [RowType.text]: textRow,
        [RowType.readout]: readoutRow,
        [RowType.action]: actionRow,
    };
    const ROW_LIST_BUILDERS = {
        [RowType.features]: featureRows,
    };

    function render()
    {
        const hasDesktopInfo = Boolean(adapter && info);
        const rows = VisibleRows(hasDesktopInfo).flatMap((row) => ROW_LIST_BUILDERS[row.type]
            ? ROW_LIST_BUILDERS[row.type](row)
            : [ROW_BUILDERS[row.type](row)]);
        body.replaceChildren(...rows);
    }

    function build()
    {
        const form = document.createElement('form');
        form.method = DIALOG_FORM_METHOD;
        const heading = document.createElement('h3');
        heading.textContent = StudioText('advancedSettings.heading');
        const actions = CreateElement('div', DialogClass.actions);
        const closeLabel = StudioText('advancedSettings.close');
        actions.append(CreateElement('button', DialogClass.button, closeLabel));
        form.append(heading, body, actions);
        dialog.append(form);
        dialog.addEventListener('close', () => body.replaceChildren());
    }

    async function open()
    {
        if (dialog.open)
        {
            return;
        }
        if (!dialog.firstChild)
        {
            build();
        }
        if (adapter)
        {
            await run(refreshInfo);
        }
        document.body.append(dialog);
        render();
        dialog.showModal();
    }

    return Object.freeze({ open });
}
