import { ActiveAttributeIds, AttributeShortLabel } from '../../model/attributeCatalog.js';

export const ROW_SEPARATOR = ' · ';
const MINUS_SIGN = '−';

function bonusText(bonus)
{
  if (!bonus)
  {
    return '';
  }
  const sign = bonus > 0
    ? '+'
    : MINUS_SIGN;
  return `${sign}${Math.abs(bonus)}`;
}

function attributeRow(entity, registries, id)
{
  const own = entity.ownAttributes?.[id] ?? entity.attributes[id] ?? 0;
  const bonus = entity.ownAttributes
    ? entity.attributeBonuses?.[id] || 0
    : 0;
  return `${AttributeShortLabel(id, registries)} ${own}${bonusText(bonus)}`;
}

/** One line of an enemy's own attribute points, then its signed gear and relic bonus. */
export function enemyAttributeSummary(entity, registries)
{
  return ActiveAttributeIds(registries)
    .map((id) => attributeRow(entity, registries, id))
    .join(ROW_SEPARATOR);
}
