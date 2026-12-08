// A card face's stance marks under custom stance rules: the resolved stance's mark and word take
// the place of the old maneuver or spell action, and a tag with a look adds its own mark.
import { ACTION_SIGILS } from '../content/combatSigils.js';
import { cardPreparationCategory } from './cardClassification.js';
import { TriangleRules } from './stanceTriangle.js';
import { StanceLook } from './stanceLook.js';

const WORD_SEPARATOR = ' · ';

// The marks that name a stance: triangle stances, old maneuvers, their tags and the triangle icons.
function namesStance(rules, action)
{
  const stanceIds = [
    ...(rules.include || []),
    ...Object.keys(rules.map || {}),
    ...Object.keys(rules.tags || {}),
    ...Object.values(rules.icons || {}),
  ];
  return stanceIds.includes(action);
}

function tagFields(look)
{
  if (!look.tagIcon || !Object.hasOwn(ACTION_SIGILS, look.tagIcon))
  {
    return {};
  }
  return {
    stanceTag: look.tag,
    tagIcon: look.tagIcon,
    tagLabel: look.tagLabel,
  };
}

function withoutMirror(identity)
{
  const { mirror: _unused, ...rest } = identity;
  return rest;
}

function stanceFields(rules, identity, def, look)
{
  const restyled = look.icon
    && Object.hasOwn(ACTION_SIGILS, look.icon)
    && (namesStance(rules, identity.action) || Boolean(cardPreparationCategory(def)));
  if (!restyled)
  {
    return {};
  }
  return {
    action: look.icon,
    stanceLabel: look.label,
  };
}

/** The sigil identity a card shows under the triangle; unchanged off it. */
export function TriangleCardSigils(identity, def, subject)
{
  const rules = TriangleRules(subject);
  const look = rules
    ? StanceLook(subject, def)
    : null;
  if (!look)
  {
    return identity;
  }
  const stance = stanceFields(rules, identity, def, look);
  const base = stance.action && identity.mirror
    ? withoutMirror(identity)
    : identity;
  return Object.freeze(
    {
      ...base,
      ...stance,
      ...tagFields(look),
    },
  );
}

/** The type line's stance words under the triangle (stance, then tag), else null. */
export function TriangleSubtype(sigils)
{
  if (!sigils?.stanceLabel)
  {
    return null;
  }
  return [
    sigils.stanceLabel,
    sigils.tagLabel,
  ].filter(Boolean).join(WORD_SEPARATOR);
}
