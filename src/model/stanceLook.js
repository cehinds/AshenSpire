// How a stance shows under the stance triangle (stances.triangle icons, labels, tagIcons,
// tagLabels): the one read the card face, intents and stance badges share. Null under maneuvers.
import { configuredStance, StanceTag } from './profileStance.js';
import { broadIntentLabel } from './enemyIntentKnowledge.js';
import { TriangleDisplay, TriangleRules, TriangleTagDisplay } from './stanceTriangle.js';

// The read family each clue names, keyed by a prediction category the clue stands for; the
// label itself comes from broadIntentLabel, so a renamed clue word still maps.
const CLUE_CATEGORY_FAMILIES = Object.freeze(
  [
    [
      'Attack',
      'attacking',
    ],
    [
      'Spell',
      'casting',
    ],
    [
      'Preparing',
      'preparing',
    ],
  ],
);
const CLUE_READ_FAMILIES = Object.freeze(
  Object.fromEntries(
    CLUE_CATEGORY_FAMILIES.map(([category, family]) => [
      broadIntentLabel(category),
      family,
    ]),
  ),
);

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

/**
 * How a partial read family (attacking, defending, casting, preparing) shows under the triangle
 * (triangle.reads), or null when the family is not mapped, so the old word stays.
 */
export function ReadFamilyLook(subject, family)
{
  const stance = TriangleRules(subject)?.reads?.[family];
  if (!stance)
  {
    return null;
  }
  return lookOf(subject, stance, null);
}

/** The read family a knowledge clue label names, else null. */
export function ClueReadFamily(label)
{
  return CLUE_READ_FAMILIES[label] ?? null;
}

/** How a knowledge clue label shows under the triangle (through triangle.reads), else null. */
export function ClueReadLook(subject, label)
{
  const family = ClueReadFamily(label);
  if (!family)
  {
    return null;
  }
  return ReadFamilyLook(subject, family);
}

/**
 * How a prediction category shows under the triangle (triangle.predictionStances: its stance
 * and optional tag), or null when the category is not mapped.
 */
export function PredictionLook(subject, category)
{
  const row = TriangleRules(subject)?.predictionStances?.[category];
  if (!row?.stance)
  {
    return null;
  }
  return lookOf(subject, row.stance, row.tag);
}
