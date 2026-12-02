// The card face Studio draws for a card, built without mounting it.
// Mounting is cardFace.js; the Card text box reads the face's words from the same build.
import { renderCard } from '../../../src/ui/components/card.js';
import { studioCardOverrides, studioRegistries } from './studioCore.js';
import { CardOwnRulesFor, ProjectEditedCard } from './cardText.js';
import { LiveCardIdFor } from './cardModel.js';
import { upgradedDefinition } from '../../../src/model/cardUpgrade.js';
import { state } from './studioState.js';
import { FaceRulesText } from './faceRulesText.js';
import { PreviewComponent } from './designComponentPreview.js';

export const faceRegistries = {
    ...studioRegistries,
    get balance() { return studioRegistries.balance; },
    get cardArtLayers() { return state.artLayers; },
};

const CARD_FACE_LEVEL = 'inspect';

// The upgraded card is projected like the edited one, so its own SP and MP reach the face costs
// instead of the base card's stamped resourceCosts.
function upgradedFaceDefinition(def, liveId, liveDef)
{
    const base = studioCardOverrides.get(def.id) || def;
    return liveId === def.id
        ? upgradedDefinition(liveDef)
        : ProjectEditedCard(upgradedDefinition(base));
}

/** The definition the card face is drawn from: the live card, or the card upgraded. */
export function FaceDefinition(
    def,
    liveId,
    upgraded = false,
)
{
    const liveDef = studioCardOverrides.get(liveId) || def;
    if (upgraded)
    {
        return upgradedFaceDefinition(def, liveId, liveDef);
    }
    return liveId === def.id
        ? liveDef
        : ProjectEditedCard(liveDef);
}

// The card under its live id (so edits reach the face), projected the way the game projects it.
// It reads the card's own numbers, the same ones the amount box shows.
export function BuildCardFace(
    def,
    liveId,
    upgraded = false,
    inspector = false,
)
{
    const preview = PreviewComponent(
        faceRegistries,
        FaceDefinition(def, liveId, upgraded),
        def.id,
        inspector,
    );
    const faceOptions = {
        inspection: false,
        level: CARD_FACE_LEVEL,
        definition: preview.definition,
        rules: CardOwnRulesFor(def),
        showArt: true,
    };
    return renderCard(
        preview.registries,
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
