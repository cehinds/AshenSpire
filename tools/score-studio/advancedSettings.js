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
import featureTable from './studio/features/features.json' with { type: 'json' };
import { DefaultStorage, ReadDockPreference, WriteDockPreference } from './studio/dock/dockWorkspaceFlag.js';
import dockConfig from './studio/dock/dockWorkspace.json' with { type: 'json' };
import { IsDockOn } from './studio/dock/dockWorkspace.js';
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
const HOSTS = featureTable.hostNames;
const FOCUS_ATTRIBUTE = 'autofocus';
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

// A feature's name in the list: its own settings title, else its pane or view title.
function featureTitle(feature)
{
    return StudioText(feature.settingsTitleKey ?? feature.titleKey ?? feature.viewTitleKey);
}

function heading(textKey)
{
    return CreateElement(FEATURE_SETTINGS.blockTag, CssClass.heading, StudioText(textKey));
}

// What fixes a box, if anything: Studio needs it, a feature it requires is off, or it is a pane
// and the dock is not on.
function fixedReason(feature, described, state)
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
    const isPaneOnly = feature.hosts?.includes(HOSTS.pane) && !feature.hosts.includes(HOSTS.view);
    return (isPaneOnly || feature.requiresDock) && !state.dockOn
        ? StudioText(FEATURE_SETTINGS.needsDockKey)
        : '';
}

function featureRow(row, feature, state)
{
    const described = DescribeFeature(feature, state);
    const reason = fixedReason(feature, described, state);
    const box = document.createElement(FEATURE_SETTINGS.controlTag);
    box.type = FEATURE_SETTINGS.checkboxType;
    box.id = `${FIELD_ID_PREFIX}${FEATURE_SETTINGS.idInfix}${feature.id}`;
    box.checked = described.isOn;
    box.disabled = reason !== '';
    box.addEventListener(EVENT_CHANGE, () => SetFeatureEnabled(feature.id, box.checked));
    const line = createRow({
        ...row,
        labelKey: feature.settingsTitleKey ?? feature.titleKey ?? feature.viewTitleKey,
    }, [box]);
    line.title = reason || line.title;
    return line;
}

// The Dock workspace box: saves the choice and reloads, since the layout is built at boot.
function dockWorkspaceRow({ storage, reload })
{
    const spec = FEATURE_SETTINGS.dockRow;
    const box = document.createElement(FEATURE_SETTINGS.controlTag);
    box.type = FEATURE_SETTINGS.checkboxType;
    box.id = `${FIELD_ID_PREFIX}${spec.id}`;
    box.checked = ReadDockPreference(storage) ?? dockConfig.enabled;
    box.addEventListener(EVENT_CHANGE, () =>
    {
        if (WriteDockPreference(storage, box.checked))
        {
            reload();
        }
    });
    const line = createRow({ labelKey: spec.labelKey, hintKey: spec.hintKey }, [box]);
    line.title = StudioText(spec.hintKey);
    return line;
}

// One box for each feature, in a group of panes and a group of Properties views. Switching one
// takes effect at once.
function featureRows(row, dockDeps)
{
    const state = {
        known: KnownFeatures(),
        resolved: ResolvedFeatures(),
        disabled: DisabledFeatureIds(),
        enabled: EnabledFeatureIds(),
        dockOn: IsDockOn(),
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
        dockWorkspaceRow(dockDeps),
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
    storage = DefaultStorage(),
    reload = () => location.reload(),
})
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
        [RowType.features]: row => featureRows(row, { storage, reload }),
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
        const closeButton = CreateElement('button', DialogClass.button, closeLabel);
        // Close takes the first focus, so no field's hover tip opens with the dialog.
        closeButton.setAttribute(FOCUS_ATTRIBUTE, '');
        actions.append(closeButton);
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
