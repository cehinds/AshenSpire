// The Stress cards toggle of the Card preview: the project's shortest-text and longest-text cards,
// picked by the length of the rules text each prints, shown beside the selected card.
import config from '../config/cardPreview.json' with { type: 'json' };
import { CardFaceStage } from '../../cardGalleryTiles.js';
import { FaceRulesText } from '../../faceRulesText.js';
import { state } from '../../studioState.js';
import { PickStressIds } from './cardPreviewFit.js';

const { stress } = config;

/** The length of the rules text a card's face prints. */
export function RulesTextLength(card)
{
    return FaceRulesText(CardFaceStage(card).innerHTML).length;
}

/** The ids of the project's shortest-text and longest-text cards. */
export function StressCardIds()
{
    const lengths = state.cards.map((card) => (
        {
            id: card.id,
            length: RulesTextLength(card),
        }
    ));
    return PickStressIds(lengths);
}
