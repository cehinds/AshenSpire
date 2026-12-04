// What every panels renderer module shares: the render config, the titles, the fold test and
// the one-render overrides an open flyout needs (so a render never changes the store).
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { IsFolded } from './panelsStore.js';
import { EntryTitle, PaneTitle } from './panelsTitles.js';
import {
    Ids,
    PaneConfig,
    Zones,
} from './panelsShared.js';

const DOCK_TITLE_KEY_PREFIX = 'workspacePanels.docks.';
const GALLERY_TITLE_KEY = 'workspacePanels.gallery.title';
const GALLERY_TIP_KEY = 'workspacePanels.gallery.tip';
const NEVER_RENDERED = new Set(
    PaneConfig.panes
        .filter((pane) => pane[render.hiddenPaneFlag])
        .map((pane) => pane.id),
);
const overrides = {
    unfolded: new Set(),
    tabs: {},
};
let titleOverride = null;

export const RenderConfig = render;

/**
 * Lets another module rename a pane while it shows something else (the card sections while
 * equipment is inspected): resolve(id) gives the name or a falsy value; returns the remover.
 */
export function SetTitleOverride(resolve)
{
    titleOverride = resolve;
    return () =>
    {
        titleOverride = null;
    };
}

/** True for a pane Studio has no feature for yet: it is never drawn. */
export function IsNeverRendered(id)
{
    return NEVER_RENDERED.has(id);
}

/** The title of anything the dock draws: a pane, a stack, the gallery or a whole dock. */
export function TitleOf(panels, id)
{
    if (id === Ids.galleryTab)
    {
        return StudioText(GALLERY_TITLE_KEY);
    }
    if (id.startsWith(Ids.wholeDockPrefix))
    {
        return StudioText(`${DOCK_TITLE_KEY_PREFIX}${id.slice(Ids.wholeDockPrefix.length)}`);
    }
    return titleOverride?.(id) || (PaneTitle(panels, id) ?? EntryTitle(panels, id));
}

/** The name of a whole dock, for example 'Left dock'. */
export function DockName(zone)
{
    return StudioText(`${DOCK_TITLE_KEY_PREFIX}${zone}`);
}

/** The gallery tab's tip. */
export function GalleryTip()
{
    return StudioText(GALLERY_TIP_KEY);
}

/** The key a node's fold is remembered under. */
export function NodeFoldKey(id)
{
    return `${Ids.nodeFoldPrefix}${id}`;
}

/** True when the node is folded and no open flyout is showing it. */
export function IsNodeFolded(id)
{
    const key = NodeFoldKey(id);
    return IsFolded(key) && !overrides.unfolded.has(key);
}

/** The tab a group shows: the flyout's choice for this render, else the group's own. */
export function ActiveTabOf(panels, group)
{
    return overrides.tabs[group] ?? panels.tabs[group];
}

/** Runs a draw with some nodes unfolded and some groups showing another tab, then restores. */
export function WithFlyoutOverrides(change, draw)
{
    const before = {
        unfolded: new Set(overrides.unfolded),
        tabs: { ...overrides.tabs },
    };
    change.unfoldKeys.forEach((key) => overrides.unfolded.add(key));
    Object.assign(overrides.tabs, change.tabs);
    try
    {
        return draw();
    }
    finally
    {
        overrides.unfolded = before.unfolded;
        overrides.tabs = before.tabs;
    }
}

/** The dock zones, for loops. */
export const DockZones = Zones.docks;
