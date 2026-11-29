// tests/checkers/settingsDefaultsMatchJson.mjs — each setting starts at its configured default.
// A fresh profile is an empty settings bag seeded with the promoted defaults, as boot does.

import { SingleData } from './load.mjs';
import { SETTINGS_ROWS } from '../../src/ui/models/SettingsRowsModel.js';
import { SETTINGS_DEFAULTS } from '../../src/content/settingsDefaults.js';
import { liveAdvancedConfigRows } from '../../src/model/advancedConfig.js';
import { contentBundle } from '../../src/content/index.js';
import { sameSetting, seedSettingsDefaults } from '../../src/model/settingsDefaults.js';

const DEFAULT_FIELD = 'def';
const PATH_SEPARATOR = '.';
const NO_ROW_DETAIL = 'criteria.settings names a key with no settings row';
const UNMAPPED_DETAIL = 'the default is typed in code; criteria.settings names no JSON default';

function advancedConfigKeys()
{
    return new Set(liveAdvancedConfigRows(contentBundle).map(row => row.key));
}

// The player settings rows: rows with a default, less the rows built from the content bundle.
// `mappedOnly` narrows them to the keys criteria.settings names.
function settingRows(mappings, mappedOnly)
{
    const advancedKeys = advancedConfigKeys();
    const rows = SETTINGS_ROWS.filter(row =>
        Object.hasOwn(row, DEFAULT_FIELD)
        && !advancedKeys.has(row.key)
    );
    if (!mappedOnly)
    {
        return rows;
    }
    return rows.filter(row => Object.hasOwn(mappings, row.key));
}

function freshSettings()
{
    const seeded = seedSettingsDefaults({}, SETTINGS_DEFAULTS);
    return Object.fromEntries(Object.entries(seeded).filter(([, value]) => value !== undefined));
}

function freshValue(row, settings)
{
    if (Object.hasOwn(settings, row.key))
    {
        return settings[row.key];
    }
    return row.defaultFor
        ? row.defaultFor(settings)
        : row.def;
}

function valueAt(data, path)
{
    return path.split(PATH_SEPARATOR).reduce((node, segment) => node?.[segment], data);
}

function configuredValue(configs, mapping)
{
    const value = valueAt(SingleData(configs, mapping.config), mapping.path);
    if (value === undefined || !mapping.asText)
    {
        return value;
    }
    return String(value);
}

function settingResult(
    row,
    settings,
    configs,
    mapping,
)
{
    const result = {
        name: row.key,
        ok: false,
        detail: UNMAPPED_DETAIL,
    };
    if (!mapping)
    {
        return result;
    }
    const expected = configuredValue(configs, mapping);
    const actual = freshValue(row, settings);
    result.ok = expected !== undefined && sameSetting(actual, expected);
    result.detail = `starts at ${JSON.stringify(actual)}; ${mapping.config} ${mapping.path} is `
        + JSON.stringify(expected);
    return result;
}

function orphanResults(rows, mappings)
{
    const keys = new Set(rows.map(row => row.key));
    return Object.keys(mappings)
        .filter(key => !keys.has(key))
        .map(key => ({
            name: key,
            ok: false,
            detail: NO_ROW_DETAIL,
        }));
}

export function Check({ configs, criteria })
{
    const mappings = criteria.settings ?? {};
    const rows = settingRows(mappings, criteria.mappedOnly === true);
    const settings = freshSettings();
    const checked = rows.map(row =>
        settingResult(
            row,
            settings,
            configs,
            mappings[row.key],
        )
    );
    return [
        ...checked,
        ...orphanResults(rows, mappings),
    ];
}
