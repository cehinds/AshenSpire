// The Card text box shows one truth: the words the card face prints, numbers filled.
// Auto on, the box is those words (read-only, written from the effects); Auto off, the box is the
// designer's template and the line under it shows what the face prints from it.
import viewConfig from './cardTextView.json' with { type: 'json' };
import { FaceTextFor } from './cardFaceBuild.js';
import { StudioText } from '../studioText.js';

const Ids = viewConfig.ids;
const TextKeys = viewConfig.textKeys;

function elementFor(id)
{
    return document.getElementById(id);
}

function showFacePrint(facePrint, printed)
{
    facePrint.hidden = !printed;
    facePrint.textContent = printed
        ? StudioText(TextKeys.facePrint, { text: printed })
        : '';
}

/** Shows the card's text box and face-print line as the face currently prints the card. */
export function RenderCardTextView(def)
{
    const textInput = elementFor(Ids.textInput);
    const facePrint = elementFor(Ids.facePrint);
    if (!textInput || !facePrint)
    {
        return;
    }
    const printed = FaceTextFor(def);
    const generated = Boolean(elementFor(Ids.autoToggle)?.checked) && Boolean(printed);
    textInput.readOnly = generated;
    textInput.classList.toggle(viewConfig.generatedClass, generated);
    textInput.title = generated
        ? StudioText(TextKeys.generatedTip)
        : '';
    if (generated)
    {
        textInput.value = printed;
    }
    else if (document.activeElement !== textInput)
    {
        textInput.value = def.textTemplate || '';
    }
    showFacePrint(facePrint, generated
        ? ''
        : printed);
}
