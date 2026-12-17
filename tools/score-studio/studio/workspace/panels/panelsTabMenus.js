// The right-click menu every tab kind shares (Visual Studio style): close, pin, color, copy,
// float and dock. The caller says which actions exist; the ones it leaves out are not shown.
// An entry the caller gives no action is shown disabled by the kit.
import copies from '../instances/instance.json' with { type: 'json' };
import { PanelSession } from '../instances/storage.js';
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { Say } from './panelsActions.js';
import { TitleOf } from './panelsContext.js';
import { AllGroups, GroupById } from './panelsModelWell.js';
import { DropTypes, Ids } from './panelsShared.js';
import { GetPanels, GetWellPinned } from './panelsStore.js';
import { HasClosedWellTabs, SetTabColor, TabColorId } from './panelsTabState.js';
import {
    CloseWellTabs,
    DockAsDocument,
    FloatWellTabs,
    MoveWellTabToGroup,
    ReopenWellTab,
    SplitWellTab,
    ToggleWellPin,
} from './panelsWellActions.js';
import { ClosePane, FloatPane, MovePane } from './panelsActions.js';

const TEXT_PREFIX = 'workspacePanels.tabMenu.';
const SEPARATOR = '-';
const NO_ICON = '';
const { glyphs } = render;

function text(key, params)
{
    return StudioText(`${TEXT_PREFIX}${key}`, params);
}

function when(action, entry)
{
    return action
        ? [entry]
        : [];
}

function closeEntries(spec)
{
    if (!spec.close)
    {
        return [];
    }
    const entry = (key, run) => when(run, { icon: NO_ICON, label: text(key), run });
    return [
        {
            icon: glyphs.close,
            label: text('close'),
            hint: text('closeShortcut'),
            run: spec.close,
        },
        ...entry('closeAll', spec.closeAll),
        ...entry('closeOthers', spec.closeOthers),
        ...entry('closeUnpinned', spec.closeUnpinned),
        ...entry('closeLeft', spec.closeLeft),
        ...entry('closeRight', spec.closeRight),
    ];
}

function colorEntry(key, color)
{
    const hint = TabColorId(key) === color.id
        ? glyphs.check
        : NO_ICON;
    const colorName = StudioText(color.textKey);
    const tip = color.hex
        ? text('colorTip', { color: colorName.toLowerCase() })
        : text('colorClearTip');
    return {
        icon: color.hex
            ? glyphs.colorOn
            : glyphs.colorOff,
        label: colorName,
        hint,
        tip,
        run: () => SetTabColor(key, color.id),
    };
}

function colorEntries(key)
{
    if (!key)
    {
        return [];
    }
    return [
        { head: text('colorHead') },
        ...render.tabColors.map((color) => colorEntry(key, color)),
    ];
}

function copyEntries(spec)
{
    return [
        {
            icon: glyphs.float,
            label: text('copyFullPath'),
        },
        {
            icon: NO_ICON,
            label: text('copyName'),
            run: () => copyText(spec.title),
        },
        {
            icon: glyphs.folder,
            label: text('openFolder'),
        },
    ];
}

function copyText(value)
{
    navigator.clipboard?.writeText(value);
    Say('copied', { what: text('copyNameWhat') });
}

function placeEntries(spec)
{
    const entry = (icon, key, run) => when(run, { icon, label: text(key), run });
    return [
        ...entry(glyphs.float, 'float', spec.float),
        ...entry(NO_ICON, 'floatAll', spec.floatAll),
        ...entry(glyphs.pin, 'dock', spec.dock),
        ...entry(glyphs.dockBottom, 'newHorizontal', spec.newHorizontal),
        ...entry(glyphs.dockRight, 'newVertical', spec.newVertical),
        ...entry(glyphs.next, 'nextGroup', spec.nextGroup),
        ...entry(glyphs.previous, 'previousGroup', spec.previousGroup),
    ];
}

