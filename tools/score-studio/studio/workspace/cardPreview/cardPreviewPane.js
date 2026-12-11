// The Card preview pane: the chosen card drawn large in the Document area, with an optional
// second card beside it to compare. It redraws when asked, so edits show as they are made.
import config from '../config/cardPreview.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CardFaceStage } from '../../cardGalleryTiles.js';
import { state } from '../../studioState.js';
import { DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import {
    PaintPreviewGrid,
    SnapToolbar,
} from './snapToolbar.js';

const { classes, text } = config;
const extraIds = [];
let lastShownId = null;

function cardById(id)
{
    return state.cards.find((card) => card.id === id) ?? null;
}

// The selected card wins; else the last one shown, so a section change keeps the card.
function mainCard()
{
    const chosen = cardById(state.selectedCardId) ?? cardById(lastShownId);
    lastShownId = chosen?.id ?? lastShownId;
    return chosen;
}

function faceSlot(card, removable)
{
    const slot = El(DomTag.Div, classes.slot);
    slot.append(El(DomTag.Div, classes.title, card.name));
    const face = El(DomTag.Div, classes.face);
    face.dataset[config.faceKeyDataset] = config.faceKeyPrefix + card.id;
    face.style.setProperty(config.faceWidthVariable, config.faceWidth);
    face.append(CardFaceStage(card));
    slot.append(face);
    if (removable)
    {
        const remove = El(DomTag.Button, classes.remove, StudioText(text.remove));
        remove.type = InputType.button;
        remove.addEventListener(DomEvent.Click, () =>
        {
            extraIds.splice(extraIds.indexOf(card.id), 1);
            DrawCardPreview();
        });
        slot.append(remove);
    }
    return slot;
}

function option(label, value)
{
    const node = El(DomTag.Option, undefined, label);
    node.value = value;
    return node;
}

function addPicker()
{
    const picker = El(DomTag.Select, classes.picker);
    picker.append(option(StudioText(text.add), ''));
    for (const card of state.cards)
    {
        picker.append(option(card.name, card.id));
    }
    picker.addEventListener(DomEvent.Change, () =>
    {
        if (picker.value)
        {
            extraIds.push(picker.value);
        }
        DrawCardPreview();
    });
    return picker;
}

/** Draws the preview into its panel; called again whenever the card or its rules change. */
export function DrawCardPreview()
{
    const root = globalThis.document?.getElementById(config.panelId);
    if (!root)
    {
        return;
    }
    root.classList.add(classes.root);
    const main = mainCard();
    const cards = El(DomTag.Div, classes.cards);
    if (main)
    {
        const shown = [main, ...extraIds.map(cardById).filter(Boolean)];
        shown.forEach((card, index) => cards.append(faceSlot(card, index > 0)));
    }
    else
    {
        cards.append(El(DomTag.Div, classes.empty, StudioText(text.empty)));
    }
    const bar = El(DomTag.Div, classes.bar);
    bar.append(SnapToolbar(root));
    if (main && extraIds.length + 1 < config.maxCards)
    {
        bar.append(addPicker());
    }
    root.replaceChildren(bar, cards);
    PaintPreviewGrid(root);
}
