// Layouts as data: the default arrangement and its presets, the built-in and saved window
// layouts, and the panels' part of the layout JSON file (layoutJson and applyLayout).
// Pure: nothing here touches the store, the page or a toast.
import { StudioText } from '../../../studioText.js';
import layoutDefaults from '../config/layoutDefaults.json' with { type: 'json' };
import { SolutionExplorerCollapsed } from '../settings/layoutDefaults.js';
import { MoveTo, HomeTarget } from './panelsModelMove.js';
import { Detach } from './panelsModel.js';
import { GroupById, WellGroupOf } from './panelsModelWell.js';
import { NormalizeLayout } from './panelsNormalize.js';
import { GroupOf, PlacedPanel } from './panelsQueries.js';
import {
    ClonePlain,
    DropTypes,
    Ids,
    LayoutConfig,
    ONE,
    ZERO,
} from './panelsShared.js';

const LAYOUT_TEXT_PREFIX = 'workspacePanels.layouts.';
const NOTE_KEY = '$note';
const PATH_SEPARATOR = '.';
const SCHEMA_KEY = '$schema';
const PANELS_NOTE_KEY = 'workspacePanels.layoutJson.panelsNote';
const HINT_KEY = 'workspacePanels.layoutHint.shortcut';

function isDataKey(key)
{
    return !key.startsWith('$');
}

function setPath(target, path, value)
{
    const keys = path.split(PATH_SEPARATOR);
    const last = keys.pop();
    const parent = keys.reduce((node, key) => node[key], target);
    parent[last] = ClonePlain(value);
}

/** The panels a fresh workspace starts with. */
export function DefaultPanels()
{
    return ClonePlain(LayoutConfig.defaultPanels);
}

/** The preset letters, in order. */
export function PresetLetters()
{
    return Object.keys(LayoutConfig.presets).filter(isDataKey);
}

/** The default arrangement with the preset's paths replaced. */
export function PresetPanels(letter)
{
    const panels = DefaultPanels();
    Object.entries(LayoutConfig.presets[letter] || {}).forEach(([path, value]) =>
    {
        setPath(panels, path, value);
    });
    return panels;
}

/** Presets compare by where panes sit, not by sizes, tabs or bookkeeping added later. */
export function LayoutShape(panels)
{
    return JSON.stringify(Object.fromEntries(
        LayoutConfig.shapeKeys.map((key) => [key, panels[key]]),
    ));
}

/** The letter of the preset these panels match, or the config's unmatched letter. */
export function PresetLetterOf(panels)
{
    const current = LayoutShape(NormalizeLayout(ClonePlain(panels)));
    const match = PresetLetters()
        .find((letter) => LayoutShape(NormalizeLayout(PresetPanels(letter))) === current);
    return match || LayoutConfig.unmatchedPresetLetter;
}

// The default layout folds Solution Explorer to its edge tab while that choice is on.
function withExplorerFold(recipe)
{
    const fold = layoutDefaults.explorerFold;
    if (recipe.id !== fold.layoutId || !SolutionExplorerCollapsed())
    {
        return recipe;
    }
    return {
        ...recipe,
        autoHide: {
            ...recipe.autoHide,
            ...fold.autoHide,
        },
    };
}

/** The built-in layouts with their words: { id, name, note, hide, open, autoHide, gameWhere }. */
export function BuiltInLayouts()
{
    return LayoutConfig.layouts.list.map((listed) =>
    {
        const recipe = withExplorerFold(listed);
        const textKey = `${LAYOUT_TEXT_PREFIX}${recipe.id}`;
        return {
            ...ClonePlain(recipe),
            name: StudioText(`${textKey}.name`),
            note: StudioText(`${textKey}.note`),
        };
    });
}

function showWellTab(panels, id)
{
    const groupId = id && WellGroupOf(panels, id);
    if (groupId)
    {
        GroupById(panels, groupId).active = id;
    }
}

// Puts each named pane in the dock zone the recipe gives, wherever its home is.
function placePanes(panels, placements)
{
    Object.entries(placements).forEach(([id, zone]) =>
    {
        MoveTo(panels, id, { type: DropTypes.zone, zone });
    });
}

// Each list is one tab group: the first pane is the anchor and shows; the others join in order.
function joinTabGroups(panels, groups)
{
    groups.forEach(([anchor, ...members]) =>
    {
        [...members].reverse().forEach((id) => MoveTo(panels, id, {
            type: DropTypes.tab,
            node: anchor,
        }));
        const group = GroupOf(panels, anchor);
        if (group)
        {
            panels.tabs[group] = anchor;
        }
    });
}

/**
 * Applies a recipe on top of the panels: hides panes, opens panes at their homes and sets
 * which docks fold to an edge, moves panes to chosen zones and sets dock sizes. Returns where the game should open, if the recipe says.
 */
export function ApplyRecipe(panels, recipe)
{
    (recipe.hide || []).filter((id) => PlacedPanel(panels, id)).forEach((id) =>
    {
        Detach(panels, id);
    });
    (recipe.open || []).filter((id) => !PlacedPanel(panels, id)).forEach((id) =>
    {
        MoveTo(panels, id, HomeTarget(panels, id));
    });
    placePanes(panels, recipe.place || {});
    joinTabGroups(panels, recipe.tabGroups || []);
    Object.assign(panels.autoHide, recipe.autoHide || {});
    Object.assign(panels.sizes, recipe.sizes || {});
    if (recipe.toolbars)
    {
        panels.toolbars = ClonePlain(recipe.toolbars);
    }
    showWellTab(panels, recipe.activeTab);
    NormalizeLayout(panels);
    return recipe.gameWhere || null;
}

