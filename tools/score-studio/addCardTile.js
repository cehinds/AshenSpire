import { StudioText } from './studioText.js';
import {
    DomTag,
    DomEvent,
    InputType,
    DomAttr,
} from './studio/kit/dom.js';

const AddCardClass = Object.freeze(
    {
        Tile: 'studio-add-card-tile gal-tile gal-new',
        Button: 'studio-add-card-button ctl gal-new-button',
        Plus: 'studio-add-card-plus',
    },
);
const CARD_TILE_SELECTOR = '.studio-card-tile[data-card-id]';

// The add cell is an action, never a selectable or exportable card definition.
export function createAddCardTile({ onAdd, document: doc = document } = {})
{
    const tile = doc.createElement(DomTag.Div);
    tile.className = AddCardClass.Tile;
    const button = doc.createElement(DomTag.Button);
    button.type = InputType.button;
    button.className = AddCardClass.Button;
    button.setAttribute(DomAttr.ariaLabel, StudioText('editorDock.addCard.label'));
    const plus = doc.createElement(DomTag.Span);
    plus.className = AddCardClass.Plus;
    plus.textContent = StudioText('editorDock.addCard.plus');
    plus.setAttribute(DomAttr.ariaHidden, String(true));
    const text = doc.createElement(DomTag.Span);
    text.textContent = StudioText('editorDock.addCard.label');
    button.append(plus, text);
    button.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        onAdd?.();
    });
    tile.append(button);
    return tile;
}

/** Capture real card positions before a gallery render; the Add cell is excluded. */
export function CaptureCardTilePositions(grid)
{
    return new Map([...grid.querySelectorAll(CARD_TILE_SELECTOR)].map(tile =>
    {
        const box = tile.getBoundingClientRect();
        return [tile.dataset.cardId, { left: box.left, top: box.top }];
    }));
}

/** FLIP the repainted cards into place and introduce the new draft in 180 ms. */
export function animateCardInsertion(
    grid,
    newId,
    {
        before = new Map(),
        reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
            || false,
    } = {},
)
{
    if (reducedMotion)
    {
        return [];
    }
    const animations = [];
    for (const tile of grid.querySelectorAll(CARD_TILE_SELECTOR))
    {
        if (typeof tile.animate !== 'function')
        {
            continue;
        }
        const box = tile.getBoundingClientRect(), old = before.get(tile.dataset.cardId);
        let frames;
        if (tile.dataset.cardId === newId)
        {
            frames = [
                { opacity: 0, transform: 'translateY(8px) scale(.98)' },
                { opacity: 1, transform: 'none' },
            ];
        }
        else if (old && (old.left !== box.left || old.top !== box.top))
        {
            frames = [
                { transform: `translate(${old.left - box.left}px, ${old.top - box.top}px)` },
                { transform: 'none' },
            ];
        }
        if (frames)
        {
            animations.push(
                tile.animate(frames, { duration: 180, easing: 'cubic-bezier(.2, 0, 0, 1)' }),
            );
        }
    }
    return animations;
}
