// How wide the Card preview draws each card: to fit the pane (contain scaling in width and
// height, the cards sharing the width) or at a zoom percent of the base width. Pure sums; the
// numbers are in config/cardPreview.json (fit, zoom).
import config from '../config/cardPreview.json' with { type: 'json' };

const { fit, zoom, stress } = config;

/** The card width that fits `count` cards in a pane of this size, never below the minimum. */
export function FitWidth(pane)
{
    const gaps = fit.gapPx * (pane.count - 1);
    const widthEach = (pane.width - fit.paddingTotalPx - gaps) / pane.count;
    const heightRoom = pane.height - fit.paddingTotalPx - fit.chromeHeightPx;
    const widest = Math.min(widthEach, heightRoom / fit.ratio);
    return Math.max(fit.minWidthPx, Math.floor(widest));
}

/** The zoom choice with this id, else the fit choice. */
export function ZoomOption(id)
{
    const found = zoom.options.find((option) => option.id === id);
    return found ?? zoom.options.find((option) => option.id === zoom.fitId);
}

/** True when the zoom id is the fit mode. */
export function IsFitZoom(id)
{
    return ZoomOption(id).id === zoom.fitId;
}

/** The width of a card at a zoom id: the fitted width, or a percent of the base width. */
export function CardWidth(zoomId, pane)
{
    return IsFitZoom(zoomId)
        ? FitWidth(pane)
        : zoom.baseWidthPx * ZoomOption(zoomId).percent / zoom.percentOf;
}

/** Picks the shortest and the longest of the lengths ({ id, length }); empty ones are ignored. */
export function PickStressIds(lengths)
{
    const printed = lengths.filter((entry) => entry.length > stress.ignoreBelow);
    if (!printed.length)
    {
        return [];
    }
    const byLength = [...printed].sort((left, right) => left.length - right.length);
    const shortest = byLength[0];
    const longest = byLength.at(-1);
    return shortest.id === longest.id
        ? [shortest.id]
        : [shortest.id, longest.id];
}
