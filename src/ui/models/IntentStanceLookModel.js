// A known enemy intent under the stance triangle: its word is the triangle stance's, a head that
// names no stance (cast, buff, prepare) wears the stance's mark, and a tag with a look adds its mark.
import { StanceLook } from '../../model/stanceLook.js';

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
    triangleStance: look.stance,
    stanceTag: look.tag,
    tagLabel: look.tagLabel,
  };
}
