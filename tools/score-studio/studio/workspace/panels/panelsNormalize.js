// What the mockup does before every paint: tidy splits and packed docks, drop the records of
// torn-off sections whose pane closed, and complete the panels. Pure.
import { NormalizePanels, NormalizeTabGroups } from './panelsModel.js';
import { NormalizeDockStacks } from './panelsModelDocks.js';
import { NormalizeSplits } from './panelsModelSplits.js';
import { PlacedPanel } from './panelsQueries.js';
import { NormalizeToolbarPlacement } from '../toolbars/toolbarsModel.js';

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
    NormalizeTabGroups(panels);
    NormalizeSplits(panels);
    NormalizeDockStacks(panels);
    NormalizeSectionPanes(panels);
    panels.toolbars = NormalizeToolbarPlacement(panels.toolbars);
    return NormalizePanels(panels);
}
