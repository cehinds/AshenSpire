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
import uiConfig from './contentEditor/contentEditorUi.json' with { type: 'json' };
import { BindNumberInput } from './contentEditor/formKit/numberInput.js';
import {
    FormRowSettings,
    LayoutDefault,
    LayoutDefaultOptions,
} from './studio/workspace/settings/layoutDefaults.js';
import {
    ChangeFormRow,
    ChangeLayoutDefault,
} from './studio/workspace/settings/defaultLayoutSave.js';
import featureTable from './studio/features/features.json' with { type: 'json' };
import {
    DescribeFeature,
} from './studio/features/features.js';
import {
    DisabledFeatureIds,
    EnabledFeatureIds,
    KnownFeatures,
    ResolvedFeatures,
    SetFeatureEnabled,
} from './studio/features/featureRegistry.js';
import {
    DomTag,
    DomEvent,
    InputType,
} from './studio/kit/dom.js';

const CssClass = Object.freeze(
    {
        panel: 'desktop-panel',
        row: 'desktop-row',
        label: 'desktop-row-label',
        value: 'desktop-row-value',
        path: 'desktop-path',
        input: 'desktop-input',
        heading: 'desktop-row-heading',
    },
);
const FEATURE_SETTINGS = featureTable.settings;
const FOCUS_ATTRIBUTE = 'autofocus';
const DIALOG_FORM_METHOD = 'dialog';
const FIELD_ID_PREFIX = 'advanced-';

function pageControl(row)
{
    return document.getElementById(row.elementId);
}

function createRow(row, valueNodes)
{
    const line = CreateElement(DomTag.Div, CssClass.row);
    const value = CreateElement(DomTag.Div, CssClass.value);
    value.append(...valueNodes);
    line.append(CreateElement(DomTag.Span, CssClass.label, RowLabel(row)), value);
    line.title = RowHint(row);
    return line;
}

function toggleRow(row)
{
    const control = pageControl(row);
    const box = document.createElement(DomTag.Input);
    box.type = InputType.checkbox;
    box.id = `${FIELD_ID_PREFIX}${row.id}`;
    box.checked = Boolean(control?.checked);
    box.disabled = !control;
    box.addEventListener(DomEvent.Change, () =>
    {
        control.checked = box.checked;
        control.dispatchEvent(new Event(DomEvent.Change, { bubbles: true }));
    });
    return createRow(row, [box]);
}

// The choice is kept in the default layout file; a failed save is said, not hidden.
function changeLayoutDefault(row, value, toast)
{
    ChangeLayoutDefault(row.setting, value).catch((error) => toast(FailureMessage(error)));
}

function layoutChoiceRow(row, toast)
{
    const current = LayoutDefault(row.setting);
    const options = LayoutDefaultOptions(row.setting).map((value) => (
        {
            value,
            label: StudioText(`${row.optionLabelKeyPrefix}${value}`),
            selected: value === current,
        }
    ));
    const select = CreateSelect(
        `${FIELD_ID_PREFIX}${row.id}`,
        options,
        (value) => changeLayoutDefault(row, value, toast),
    );
    return createRow(row, [select]);
}

function layoutToggleRow(row, toast)
{
    const box = document.createElement(DomTag.Input);
    box.type = InputType.checkbox;
    box.id = `${FIELD_ID_PREFIX}${row.id}`;
    box.checked = LayoutDefault(row.setting);
    box.addEventListener(DomEvent.Change, () => changeLayoutDefault(row, box.checked, toast));
    return createRow(row, [box]);
}

// One number box per Form rows setting; a change re-lays every open Game rules form at once.
function formRowInput(row, setting, toast)
{
    const input = document.createElement(DomTag.Input);
    input.id = [FIELD_ID_PREFIX, row.id, setting.id].join(row.idSeparator);
    BindNumberInput(input, {
        settings: uiConfig.formKit.numberInput,
        value: setting.value,
        step: setting.step,
        onCommit: async (text, number) =>
        {
            const saved = await ChangeFormRow(setting.id, number).catch((error) =>
            {
                toast(FailureMessage(error));
                return false;
            });
            if (!saved)
            {
                input.value = setting.value;
            }
        },
    });
    return input;
}

function formRowRows(row, toast)
{
    const rows = FormRowSettings().map((setting) => createRow(
        {
            labelKey: row.labelKeyTemplate.replace(row.idToken, setting.id),
            hintKey: row.hintKeyTemplate.replace(row.idToken, setting.id),
        },
        [formRowInput(row, setting, toast)],
    ));
    return [heading(row.headingKey), ...rows];
}

function readoutRow(row)
{
    const text = CreateElement(DomTag.Span, CssClass.path, pageControl(row)?.textContent ?? '');
    return createRow(row, [text]);
}

