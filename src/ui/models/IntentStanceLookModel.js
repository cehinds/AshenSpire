// A known enemy intent under the stance triangle: its word is the triangle stance's, a head
// naming no stance (cast, buff, prepare) wears its mark, and a tag with a look adds its own.
import { HeldStanceLook, ReadFamilyLook, StanceLook } from '../../model/stanceLook.js';
import { t } from '../strings.js';

// The intent marks that name no stance, so the triangle stance's mark replaces them.
const STANCELESS_ICONS = Object.freeze(
  [
    'cast',
    'buff',
    'prepare',
  ],
);

// intentParts reads these to tint a value as incoming damage or as a count.
const DAMAGE_VALUE = 'damage';
const COUNT_VALUE = 'count';

function headPart(part, look, block)
{
  if (!part || !look.icon || !STANCELESS_ICONS.includes(part.icon))
  {
    return part;
  }
  const damaging = part.value != null;
  const blockValue = block == null
    ? null
    : String(block);
  return {
    ...part,
    icon: look.icon,
    value: damaging
      ? part.value
      : blockValue,
    valueKind: damaging
      ? DAMAGE_VALUE
      : COUNT_VALUE,
  };
}

function withTag(parts, look)
{
  const shown = parts.some(part => part.icon === look.tagIcon);
  if (!look.tagIcon || shown)
  {
    return parts;
  }
  return [
    ...parts,
    {
      icon: look.tagIcon,
      value: null,
      valueKind: COUNT_VALUE,
      tag: look.tag,
    },
  ];
}

// Every part wearing the stance's mark; a look with no mark keeps each part's own.
function withIcon(parts, icon)
{
  return parts.map(part => (
    {
      ...part,
      icon: icon ?? part.icon,
    }
  ));
}

// The fields every triangle-aware intent carries beside its parts.
function lookFields(look)
{
  return {
    triangleStance: look.stance,
    stanceTag: look.tag,
    tagLabel: look.tagLabel,
  };
}

/** The known intent presentation as the triangle shows it; unchanged off the triangle. */
export function IntentStanceLook(presentation, intent, subject, { keepTitle = false } = {})
{
  const look = StanceLook(subject, intent);
  if (!look?.label)
  {
    return presentation;
  }
  const [head, ...rest] = presentation.parts;
  const parts = head
    ? [
      headPart(head, look, intent.block),
      ...rest,
    ]
    : [];
  return {
    ...presentation,
    title: keepTitle
      ? presentation.title
      : look.label,
    parts: withTag(parts, look),
    ...lookFields(look),
  };
}

/**
 * A promoted follow-up as the triangle shows it: the stance's word and mark, and its tag's mark.
 * It reads only the stance its passed read already carries; unchanged off the triangle.
 */
export function PromotedStanceLook(presentation, intent, subject)
{
  const look = HeldStanceLook(
    subject,
    {
      maneuver: intent.triangleStance,
      tag: intent.stanceTag,
    },
  );
  if (!look?.label)
  {
    return presentation;
  }
  const parts = withIcon(presentation.parts, look.icon);
  return {
    ...presentation,
    title: look.label,
    parts: withTag(parts, look),
    ...lookFields(look),
  };
}

/**
 * A charging intent as the triangle shows it: it stays "Charging", its own move's mark is the
 * triangle stance's and its tag is kept. Unchanged off the triangle.
 */
export function ChargingStanceLook(presentation, intent, subject)
{
  const look = StanceLook(subject, intent);
  if (!look?.label)
  {
    return presentation;
  }
  const moveIndex = presentation.parts.length - 1;
  const parts = presentation.parts.map((part, index) => (index === moveIndex && look.icon
    ? {
      ...part,
      icon: look.icon,
    }
    : part));
  return {
    ...presentation,
    parts: withTag(parts, look),
    ...lookFields(look),
  };
}

/**
 * A hidden or partial read as the triangle shows it: a family that triangle.reads maps shows that
 * stance's word and mark. An unmapped family, or one off the triangle, is unchanged.
 */
export function PartialReadLook(presentation, family, subject)
{
  const look = ReadFamilyLook(subject, family);
  if (!look?.label)
  {
    return presentation;
  }
  const parts = withIcon(presentation.parts, look.icon);
  return {
    ...presentation,
    title: t('combat.intent.partial', { stance: look.label }),
    parts,
    triangleStance: look.stance,
  };
}