/** True when two layout names or ids are the same, in any letter case. */
export function SameLayoutName(left, right)
{
    return String(left).toLowerCase() === String(right).toLowerCase();
}

/** The key that stands for a layout in the default choice: a built-in's id, a saved one's name. */
export function LayoutKey(layout)
{
    return layout.id ?? layout.name;
}

/** The built-in layouts then the saved ones, as one list. */
export function AllLayouts(savedLayouts)
{
    return [...BuiltInLayouts(), ...savedLayouts];
}

/** The layout a key names (built-in id or name, then saved name), or null when none does. */
export function LayoutForKey(savedLayouts, key)
{
    if (!key)
    {
        return null;
    }
    return AllLayouts(savedLayouts).find((layout) => SameLayoutName(LayoutKey(layout), key)
        || SameLayoutName(layout.name, key)) ?? null;
}

/** The layout a fresh start and Reset use: the chosen default, else the built-in default. */
export function DefaultLayoutOf(savedLayouts, defaultKey)
{
    const chosen = LayoutForKey(savedLayouts, defaultKey);
    return chosen ?? LayoutForKey([], LayoutConfig.defaultLayoutId);
}

/**
 * What a fresh start begins with: { panels, foldedKeys, name }. A page-named layout (built-in or
 * saved) wins, an unknown name keeps the raw default panels, and no name is the default layout.
 * A saved layout's panels are used as is.
 */
export function FreshStart(layoutName, savedLayouts, defaultKey, currentFoldedKeys = [])
{
    const layout = layoutName
        ? LayoutForKey(savedLayouts, layoutName)
        : DefaultLayoutOf(savedLayouts, defaultKey);
    if (!layout)
    {
        return { panels: DefaultPanels(), foldedKeys: [...currentFoldedKeys], name: null };
    }
    const resolved = ResolveWindowLayout(layout, currentFoldedKeys);
    return { panels: resolved.panels, foldedKeys: resolved.foldedKeys, name: layout.name };
}

/** The folded keys that belong to panes (a layout keeps those, not section folds). */
export function FoldedNodeKeys(foldedKeys)
{
    return foldedKeys.filter((key) => key.startsWith(Ids.nodeFoldPrefix));
}

/**
 * What choosing a window layout does: { panels, foldedKeys, gameWhere }. A saved layout (it has
 * panels) restores its own; a built-in one is its recipe on the default. Section folds stay.
 */
export function ResolveWindowLayout(layout, currentFoldedKeys)
{
    const kept = currentFoldedKeys.filter((key) => !key.startsWith(Ids.nodeFoldPrefix));
    if (!layout.panels)
    {
        const panels = DefaultPanels();
        const gameWhere = ApplyRecipe(panels, layout);
        return { panels, foldedKeys: kept, gameWhere };
    }
    const panels = NormalizeLayout(ClonePlain(layout.panels));
    return {
        panels,
        foldedKeys: [...kept, ...(layout.folded || [])],
        gameWhere: null,
    };
}

/** A layout to keep under a name: where every pane is, its size, tabs and folds. */
export function SavedLayoutEntry(name, panels, foldedKeys)
{
    return {
        name,
        panels: ClonePlain(panels),
        folded: FoldedNodeKeys(foldedKeys),
    };
}

/** The saved layouts with this one in: replacing the same name, else added last. */
export function UpsertSavedLayout(layouts, entry)
{
    const at = layouts.findIndex((layout) => layout.name === entry.name);
    if (at < ZERO)
    {
        return [...layouts, entry];
    }
    return layouts.map((layout, index) => (index === at
        ? entry
        : layout));
}

export function DeleteSavedLayout(layouts, name)
{
    return layouts.filter((layout) => layout.name !== name);
}

/** The tip of a layout menu row: a built-in's note, else the saved-layout words. */
export function LayoutTip(layout)
{
    return layout.note || StudioText(`${LAYOUT_TEXT_PREFIX}savedNote`);
}

/** The Ctrl+Alt+number hint of the saved layout at this index, or empty past the last key. */
export function SavedLayoutHint(index)
{
    return index < LayoutConfig.savedLayoutKeys
        ? StudioText(HINT_KEY, { number: index + ONE })
        : '';
}

/** True for a layout file the workspace can read. */
export function IsKnownSchema(schema)
{
    return LayoutConfig.schemas.includes(schema);
}

/**
 * The panels' part of the layout JSON: { panels, zoneFit, foldedSections }. The caller adds
 * the schema and the other areas' parts.
 */
export function PanelsLayoutJson(panels, zoneFit, foldedKeys)
{
    return {
        panels: {
            [NOTE_KEY]: StudioText(PANELS_NOTE_KEY),
            ...ClonePlain(panels),
        },
        zoneFit: ClonePlain(zoneFit),
        foldedSections: [...foldedKeys].sort(),
    };
}

/**
 * Reads the panels' part of a layout JSON: { panels, zoneFit, foldedKeys }. panels is null when
 * the file holds none, so the current ones stay. Everything the file saved is kept.
 */
export function ApplyPanelsLayout(layout, currentZoneFit)
{
    const saved = layout.panels;
    const hasPanels = Boolean(saved && saved.tree && saved.zones);
    const panels = hasPanels
        ? NormalizeLayout(withoutNote(ClonePlain(saved)))
        : null;
    return {
        panels,
        zoneFit: { ...currentZoneFit, ...(layout.zoneFit || {}) },
        foldedKeys: Array.isArray(layout.foldedSections)
            ? [...layout.foldedSections]
            : [],
        schema: layout[SCHEMA_KEY],
    };
}

function withoutNote(panels)
{
    delete panels[NOTE_KEY];
    return panels;
}