function textRow(row)
{
    const control = pageControl(row);
    const input = document.createElement(DomTag.Input);
    input.type = InputType.text;
    input.id = `${FIELD_ID_PREFIX}${row.id}`;
    input.className = CssClass.input;
    input.spellcheck = false;
    input.value = control?.value ?? '';
    input.addEventListener(DomEvent.Input, () =>
    {
        control.value = input.value;
        control.dispatchEvent(new Event(DomEvent.Input, { bubbles: true }));
    });
    const button = CreateButton(
        StudioText(row.buttonKey),
        () => document.getElementById(row.actionButtonId)?.click(),
        { disabled: !control },
    );
    return createRow(row, [input, button]);
}

// A feature's name in the list: its own settings title, else its pane or view title.
function featureTitle(feature)
{
    return StudioText(feature.settingsTitleKey ?? feature.titleKey ?? feature.viewTitleKey);
}

function heading(textKey)
{
    return CreateElement(FEATURE_SETTINGS.blockTag, CssClass.heading, StudioText(textKey));
}

// What fixes a box, if anything: Studio needs it, or a feature it requires is off.
function fixedReason(described, state)
{
    if (described.isCore)
    {
        return StudioText(FEATURE_SETTINGS.coreKey);
    }
    if (described.blockedBy.length)
    {
        const names = described.blockedBy.map(id =>
        {
            const needed = state.known.find(known => known.id === id);
            return featureTitle(needed ?? { titleKey: id });
        });
        const list = names.join(FEATURE_SETTINGS.nameSeparator);
        return StudioText(FEATURE_SETTINGS.needsKey, { names: list });
    }
    return '';
}

function featureRow(row, feature, state)
{
    const described = DescribeFeature(feature, state);
    const reason = fixedReason(described, state);
    const box = document.createElement(FEATURE_SETTINGS.controlTag);
    box.type = FEATURE_SETTINGS.checkboxType;
    box.id = `${FIELD_ID_PREFIX}${FEATURE_SETTINGS.idInfix}${feature.id}`;
    box.checked = described.isOn;
    box.disabled = reason !== '';
    box.addEventListener(DomEvent.Change, () => SetFeatureEnabled(feature.id, box.checked));
    const line = createRow({
        ...row,
        labelKey: feature.settingsTitleKey ?? feature.titleKey ?? feature.viewTitleKey,
    }, [box]);
    line.title = reason || line.title;
    return line;
}

// One box for each feature, in a group of panes and a group of Properties views. Switching one
// takes effect at once.
function featureRows(row)
{
    const state = {
        known: KnownFeatures(),
        resolved: ResolvedFeatures(),
        disabled: DisabledFeatureIds(),
        enabled: EnabledFeatureIds(),
    };
    const listed = state.known.filter(feature => !feature.hideInSettings);
    const claimed = new Set();
    const groupRows = featureTable.settingsGroups.flatMap(group =>
    {
        const members = listed.filter(feature =>
            !claimed.has(feature.id) && feature.hosts?.includes(group.host));
        members.forEach(feature => claimed.add(feature.id));
        return members.length
            ? [
                heading(group.headingKey),
                ...members.map(feature => featureRow(row, feature, state)),
            ]
            : [];
    });
    return [
        heading(FEATURE_SETTINGS.headingKey),
        ...groupRows,
    ];
}

/**
 * Builds the modal over a bridge adapter (null in the browser); returns open().
 * `toast` shows one short line; tests pass a fake adapter and toast.
 */
export function CreateAdvancedSettings({
    adapter,
    toast,
})
{
    let info = null;
    const dialog = CreateElement(DomTag.Dialog, `${DialogClass.modal} ${CssClass.panel}`);
    dialog.id = AdvancedConfig.dialogId;
    const body = CreateElement(DomTag.Div, '');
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
        const text = CreateElement(DomTag.Span, CssClass.path, PathText(row, info));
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
        [RowType.layoutChoice]: (row) => layoutChoiceRow(row, toast),
        [RowType.layoutToggle]: (row) => layoutToggleRow(row, toast),
    };
    const ROW_LIST_BUILDERS = {
        [RowType.features]: featureRows,
        [RowType.formRows]: (row) => formRowRows(row, toast),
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
        const form = document.createElement(DomTag.Form);
        form.method = DIALOG_FORM_METHOD;
        const heading = document.createElement(DomTag.Heading3);
        heading.textContent = StudioText('advancedSettings.heading');
        const actions = CreateElement(DomTag.Div, DialogClass.actions);
        const closeLabel = StudioText('advancedSettings.close');
        const closeButton = CreateElement(DomTag.Button, DialogClass.button, closeLabel);
        // Close takes the first focus, so no field's hover tip opens with the dialog.
        closeButton.setAttribute(FOCUS_ATTRIBUTE, '');
        actions.append(closeButton);
        form.append(heading, body, actions);
        dialog.append(form);
        dialog.addEventListener(DomEvent.Close, () => body.replaceChildren());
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
