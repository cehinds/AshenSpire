// The default workspace layout and the choices in it (where Game rules opens, whether the left
// dock starts folded): all read from one game file, defaultLayout.json, which Window > Save
// layout as default and the Advanced settings rows write. Pure state; saving is in
// defaultLayoutSave.js.
import config from '../config/layoutDefaults.json' with { type: 'json' };
import kindsConfig from '../kinds/kinds.json' with { type: 'json' };
import { ImportJsonFromKindsFolder } from '../kinds/kindRegistry.js';
import {
    EffectiveControlSizes,
    IsValidTunableValue,
    SetAdvancedOpen,
    SetFormRowOverrides,
} from '../../../contentEditor/formKit/formRowSettings.js';
import editorUi from '../../../contentEditor/contentEditorUi.json' with { type: 'json' };

const { settings, hosts, valueTypes } = config;
const bundled = await ImportJsonFromKindsFolder(config.fileFromKinds);
let current = structuredClone(bundled);
const formRowControlSizes = editorUi.formKit.controlSizes;
SetFormRowOverrides(current[config.formRowsKey]);
SetAdvancedOpen(readPath(current, config.advancedOpenPath));

function readPath(document, path)
{
    return path.reduce((node, key) => node?.[key], document);
}

function isValid(name, value)
{
    const spec = settings[name];
    return spec.options
        ? spec.options.includes(value)
        : typeof value === valueTypes.boolean;
}

function cloneWithValue(document, path, value)
{
    const copy = structuredClone(document);
    const lastKey = path.at(-1);
    const parent = path.slice(0, -1).reduce((node, key) =>
    {
        node[key] ??= {};
        return node[key];
    }, copy);
    parent[lastKey] = value;
    return copy;
}

/** The repo path of the default layout file, as the Game rules save names it. */
export function DefaultLayoutFile()
{
    const { separator, parent, here } = config.path;
    const parts = kindsConfig.folder.split(separator).filter((part) => part && part !== parent);
    for (const step of config.fileFromKinds.split(separator))
    {
        if (step === parent)
        {
            parts.pop();
        }
        else if (step !== here)
        {
            parts.push(step);
        }
    }
    return parts.join(separator);
}

/** A copy of the default layout document: { gameRulesHost, panels, folded }. */
export function DefaultLayoutDocument()
{
    return structuredClone(current);
}

/** Replaces the default layout document in use, as after Save layout as default. */
export function SetDefaultLayoutDocument(document)
{
    current = structuredClone(document);
    SetFormRowOverrides(current[config.formRowsKey]);
    SetAdvancedOpen(readPath(current, config.advancedOpenPath));
}

/** The default layout document with one Form rows setting changed, or null if out of range. */
export function DocumentWithFormRow(id, value)
{
    if (!IsValidTunableValue(formRowControlSizes, id, value))
    {
        return null;
    }
    return cloneWithValue(current, [config.formRowsKey, id], value);
}

/** The Form rows settings: each tunable's id, range and the value in use. */
export function FormRowSettings()
{
    const effective = EffectiveControlSizes(formRowControlSizes);
    return formRowControlSizes.tunables.list.map((tunable) => (
        {
            ...tunable,
            value: tunable.path.reduce((node, key) => node[key], effective),
        }
    ));
}

/** The setting's value in the default layout, else its fallback when the file lacks a valid one. */
export function LayoutDefault(name)
{
    const spec = settings[name];
    const value = readPath(current, spec.path);
    return isValid(name, value)
        ? value
        : spec.fallback;
}

/** The default layout document with one setting changed, or null for a value it refuses. */
export function DocumentWithSetting(name, value)
{
    return isValid(name, value)
        ? cloneWithValue(current, settings[name].path, value)
        : null;
}

/** The options of a choice setting, or an empty list for a yes/no one. */
export function LayoutDefaultOptions(name)
{
    return [...(settings[name].options ?? [])];
}

/** True when Game rules opens in the Inspector rather than as its own tab. */
export function GameRulesInInspector()
{
    return LayoutDefault(config.hostSetting) === hosts.inspector;
}

/** True when a Game rules section that changes the card face opens the Card preview. */
export function CardPreviewEnabled()
{
    return LayoutDefault(config.cardPreviewSetting);
}

/** The Game rules section ids that open the Card preview. */
export function CardPreviewSections()
{
    const listed = readPath(current, config.cardPreviewSectionsPath);
    return Array.isArray(listed)
        ? [...listed]
        : [];
}

/** True when the default layout folds the left dock, Solution Explorer's, to its edge tab. */
export function SolutionExplorerCollapsed()
{
    return LayoutDefault(config.explorerSetting);
}

/** The zoom the Card preview starts with: fit, or a percent of its base size. */
export function CardPreviewZoom()
{
    return LayoutDefault(config.cardPreviewZoomSetting);
}
