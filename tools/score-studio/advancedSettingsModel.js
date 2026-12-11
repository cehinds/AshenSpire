// What each Advanced settings row shows: which rows apply, their options and their values.
// advancedSettings.js draws them; the rows themselves are listed in desktopUi.json.
import uiConfig from './desktopUi.json' with { type: 'json' };
import { StudioText } from './studioText.js';

const config = uiConfig.advanced;
export const Scope = Object.freeze(
    {
        desktop: 'desktop',
        studio: 'studio',
    },
);
export const RowType = Object.freeze(
    {
        choice: 'choice',
        path: 'path',
        toggle: 'toggle',
        text: 'text',
        readout: 'readout',
        action: 'action',
        features: 'features',
        layoutChoice: 'layoutChoice',
        layoutToggle: 'layoutToggle',
    },
);
const OPTION_SOURCES = Object.freeze(
    {
        channels: (info) => (info.channels || []).map((channel) => ({
            value: channel.id,
            label: channel.label || channel.id,
        })),
        modes: (info, row) => (info.modes || []).map((mode) => ({
            value: mode,
            label: StudioText(`${row.optionLabelKeyPrefix}${mode}`),
        })),
    },
);

export const AdvancedConfig = config;

/** The rows that apply here: desktop rows only inside the desktop app. */
export function VisibleRows(hasBridge)
{
    return config.rows.filter((row) => row.scope !== Scope.desktop || hasBridge);
}

/** {value, label, selected} for each choice of a choice row. */
export function ChoiceOptions(row, info)
{
    const read = OPTION_SOURCES[row.options];
    return read(info, row).map((option) => ({
        ...option,
        selected: option.value === info[row.setting],
    }));
}

/** The text a path row shows: the folder, or "Not linked" when it is empty. */
export function PathText(row, info)
{
    return info[row.setting] || StudioText('advancedSettings.notLinked');
}

export function RowLabel(row)
{
    return StudioText(row.labelKey);
}

export function RowHint(row)
{
    return StudioText(row.hintKey);
}

export function ModeName(row, mode)
{
    return StudioText(`${row.optionLabelKeyPrefix}${mode}`);
}
