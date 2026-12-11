// Puts the parts of the rules text (keyword, effect, reminder) at the places their rules name:
// the text becomes a column, each part gets its group's order, and auto margins are the spacers
// between groups. They give way first as text grows, so parts push each other and never overlap.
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

function orderedParts(entries, placement)
{
  return entries
    .map((entry, position) => ({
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

/**
 * Lays out the parts of one rules text box.
 * @param {Element} text The rules text element.
 * @param {{element: Element, anchor: string}[]} entries The parts in document order.
 * @param {object} placement The textRules.placement settings.
 * @param {Function} setStyles Writes styles on an element, remembering what it replaced.
 * @returns {void}
 */
export function PlaceParts(text, entries, placement, setStyles)
{
  const anchored = entries.some((entry) => isPlaced(entry, placement));
  if (!anchored)
  {
    text.removeAttribute(placement.textAttribute);

    return;
  }
  text.setAttribute(placement.textAttribute, placement.attributeValue);
  const parts = orderedParts(inDocumentOrder(entries), placement);
  parts.forEach((part, rank) =>
  {
    setStyles(part.element, { [placement.orderStyle]: String(rank) });
  });
  spacerSteps(parts, placement).forEach((step) =>
  {
    setStyles(step.part.element, { [step.style]: placement.spacerValue });
  });
}
