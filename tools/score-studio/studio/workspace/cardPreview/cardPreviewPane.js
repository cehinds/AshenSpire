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
import { LayersList } from './layersList.js';
import { CardPreviewZoom } from '../settings/layoutDefaults.js';
import { FreezeFaceUnderSnapshot, SavedGameContent } from './configSnapshot.js';
import { StressCardIds } from './cardPreviewStress.js';
import { CardWidth, IsFitZoom, ZoomOption } from './cardPreviewFit.js';
import { MountViewSwitcher } from './cardPreviewViewSwitcher.js';

const { classes, text, zoom, stress, compare } = config;
const extraIds = [];
let lastShownId = null;
let fitObserver = null;
let zoomId = null;

function storage()
{
    return globalThis.localStorage;
}

// The last choice wins; else the default layout's.
function currentZoom()
{
    zoomId ??= storage()?.getItem(zoom.storageKey) ?? CardPreviewZoom();
    return ZoomOption(zoomId).id;
}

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

function faceSlot(card, removable, caption = card.name)
{
    const slot = El(DomTag.Div, classes.slot);
    slot.append(El(DomTag.Div, classes.title, caption));
    const face = El(DomTag.Div, classes.face);
    face.dataset[config.faceKeyDataset] = config.faceKeyPrefix + card.id;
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

function stressIsOn()
{
    return storage()?.getItem(stress.storageKey) === stress.on;
}

function compareIsOn()
{
    return storage()?.getItem(compare.storageKey) === compare.on;
}

function compareToggle()
{
    const label = El(DomTag.Label, classes.stressToggle, StudioText(text.compare));
    label.title = StudioText(text.compareTip);
    const box = El(DomTag.Input);
    box.type = InputType.checkbox;
    box.checked = compareIsOn();
    box.addEventListener(DomEvent.Change, () =>
    {
        storage()?.setItem(compare.storageKey, box.checked ? compare.on : String());
        DrawCardPreview();
    });
    label.prepend(box);
    return label;
}

// The card as last saved, then with the draft: the same card drawn under two contents.
function comparedSlots(card)
{
    return [
        faceSlot(card, false, StudioText(text.saved)),
        faceSlot(card, false, StudioText(text.draft)),
    ];
}

// The saved slot is fitted under the saved content once the slots are in the page.
function freezeSavedSlot(cards)
{
    const [savedSlot] = cards.children;
    FreezeFaceUnderSnapshot(savedSlot, SavedGameContent());
}

function stressToggle()
{
    const label = El(DomTag.Label, classes.stressToggle, StudioText(text.stress));
    label.title = StudioText(text.stressTip);
    const box = El(DomTag.Input);
    box.type = InputType.checkbox;
    box.checked = stressIsOn();
    box.addEventListener(DomEvent.Change, () =>
    {
        storage()?.setItem(stress.storageKey, box.checked ? stress.on : String());
        DrawCardPreview();
    });
    label.prepend(box);
    return label;
}

// The selected card, then the stress cards if on, then the ones picked by hand; at most the cap.
function shownCards(main)
{
    const stressIds = stressIsOn() ? StressCardIds() : [];
    const ids = [...new Set([...stressIds, ...extraIds])].filter((id) => id !== main.id);
    return [main, ...ids.map(cardById).filter(Boolean)].slice(0, config.maxCards);
}

function zoomPicker()
{
    const picker = El(DomTag.Select, classes.zoom);
    picker.title = StudioText(text.zoomTip);
    zoom.options.forEach((entry) =>
    {
        const node = option(StudioText(entry.labelKey), entry.id);
        node.selected = entry.id === currentZoom();
        picker.append(node);
    });
    picker.addEventListener(DomEvent.Change, () =>
    {
        zoomId = picker.value;
        storage()?.setItem(zoom.storageKey, zoomId);
        DrawCardPreview();
    });
    return picker;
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

// Sizes every face: to fit the cards area, or to the zoom; scroll shows only when zoomed.
function sizeFaces(root, cards)
{
    const faces = [...cards.querySelectorAll(config.selectors.face)];
    const fitMode = IsFitZoom(currentZoom());
    root.classList.toggle(classes.fitMode, fitMode);
    root.classList.toggle(classes.zoomMode, !fitMode);
    const width = CardWidth(currentZoom(), {
        width: cards.clientWidth,
        height: cards.clientHeight,
        count: Math.max(faces.length, 1),
    });
    faces.forEach((face) => face.style.setProperty(config.faceWidthVariable, `${width}${config.units.pixel}`));
    PaintPreviewGrid(root);
}

function watchFit(root, cards)
{
    fitObserver?.disconnect();
    fitObserver = globalThis.ResizeObserver
        ? new ResizeObserver(() => sizeFaces(root, cards))
        : null;
    fitObserver?.observe(cards);
    sizeFaces(root, cards);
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
        const slots = compareIsOn()
            ? comparedSlots(main)
            : shownCards(main).map((card) => faceSlot(card, extraIds.includes(card.id)));
        cards.append(...slots);
    }
    else
    {
        cards.append(El(DomTag.Div, classes.empty, StudioText(text.empty)));
    }
    const bar = El(DomTag.Div, classes.bar);
    const viewSlot = El(DomTag.Div, classes.viewSlot);
    bar.append(viewSlot, compareToggle(), stressToggle(), SnapToolbar(root), zoomPicker());
    if (main && !compareIsOn() && shownCards(main).length < config.maxCards)
    {
        bar.append(addPicker());
    }
    root.replaceChildren(bar, LayersList(), cards);
    MountViewSwitcher(viewSlot, () => [...cards.querySelectorAll(config.selectors.face)]);
    watchFit(root, cards);
    if (main && compareIsOn())
    {
        freezeSavedSlot(cards);
    }
}
