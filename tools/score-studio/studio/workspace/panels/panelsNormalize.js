// What the mockup does before every paint: tidy splits and packed docks, drop the records of
// torn-off sections whose pane closed, migrate retired panes, and complete the panels. Pure.
import {
    Detach,
    NormalizePanels,
    NormalizeTabGroups,
    ReplaceInPlace,
} from './panelsModel.js';
import { NormalizeDockStacks } from './panelsModelDocks.js';
import { NormalizeSplits } from './panelsModelSplits.js';
import { PlacedPanel } from './panelsQueries.js';
import { PaneConfig } from './panelsShared.js';
import { NormalizeToolbarPlacement } from '../toolbars/toolbarsModel.js';

/** Migrates retired pane ids (such as legacy X:sandbox → J) in saved layouts. */
export function MigrateRetiredPanes(panels)
{
    Object.entries(PaneConfig.retiredPaneRedirects || {}).forEach(([oldId, newId]) =>
    {
        if (PlacedPanel(panels, oldId))
        {
            if (PlacedPanel(panels, newId))
            {
                Detach(panels, oldId);
            }
            else
            {
                ReplaceInPlace(panels, oldId, newId);
            }
        }
        if (Array.isArray(panels.well?.closed))
        {
            panels.well.closed = panels.well.closed.filter((id) => id !== oldId);
        }
    });
}

/** Removes the section records whose pane is no longer placed anywhere. */
export function NormalizeSectionPanes(panels)
{
    Object.keys(panels.sectionPanes)
        .filter((id) => !PlacedPanel(panels, id))
        .forEach((id) =>
        {
            delete panels.sectionPanes[id];
        });
}

/** Run inside the same mutator as any move, hide or show, and before a layout is painted. */
export function NormalizeLayout(panels)
{
    NormalizePanels(panels);
    MigrateRetiredPanes(panels);
    NormalizeTabGroups(panels);
    NormalizeSplits(panels);
    NormalizeDockStacks(panels);
    NormalizeSectionPanes(panels);
    panels.toolbars = NormalizeToolbarPlacement(panels.toolbars);
    return NormalizePanels(panels);
}
