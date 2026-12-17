// The constants every panels module reads, from config/panes.json, zoneFit.json and layouts.json,
// plus the one deep copy used for layouts and snapshots.
import paneConfig from '../config/panes.json' with { type: 'json' };
import zoneFitConfig from '../config/zoneFit.json' with { type: 'json' };
import layoutConfig from '../config/layouts.json' with { type: 'json' };
import { KindIds } from '../kinds/kindRegistry.js';
import { SectionPanes } from '../kinds/kindViews.js';

export const Ids = paneConfig.ids;
export const Zones = paneConfig.zones;
export const ZERO = 0;
export const ONE = 1;
export const DOCK_ZONES = Zones.docks;
export const CENTER_ZONE = Zones.center;
export const SECTION_PREFIX = Ids.sectionPrefix;
export const Axes = paneConfig.axes;
export const SplitSides = paneConfig.splitSides;
export const DropTypes = paneConfig.dropTypes;
export const CardSections = paneConfig.cardSections;
export const Kinds = KindIds();
export const PaneConfig = {
    ...paneConfig,
    kinds: Kinds,
    panes: [
        ...paneConfig.panes,
        ...SectionPanes(SECTION_PREFIX),
    ],
};
export const ZoneFitConfig = zoneFitConfig;
export const LayoutConfig = {
    ...layoutConfig,
    defaultPanels: {
        ...layoutConfig.defaultPanels,
        zones: {
            ...layoutConfig.defaultPanels.zones,
            [CENTER_ZONE]: Kinds.map(kind => `${SECTION_PREFIX}${kind}`),
        },
    },
};


/** A deep copy of plain layout data (panels, floats, saved layouts). */
export function ClonePlain(value)
{
    return structuredClone(value);
}

/** The pane id of a gallery section, for example 'C:card' for the kind 'card'. */
export function SectionId(kind)
{
    return `${SECTION_PREFIX}${kind}`;
}

/** The kind a gallery section pane id stands for, or null for any other id. */
export function KindOfSection(id)
{
    return typeof id === 'string' && id.startsWith(SECTION_PREFIX)
        ? id.slice(SECTION_PREFIX.length)
        : null;
}

/** True when the id starts with the prefix; any non-string is false. */
export function HasPrefix(id, prefix)
{
    return typeof id === 'string' && id.startsWith(prefix);
}
