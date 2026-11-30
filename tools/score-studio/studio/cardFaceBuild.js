// The card face Studio draws for a card, built without mounting it.
// Mounting is cardFace.js; the Card text box reads the face's words from the same build.
import { renderCard } from '../../../src/ui/components/card.js';
import { studioCardOverrides, studioRegistries } from './studioCore.js';
import { CardOwnRulesFor, ProjectEditedCard } from './cardText.js';
import { LiveCardIdFor } from './cardModel.js';
import { upgradedDefinition } from '../../../src/model/cardUpgrade.js';
import { FaceRulesText } from './faceRulesText.js';

const CARD_FACE_LEVEL = 'inspect';

// The card under its live id (so edits reach the face), projected the way the game projects it.
// It reads the card's own numbers, the same ones the amount box shows.
export function BuildCardFace(
    def,
    liveId,
    upgraded = false,
)
{
    const liveDef = studioCardOverrides.get(liveId) || def;
    const definition = liveId === def.id
        ? liveDef
        : ProjectEditedCard(liveDef);
    const faceOptions = {
        inspection: false,
        level: CARD_FACE_LEVEL,
        definition: upgraded
            ? upgradedDefinition(definition)
            : definition,
        rules: CardOwnRulesFor(def),
        showArt: true,
    };
    return renderCard(
        studioRegistries,
        {
            cardId: liveId,
        },
        faceOptions,
    );
}

/** The words the card's face prints for it, numbers filled, or '' when the face cannot draw. */
export function FaceTextFor(def, upgraded = false)
{
    try
    {
        const face = BuildCardFace(
            def,
            LiveCardIdFor(def),
            upgraded,
        );
        return face
            ? FaceRulesText(face.innerHTML)
            : '';
    }
    catch
    {
        return '';
    }
}
