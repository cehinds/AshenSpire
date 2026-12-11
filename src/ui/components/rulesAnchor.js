// Which point of the rules text block is pinned to which point of its box, per axis. The point of
// the block is `anchor` (top, middle, bottom; left, center, right); the point of the box is
// `anchorAt` (a name or a percent). The room the text has left is the share of the box beyond it.
const NOTHING = '';
const NO_SHARE = 0;
const WHOLE = 1;

function percentOf(value)
{
  if (value === NOTHING || value === null || value === undefined)
  {
    return null;
  }
  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : null;
}

// The pinned point in percent: a typed percent wins over a named point.
function pinnedAt(textBox, axis)
{
  const { anchoring, anchorAt } = textBox;
  const typed = percentOf(anchorAt?.[anchoring.percentKeys[axis]]);
  if (typed !== null)
  {
    return typed;
  }

  return percentOf(anchoring.fractions[anchorAt?.[axis]]);
}

// How much of the box lies beyond the pinned point, 0 to 1, for a block hanging from that edge.
function roomShare(kind, at, whole, kinds)
{
  const nearest = Math.min(at, whole - at);
  const room = {
    [kinds.start]: whole - at,
    [kinds.end]: at,
    [kinds.middle]: nearest + nearest,
  }[kind];

  return Math.min(Math.max(room / whole, NO_SHARE), WHOLE);
}

/**
 * The placement on one axis, or null when it is not set (the text keeps its place).
 * @param {object} textBox The text box settings.
 * @param {string} axis x or y.
 * @param {number} whole The whole of the box in percent.
 * @returns {{at: number, shift: number, share: number}|null} Pin at `at` percent, shifted by
 *   `shift` percent of the block, with `share` of the box available to it.
 */
export function AnchorAxis(textBox, axis, whole)
{
  const { anchoring, anchor } = textBox;
  const point = anchor?.[axis];
  const at = pinnedAt(textBox, axis);
  if (!anchoring.edges[point] || at === null)
  {
    return null;
  }

  return {
    at,
    shift: NO_SHARE - anchoring.fractions[point],
    share: roomShare(anchoring.edges[point], at, whole, anchoring.edgeKinds),
  };
}

/** Both axes' placements, each null when not set. */
export function AnchorPlacement(textBox, whole)
{
  return Object.fromEntries(textBox.anchoring.axes.map((axis) =>
  {
    return [axis, AnchorAxis(textBox, axis, whole)];
  }));
}