/** Builds a tab menu from the actions the caller supports (see the entries above). */
export function VsTabMenu(spec)
{
    const pin = when(spec.pin, {
        icon: glyphs.pin,
        label: spec.pinned
            ? text('unpin')
            : text('pin'),
        hint: text('pinShortcut'),
        run: spec.pin,
    });
    const reopen = spec.reopen
        ? [
            SEPARATOR,
            {
                icon: glyphs.reset,
                label: text('reopen'),
                hint: text('reopenShortcut'),
                run: spec.reopen,
            },
        ]
        : [];
    return [
        { head: spec.title },
        ...when(!PanelSession && spec.pane, {
            label: copies.words.copy,
            run: async () => (await import('../instances/instance.js')).OpenPanelCopy({ pane: spec.pane }),
        }),
        ...closeEntries(spec),
        SEPARATOR,
        ...pin,
        ...colorEntries(spec.colorKey),
        SEPARATOR,
        ...copyEntries(spec),
        SEPARATOR,
        ...placeEntries(spec),
        ...reopen,
    ];
}

function unpinned(ids)
{
    const pinned = GetWellPinned();
    return ids.filter((id) => !pinned.includes(id));
}

/** The menu of a tab in the gallery well. */
export function WellTabMenu(groupId, id)
{
    const panels = GetPanels();
    const groups = AllGroups(panels);
    const group = GroupById(panels, groupId);
    const groupAt = groups.indexOf(group);
    const { tabs } = group;
    const at = tabs.indexOf(id);
    const isGallery = id === Ids.galleryTab;
    const canSplit = !isGallery && tabs.length > 1;
    const moveTo = (target) => () => MoveWellTabToGroup(id, target.id);
    return VsTabMenu({
        pane: id,
        title: TitleOf(panels, id),
        close: () => CloseWellTabs([id]),
        closeAll: () => CloseWellTabs(groups.flatMap((item) => item.tabs)),
        closeOthers: () => CloseWellTabs(tabs.filter((tab) => tab !== id)),
        closeUnpinned: () => CloseWellTabs(unpinned(tabs)),
        closeLeft: at > 0
            ? () => CloseWellTabs(unpinned(tabs.slice(0, at)))
            : null,
        closeRight: at < tabs.length - 1
            ? () => CloseWellTabs(unpinned(tabs.slice(at + 1)))
            : null,
        pin: () => ToggleWellPin(id),
        pinned: GetWellPinned().includes(id),
        colorKey: `${render.tabColorKeys.well}${id}`,
        float: isGallery
            ? null
            : () => FloatPane(id),
        floatAll: () => FloatWellTabs(tabs.filter((tab) => tab !== Ids.galleryTab)),
        newHorizontal: canSplit
            ? () => SplitWellTab(id, 'bottom', groupId)
            : null,
        newVertical: canSplit
            ? () => SplitWellTab(id, 'right', groupId)
            : null,
        nextGroup: groups[groupAt + 1]
            ? moveTo(groups[groupAt + 1])
            : null,
        previousGroup: groups[groupAt - 1]
            ? moveTo(groups[groupAt - 1])
            : null,
        reopen: HasClosedWellTabs()
            ? ReopenWellTab
            : null,
    });
}

/** The menu of a tab-group tab or an edge tab; extra says how its pin behaves. */
export function PanelTabMenu(id, extra)
{
    const panels = GetPanels();
    return VsTabMenu({
        pane: id,
        title: TitleOf(panels, id),
        close: () =>
        {
            ClosePane(id);
            Say('closed', { title: TitleOf(panels, id) });
        },
        pin: extra.pin,
        pinned: extra.pinned,
        colorKey: `${render.tabColorKeys.panel}${id}`,
        float: () => FloatPane(id),
        dock: () => DockAsDocument(id),
        newVertical: () => MovePane(id, {
            type: DropTypes.wellSplit,
            side: 'right',
        }),
        newHorizontal: () => MovePane(id, {
            type: DropTypes.wellSplit,
            side: 'bottom',
        }),
        reopen: HasClosedWellTabs()
            ? ReopenWellTab
            : null,
    });
}
