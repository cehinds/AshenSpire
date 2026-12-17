// The face of the trader's card removal service (owner 2026-11-28): the collectible poker canvas, like the copy
// service's face (cardCopyOfferCard.js). Presentation only.
import { renderEquipmentCard } from './equipmentCard.js';
import { t, UiFullText } from '../strings.js';

const SERVICE_ID = 'cardRemoval';
const SERVICE_GLYPH = 'frail';
// The palette token tokens.json `serviceRemoval`.
const SERVICE_ACCENT = 'var(--service-removal)';
const SERVICE_RARITY = 'uncommon';
const OFFER_CLASSES = Object.freeze([
  'collectible-poker-card',
  'card-removal-offer-card',
]);

/** CardRemovalOfferModel(usesLeft) -> the equipment-card presentation of the service. */
export function CardRemovalOfferModel(usesLeft = 1)
{
  const effect = t('cardRemoval.blurb');
  return {
    id: SERVICE_ID,
    name: t('cardRemoval.name'),
    cardKind: 'service',
    type: 'Service',
    art: null,
    glyph: SERVICE_GLYPH,
    accent: SERVICE_ACCENT,
    typeExplanation: UiFullText('cardRemoval.name'),
    facts: [],
    tags: [],
    effectsLabel: 'Effect',
    bonuses: [
      {
        label: effect,
        explanation: effect,
      },
    ],
    flavor: effect,
    requirement: t('cardRemoval.uses', { uses: usesLeft }),
    requirementExplanation: effect,
    rarity: SERVICE_RARITY,
  };
}

/** RenderCardRemovalOfferCard(registries, usesLeft, options) -> the card element (same options as renderEquipmentCard). */
export function RenderCardRemovalOfferCard(registries, usesLeft = 1, options = {})
{
  const item = {
    id: SERVICE_ID,
    name: t('cardRemoval.name'),
  };
  const presentation = CardRemovalOfferModel(usesLeft);
  const result = renderEquipmentCard(registries, item, { ...options, presentation });
  result.card.classList.add(...OFFER_CLASSES);
  return result;
}
