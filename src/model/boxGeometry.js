// Checks the measured rectangles of one box diagram: every value sits inside its own band,
// the centre content is centred in its cell, and no two values overlap. A rect is
// { left, top, width, height }; the caller measures, this only judges.
function right(rect)
{
    return rect.left + rect.width;
}

function bottom(rect)
{
    return rect.top + rect.height;
}

function isInside(inner, outer, tolerance)
{
    return inner.left >= outer.left - tolerance
        && inner.top >= outer.top - tolerance
        && right(inner) <= right(outer) + tolerance
        && bottom(inner) <= bottom(outer) + tolerance;
}

function overlaps(first, second)
{
    return first.left < right(second)
        && second.left < right(first)
        && first.top < bottom(second)
        && second.top < bottom(first);
}

// Twice the centre offset, so no halving is needed; compare it with twice the tolerance.
function doubledCentreOffset(inner, outer)
{
    return {
        across: inner.left + right(inner) - outer.left - right(outer),
        down: inner.top + bottom(inner) - outer.top - bottom(outer),
    };
}

/**
 * @param {object} box { bands: {side: rect}, values: {side: rect}, cell: rect, content: rect }.
 * @param {number} tolerance Pixels of slack.
 * @param {object} words The problem names to report.
 * @returns {string[]} One entry per problem; empty when the diagram is sound.
 */
export function BoxGeometryProblems(box, tolerance, words)
{
    const problems = [];
    const sides = Object.keys(box.values);
    for (const side of sides)
    {
        if (!isInside(box.values[side], box.bands[side], tolerance))
        {
            problems.push([words.outsideBand, side].join(words.separator));
        }
    }
    sides.forEach((side, index) =>
    {
        for (const other of sides.slice(index + 1))
        {
            if (overlaps(box.values[side], box.values[other]))
            {
                problems.push([words.overlap, side, other].join(words.separator));
            }
        }
    });
    const offset = doubledCentreOffset(box.content, box.cell);
    const limit = tolerance + tolerance;
    if (Math.abs(offset.across) > limit || Math.abs(offset.down) > limit)
    {
        problems.push(words.offCentre);
    }

    return problems;
}
