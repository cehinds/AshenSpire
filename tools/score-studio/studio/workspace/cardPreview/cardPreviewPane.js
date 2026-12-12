// The Card preview pane: the chosen card drawn large in the Document area, with an optional
// second card beside it to compare. A draw changes only what changed: the toolbar, the faces and
// the size watcher are built once and kept, so an edit never throws the faces away.
import config from '../config/cardPreview.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { state } from '../../studioState.js';
import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { PaintPreviewGrid } from './snapToolbar.js';
import { FreezeFaceUnderSnapshot, SavedGameContent } from './configSnapshot.js';
import { StressCardIds } from './cardPreviewStress.js';
import { CardWidth, IsFitZoom } from './cardPreviewFit.js';
import { ApplyPreviewViewTo, MountViewSwitcher } from './cardPreviewViewSwitcher.js';
import { BuildToolbar } from './cardPreviewToolbar.js';
import { FaceSignature, ReconcileFaces, RefitFaces } from './cardPreviewFaces.js';
import {
    CompareIsOn,
    CurrentZoomId,
    PickedCardIds,
    StressIsOn,
    UnpickCard,
} from './cardPreviewSettings.js';

const { classes, text, sizing } = config;
let lastShownId = null;
let mounted = null;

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

// The selected card, then the stress cards if on, then the ones picked by hand; at most the cap.
function shownCards(main)
{
    const stressIds = StressIsOn()
        ? StressCardIds()
        : [];
    const ids = [...new Set([...stressIds, ...PickedCardIds()])].filter((id) => id !== main.id);
    return [main, ...ids.map(cardById).filter(Boolean)].slice(0, config.maxCards);
}

// A face put in is shown as the chosen view says, and fitted where it stands.
function onFacePut(face)
{
    ApplyPreviewViewTo(face);
    RefitFaces(face);
}

function plainSpec(card)
{
    const picked = PickedCardIds().includes(card.id);
    return {
        key: card.id,
        card,
        caption: card.name,
        signature: FaceSignature(card),
        onFace: onFacePut,
        onRemove: picked
            ? () =>
            {
                UnpickCard(card.id);
                DrawCardPreview();
            }
            : null,
    };
}

// The saved face is fitted under the saved content and frozen; it is rebuilt when that changes.
function comparedSpecs(card)
{
    const saved = SavedGameContent();
    return [
        {
            key: config.compare.savedKey + card.id,
            card,
            caption: StudioText(text.saved),
            signature: FaceSignature(card, JSON.stringify(saved)),
            frozen: true,
            onFace: (face) =>
            {
                ApplyPreviewViewTo(face);
                FreezeFaceUnderSnapshot(face.parentElement, saved);
            },
        },
        {
            ...plainSpec(card),
            key: config.compare.draftKey + card.id,
            caption: StudioText(text.draft),
            onRemove: null,
        },
    ];
}

function specsFor(main)
{
    if (!main)
    {
        return [];
    }
    return CompareIsOn()
        ? comparedSpecs(main)
        : shownCards(main).map(plainSpec);
}

function sameWidth(face, width)
{
    const current = parseFloat(face.style.getPropertyValue(config.faceWidthVariable));
    return Math.abs(current - width) < sizing.epsilonPx;
}

// Sizes every face: to fit the cards area, or to the zoom; a width within the epsilon of the
// one set is left alone, so a size never feeds back into the observer.
function sizeFaces(pane)
{
    const { root, cards } = pane;
    const faces = [...cards.querySelectorAll(config.selectors.face)];
    const fitMode = IsFitZoom(CurrentZoomId());
    root.classList.toggle(classes.fitMode, fitMode);
    root.classList.toggle(classes.zoomMode, !fitMode);
    const width = CardWidth(CurrentZoomId(), {
        width: cards.clientWidth,
        height: cards.clientHeight,
        count: Math.max(faces.length, 1),
    });
    const changed = faces.filter((face) => !sameWidth(face, width));
    changed.forEach((face) => face.style.setProperty(
        config.faceWidthVariable,
        `${width}${config.units.pixel}`,
    ));
    if (changed.length)
    {
        PaintPreviewGrid(root);
    }
}

// One frame later, so a size written here is never seen as a change of the box being watched.
function scheduleSizing(pane)
{
    cancelAnimationFrame(pane.frame);
    pane.frame = requestAnimationFrame(() => sizeFaces(pane));
}

function mountPane(root)
{
    const toolbar = BuildToolbar(root, () => DrawCardPreview());
    const cards = El(DomTag.Div, classes.cards);
    const pane = {
        root,
        toolbar,
        cards,
        empty: El(DomTag.Div, classes.empty, StudioText(text.empty)),
        frame: 0,
    };
    root.replaceChildren(toolbar.bar, cards);
    MountViewSwitcher(
        toolbar.viewSlot,
        () => [...cards.querySelectorAll(config.selectors.face)],
    );
    if (globalThis.ResizeObserver)
    {
        new ResizeObserver(() => scheduleSizing(pane)).observe(cards);
    }
    return pane;
}

function paneFor(root)
{
    if (!mounted || mounted.root !== root || !root.contains(mounted.cards))
    {
        mounted = mountPane(root);
    }
    return mounted;
}

function showEmpty(pane, isEmpty)
{
    if (isEmpty && !pane.empty.isConnected)
    {
        pane.cards.append(pane.empty);
    }
    if (!isEmpty)
    {
        pane.empty.remove();
    }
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
    const pane = paneFor(root);
    const main = mainCard();
    const specs = specsFor(main);
    ReconcileFaces(pane.cards, specs);
    showEmpty(pane, !specs.length);
    pane.toolbar.Update(Boolean(main) && !CompareIsOn() && shownCards(main).length < config.maxCards);
    sizeFaces(pane);
    RefitFaces(pane.cards);
}
