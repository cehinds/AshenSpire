// Puts the parts of the rules text (keyword, effect, reminder) at the places their rules name:
// the text becomes a column, each part gets its group's order, and auto margins are the spacers
// between groups. They give way first as text grows, so parts push each other and never overlap.
import { FlowOrdered, IsDetached } from '../../model/partFlow.js';

const FIRST = 0;
const NONE = 0;

function inDocumentOrder(entries)
{
  return [...entries].sort((first, second) =>
  {
    const follows = first.element.DOCUMENT_POSITION_FOLLOWING;

    return first.element.compareDocumentPosition(second.element) & follows
      ? -1
      : 1;
  });
}

function groupIndexOf(entry, placement)
{
  const index = placement.groups.indexOf(entry.anchor);

  return index >= NONE
    ? index
    : placement.groups.indexOf(placement.flowGroup);
}

function isPlaced(entry, placement)
{
  return placement.groups.includes(entry.anchor);
}

function orderedParts(entries, placement, flow)
{
  const inFlow = FlowOrdered(entries.map((entry) => entry.section), flow.order ?? []);

  return entries
    .map((entry) => ({ entry, position: inFlow.indexOf(entry.section) }))
    .map(({ entry, position }) => ({
      ...entry,
      group: placement.groups[groupIndexOf(entry, placement)],
      sort: groupIndexOf(entry, placement) * entries.length + position,
    }))
    .sort((first, second) => first.sort - second.sort);
}

function spacerSteps(parts, placement)
{
  const inGroup = (group) => parts.filter((part) => part.group === group);
  const middle = inGroup(placement.middleGroup);
  const bottom = inGroup(placement.bottomGroup);
  const steps = [];
  if (middle.length)
  {
    steps.push({ part: middle[FIRST], style: placement.beforeStyle });
  }
  if (middle.length && !bottom.length)
  {
    steps.push({ part: middle.at(-1), style: placement.afterStyle });
  }
  if (bottom.length)
  {
    steps.push({ part: bottom[FIRST], style: placement.beforeStyle });
  }

  return steps;
}

// A detached part takes its own frame, in percent of the text box, and leaves the stack.
function detachPart(entry, flow, placement, setStyles)
{
  const { detach } = placement;
  const frame = flow.detached[entry.section];
  const percent = (value) => value + detach.unit;
  setStyles(entry.element, {
    [detach.positionStyle]: detach.positionValue,
    [detach.xStyle]: percent(frame.x),
    [detach.yStyle]: percent(frame.y),
    [detach.wStyle]: percent(frame.w),
    [detach.hStyle]: percent(frame.h),
    [detach.marginStyle]: detach.marginValue,
  });
}

/**
 * Lays out the parts of one rules text box.
 * @param {Element} text The rules text element.
 * @param {{element: Element, anchor: string}[]} entries The parts in document order.
 * @param {object} placement The textRules.placement settings.
 * @param {Function} setStyles Writes styles on an element, remembering what it replaced.
 * @param {object} flow The textRules.flow: the order and the detached frames.
 * @returns {void}
 */
export function PlaceParts(text, entries, placement, setStyles, flow = {})
{
  const detached = entries.filter((entry) => IsDetached(flow, entry.section));
  const stacked = entries.filter((entry) => !detached.includes(entry));
  const reordered = FlowOrdered(stacked.map((entry) => entry.section), flow.order ?? [])
    .some((section, index) => section !== stacked[index].section);
  const anchored = stacked.some((entry) => isPlaced(entry, placement))
    || reordered
    || detached.length > NONE;
  detached.forEach((entry) => detachPart(entry, flow, placement, setStyles));
  if (!anchored)
  {
    text.removeAttribute(placement.textAttribute);

    return;
  }
  text.setAttribute(placement.textAttribute, placement.attributeValue);
  const parts = orderedParts(inDocumentOrder(stacked), placement, flow);
  parts.forEach((part, rank) =>
  {
    setStyles(part.element, { [placement.orderStyle]: String(rank) });
  });
  spacerSteps(parts, placement).forEach((step) =>
  {
    setStyles(step.part.element, { [step.style]: placement.spacerValue });
  });
}
