// The Card text box shows one truth: the words the card face prints, numbers filled.
// Auto on, the box is those words (read-only, written from the effects); Auto off, the box is the
// designer's template and the line under it shows what the face prints from it.
// The same pair of controls serves the card's text and its upgrade's text.
import { RenderCardWording } from './cardWording.js';
import viewConfig from './cardTextView.json' with { type: 'json' };
import { FaceTextFor } from './cardFaceBuild.js';
import { StudioText } from '../studioText.js';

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

function showTextBox(textInput, generated, template)
{
    textInput.readOnly = generated.on;
    textInput.classList.toggle(viewConfig.generatedClass, generated.on);
    textInput.title = generated.on
        ? StudioText(TextKeys.generatedTip)
        : '';
    if (generated.on)
    {
        textInput.value = generated.text;
    }
    else if (document.activeElement !== textInput)
    {
        textInput.value = template;
    }
}

/** Shows a text box and its face-print line as the face currently prints the card. */
export function RenderTextBoxView(
    ids,
    printed,
    template,
)
{
    const textInput = elementFor(ids.textInput);
    const facePrint = elementFor(ids.facePrint);
    if (!textInput || !facePrint)
    {
        return;
    }
    const autoOn = Boolean(elementFor(ids.autoToggle)?.checked) && Boolean(printed);
    showTextBox(
        textInput,
        {
            on: autoOn,
            text: printed,
        },
        template,
    );
    showFacePrint(facePrint, autoOn
        ? ''
        : printed);
}

/** Shows the card's own text box and face-print line. */
export function RenderCardTextView(def)
{
    RenderCardWording(def, elementFor(viewConfig.card.facePrint));
    RenderTextBoxView(
        viewConfig.card,
        FaceTextFor(def),
        def.textTemplate || '',
    );
}

/** Shows the upgraded card's text box and face-print line. */
export function RenderUpgradeTextView(def)
{
    RenderTextBoxView(
        viewConfig.upgrade,
        FaceTextFor(def, true),
        def.upgrade?.textTemplate || '',
    );
}
