// The card pick of the trader's card removal service (owner 2026-11-28): one option row per distinct card in the deck
// that removal may take (model/cardRemovalService.js). Presentation only; the purchase is the host's.
import { t as translate } from '../strings.js';
import { CardRemovalCandidates } from '../../model/cardRemovalService.js';
import { OwnCardRank } from '../../model/cardRank.js';
import { OpenChoiceModal } from './choiceModal.js';
import { PlayingCardArtworkOrNull } from './choiceRowSources.js';
import { RenderSmithPriceLine } from './smithOptionsModal.js';

const CARD_REMOVAL_KIND = 'cardRemovalPick';
const ROW_CLASS = 'card-removal-option';
const FALLBACK_ART_GLYPH = 'attack';
const UPGRADED_MARK = '+';

// Copies that look the same are one row: removing any of them leaves the same deck.
const variantKey = (card) => JSON.stringify([
  card.cardId,
  !!card.upgraded,
  OwnCardRank(card),
  card.upgradeSteps || null,
]);

function buildCardRemovalRow(card, registries)
{
  const definition = registries.cards.get(card.cardId);
  const cardArt = PlayingCardArtworkOrNull(
    card.cardId,
    definition,
    registries,
  );
  const rank = OwnCardRank(card);
  const upgradeMark = card.upgraded
    ? UPGRADED_MARK
    : '';
  return {
    id: card.instanceId,
    className: ROW_CLASS,
    name: `${definition?.name || card.cardId}${upgradeMark}`,
    text: translate('cardRemoval.pick.row'),
    chip: rank > 0
      ? translate('deckEditor.rank', { rank })
      : '',
    artAsset: cardArt?.path || null,
    artGlyph: cardArt?.path
      ? null
      : FALLBACK_ART_GLYPH,
    artComposition: cardArt,
  };
}

/** CardRemovalRows(registries, run) -> the picker's rows, one per distinct removable deck card. */
export function CardRemovalRows(registries, run)
{
  const seen = new Set();
  const rows = [];
  for (const card of CardRemovalCandidates(run))
  {
    const key = variantKey(card);
    if (seen.has(key) || !registries.cards.has(card.cardId))
    {
      continue;
    }
    seen.add(key);
    rows.push(buildCardRemovalRow(card, registries));
  }
  return rows;
}

export function OpenCardRemovalModal({
  registries,
  run,
  price = '',
  opener = document.activeElement,
  onChoose,
  onClosed = null,
})
{
  return OpenChoiceModal({
    kind: CARD_REMOVAL_KIND,
    rows: CardRemovalRows(registries, run),
    eyebrow: translate('cardRemoval.pick.eyebrow'),
    title: translate('cardRemoval.pick.title'),
    commitLabel: translate('cardRemoval.pick.confirm'),
    opener,
    renderBeforeList: (host) => RenderSmithPriceLine(host, price),
    onClosed,
    onCommit: onChoose,
  });
}
