// Window > Layouts: the built-in and saved layouts, applying one, saving the arrangement under a
// name, deleting a saved one and resetting. The pure layout model is panels/panelsLayoutsModel.js.
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { Modal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import {
    ResetAllPanels,
    Say,
} from '../panels/panelsActions.js';
import {
    BuiltInLayouts,
    DeleteSavedLayout,
    LayoutTip,
    ResolveWindowLayout,
    SavedLayoutEntry,
    SavedLayoutHint,
    UpsertSavedLayout,
} from '../panels/panelsLayoutsModel.js';
import {
    Ids,
    LayoutConfig,
} from '../panels/panelsShared.js';
import {
    ClearFoldedWithPrefix,
    GetFoldedKeys,
    GetLayoutName,
    GetPanels,
    GetSavedLayouts,
    SetFlyout,
    SetFoldedKeys,
    SetLayoutName,
    SetPanels,
    SetSavedLayouts,
} from '../panels/panelsStore.js';
import { PlaceGame } from '../topbar/runMenu.js';

const { glyphs } = topbar;
const TEXT_ROOT = 'workspaceTopbar.menus';
const WINDOW_ROOT = `${TEXT_ROOT}.window`;
const DIGIT_CODE = /^Digit([1-9])$/;
const FIRST_DIGIT_INDEX = 1;

function words(name, tokens)
{
    return StudioText(`${WINDOW_ROOT}.${name}`, tokens);
}

function isCurrent(layout)
{
    const name = GetLayoutName();
    return name === layout.name || (name === null && layout.id === LayoutConfig.defaultLayoutId);
}

/** Applies a built-in or saved layout and says so. */
export function ApplyWindowLayout(layout)
{
    const resolved = ResolveWindowLayout(layout, [...GetFoldedKeys()]);
    SetFlyout(null);
    SetFoldedKeys(resolved.foldedKeys);
    SetPanels(resolved.panels);
    SetLayoutName(layout.name);
    if (resolved.gameWhere)
    {
        PlaceGame(resolved.gameWhere);
    }
    Say('layoutApplied', { title: layout.name });
}

function deleteLayout(name)
{
    SetSavedLayouts(DeleteSavedLayout(GetSavedLayouts(), name));
    Say('layoutDeleted', { title: name });
}

/** Asks for a name, then keeps the current arrangement under it. */
export async function SaveLayoutAs()
{
    const current = GetLayoutName();
    const name = await Modal({
        title: words('saveLayoutTitle'),
        text: words('saveLayoutText'),
        input: current ?? words('suggestedName'),
        confirm: words('saveLayoutConfirm'),
    });
    if (!name)
    {
        return;
    }
    const entry = SavedLayoutEntry(name, GetPanels(), [...GetFoldedKeys()]);
    SetSavedLayouts(UpsertSavedLayout(GetSavedLayouts(), entry));
    SetLayoutName(name);
    Say('layoutSaved', { title: name });
}

/** Puts every panel back to the default layout. */
export function ResetLayout()
{
    ResetAllPanels();
    ClearFoldedWithPrefix(Ids.nodeFoldPrefix);
    WorkspaceToast(words('layoutReset'), null);
}

function layoutRow(layout, extra)
{
    return {
        icon: isCurrent(layout)
            ? glyphs.selected
            : '',
        label: layout.name,
        tip: LayoutTip(layout),
        run: () => ApplyWindowLayout(layout),
        ...extra,
    };
}

function savedRows()
{
    const saved = GetSavedLayouts();
    if (saved.length === 0)
    {
        return [];
    }
    return [
        '-',
        ...saved.map((layout, index) => layoutRow(layout, {
            hint: SavedLayoutHint(index),
            remove: () => deleteLayout(layout.name),
        })),
    ];
}

/** The Layouts section of the Window menu. */
export function LayoutRows()
{
    return [
        { head: StudioText(`${TEXT_ROOT}.heads.layouts`) },
        ...BuiltInLayouts().map((layout) => layoutRow(layout)),
        ...savedRows(),
        {
            icon: glyphs.save,
            label: words('saveLayout'),
            tip: words('saveLayoutTip'),
            run: SaveLayoutAs,
        },
        {
            icon: glyphs.reset,
            label: words('resetLayout'),
            run: ResetLayout,
        },
    ];
}

function savedLayoutForKey(event)
{
    const digit = DIGIT_CODE.exec(event.code ?? '')?.[1];
    return digit
        ? GetSavedLayouts()[Number(digit) - FIRST_DIGIT_INDEX]
        : undefined;
}

/** Ctrl+Alt+1 to 9 apply the first nine saved layouts. */
export function InstallLayoutKeys()
{
    document.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (!(event.ctrlKey && event.altKey))
        {
            return;
        }
        const layout = savedLayoutForKey(event);
        if (layout)
        {
            event.preventDefault();
            ApplyWindowLayout(layout);
        }
    });
}
