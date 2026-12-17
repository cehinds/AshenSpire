// Which parts a marquee box picks, from their rectangles. Each candidate is { rect, ...anything }
// with rect = { left, top, right, bottom }; the picked candidates come back unchanged.
import words from './marqueeSelect.json' with { type: 'json' };

function touches(rect, area)
{
    return rect.left <= area.right && rect.right >= area.left
        && rect.top <= area.bottom && rect.bottom >= area.top;
}

function inside(rect, area)
{
    return rect.left >= area.left && rect.right <= area.right
        && rect.top >= area.top && rect.bottom <= area.bottom;
}

function holds(outer, inner)
{
    const slack = words.tolerance;
    const larger = outer.right - outer.left > inner.right - inner.left + slack
        || outer.bottom - outer.top > inner.bottom - inner.top + slack;
    return larger
        && outer.left <= inner.left + slack && outer.right >= inner.right - slack
        && outer.top <= inner.top + slack && outer.bottom >= inner.bottom - slack;
}

/** The candidates the area picks; a candidate holding another picked one is left out. */
export function MarqueePicks(candidates, area, mode = words.mode)
{
    const test = mode === words.modes.inside
        ? inside
        : touches;
    const hit = candidates.filter((candidate) => test(candidate.rect, area));
    return hit.filter((candidate) => !hit.some((other) => holds(candidate.rect, other.rect)));
}
