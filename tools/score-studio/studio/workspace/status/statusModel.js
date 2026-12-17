// The status bar's view-models: Studio's readings shaped for the markup. No page access, so they
// are tested on their own.
import status from '../config/status.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DEFAULT_GALLERY_SIZE,
    MAX_GALLERY_SIZE,
    MIN_GALLERY_SIZE,
} from '../../../galleryZoom.js';

const { zoom: zoomConfig } = status;
const TEXT = 'workspaceStatus';
const NO_VALUE = '';
const NONE = 0;

/** The percent that Studio's zoom text holds, or null when it holds none. */
export function ParsePercent(text)
{
    const found = new RegExp(zoomConfig.numberPattern).exec(String(text ?? NO_VALUE));
    return found
        ? Number(found[NONE])
        : null;
}

/** The lowest and highest zoom percent the gallery allows. */
export function PercentBounds()
{
    const toPercent = size => Math.round(size / DEFAULT_GALLERY_SIZE * zoomConfig.percentScale);
    return {
        min: toPercent(MIN_GALLERY_SIZE),
        max: toPercent(MAX_GALLERY_SIZE),
    };
}

/** A typed percent kept inside the bounds. */
export function ClampPercent(value, bounds = PercentBounds())
{
    return Math.min(bounds.max, Math.max(bounds.min, value));
}

/** A percent as the box shows it, such as "100 %". */
export function PercentText(percent)
{
    return StudioText(`${TEXT}.zoom.percent`, { percent });
}

/** The problems item's view: the errors, the warnings, and whether anything is wrong. */
export function IssueView(problemCount)
{
    const errors = Number(problemCount) || NONE;
    return {
        errors,
        warnings: NONE,
        hasIssues: errors > NONE,
    };
}

/** The branch item's view: the name's last part, and the tip with the whole name. */
export function BranchView(branchName, shortName)
{
    return {
        label: `${StudioText(`${TEXT}.branch.glyph`)} ${shortName}`,
        tip: StudioText(`${TEXT}.branch.tip`, { branch: branchName }),
        visible: shortName !== NO_VALUE,
    };
}
