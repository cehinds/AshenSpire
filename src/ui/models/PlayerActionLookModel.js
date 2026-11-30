// The player's action glyph under the stance triangle: the armed card's triangle stance, else the
// held row's, with its tag (stances.triangle icons and tagIcons). Null off the triangle.
import { HeldStanceLook, StanceLook } from '../../model/stanceLook.js';
import { TriangleRules } from '../../model/stanceTriangle.js';

const WORD_SEPARATOR = ' · ';

/** The look of `{ card, held, subject }`: the armed card's, else the held stance row's. */
export function PlayerActionLook({ card = null, held = null, subject = null } = {})
{
  if (card)
  {
    return StanceLook(subject, card);
  }
  return HeldStanceLook(subject, held);
}

/** Every mark the triangle can show, so the glyph node draws them all once at mount. */
export function PlayerActionGlyphs(subject)
{
  const rules = TriangleRules(subject);
  if (!rules)
  {
    return [];
  }
  return [
    ...Object.values(rules.icons || {}),
    ...Object.values(rules.tagIcons || {}),
  ];
}

/** The marks a look shows: its stance's, then its tag's. */
export function PlayerActionShownIcons(look)
{
  return [
    look.icon,
    look.tagIcon,
  ].filter(Boolean);
}

/** The words a look shows: its stance's word, then its tag's. */
export function PlayerActionWords(look)
{
  return [
    look.label,
    look.tagLabel,
  ].filter(Boolean).join(WORD_SEPARATOR);
}
