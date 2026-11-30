// How a stance shows under the stance triangle (stances.triangle icons, labels, tagIcons,
// tagLabels): the one read the card face, intents and stance badges share. Null under maneuvers.
import { configuredStance, StanceTag } from './profileStance.js';
import { TriangleDisplay, TriangleRules, TriangleTagDisplay } from './stanceTriangle.js';

function lookOf(subject, stance, tag)
{
  const display = TriangleDisplay(subject, stance);
  const tagDisplay = TriangleTagDisplay(subject, tag);
  return Object.freeze(
    {
      stance,
      icon: display?.icon ?? null,
      label: display?.label ?? null,
      tag: tag ?? null,
      tagIcon: tagDisplay?.icon ?? null,
      tagLabel: tagDisplay?.label ?? null,
    },
  );
}

/** How a card or enemy move's triangle stance and tag show, or null off the triangle. */
export function StanceLook(subject, carrier)
{
  if (!carrier || !TriangleRules(subject))
  {
    return null;
  }
  return lookOf(
    subject,
    configuredStance(carrier, subject),
    StanceTag(carrier, subject),
  );
}

/** How a held stance row (`{ maneuver, tag? }`) shows, or null off the triangle. */
export function HeldStanceLook(subject, row)
{
  if (!row?.maneuver || !TriangleRules(subject))
  {
    return null;
  }
  return lookOf(subject, row.maneuver, row.tag);
}
