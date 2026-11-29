// src/ui/components/cardOptionGrid.js — card choices as a grid of uniform tiles.
//
// One look for every picker whose options are cards (the reaction picker, the discard and
// card-pile choosers, a card's stance choice): a tile per option holding the card name, a
// one-line effect ("Def 7 · Return 4") and small cost chips. Every tile is the same size.
// A number the live preview raised wears `.val.up` (green), a lowered one `.val.down`
// (red); both come from the card-face classes, so the colourblind-safe tokens apply. The
// direction is also exposed as `data-dir`. Tiles are buttons: Tab and the arrow keys move
// between them, Enter and Space pick.

import { el, optionGrid } from '../kit/index.js';
import { t } from '../strings.js';

const ARROWS = {
    ArrowRight: 1,
    ArrowDown: 1,
    ArrowLeft: -1,
    ArrowUp: -1,
};
const CLASSES = {
    effect: 'co-effect',
    effectHtml: 'co-effect co-effect-html',
    effectText: 'co-effect co-effect-text',
    separator: 'co-sep',
    part: 'co-part',
    value: 'val',
    arrow: 'co-arrow',
    screenReader: 'co-sr',
    costs: 'co-costs',
    chip: 'co-chip',
    tile: 'card-option',
    name: 'co-name',
    grid: 'card-option-grid',
    order: 'co-order',
};
const TILE_SELECTOR = `.${CLASSES.tile}`;
const ORDER_SELECTOR = `.${CLASSES.order}`;
const DEFAULT_ID_ATTRIBUTE = 'data-card-option';
const DIRECTION_ATTRIBUTE = 'data-dir';
const NO_DIRECTION = 'none';
const DIRECTION_UP = 'up';
const ARROW_UP_TEXT = '\u25b2';
const ARROW_DOWN_TEXT = '\u25bc';
const PART_SEPARATOR_TEXT = ' · ';
const DIRECTION_TEXT_PREFIX = 'cardOption.dir.';
const GRID_ROLE = 'group';
const TRUE_TEXT = 'true';

function valueClass(direction)
{
    return direction
        ? `${CLASSES.value} ${direction}`
        : CLASSES.value;
}

// Direction is not colour alone: a visible arrow, and the words for a screen reader.
function directionNodes(direction)
{
    const arrowText = direction === DIRECTION_UP
        ? ARROW_UP_TEXT
        : ARROW_DOWN_TEXT;
    const arrow = el(
        'span',
        {
            class: CLASSES.arrow,
            'aria-hidden': TRUE_TEXT,
            text: arrowText,
        },
    );
    const spoken = ` ${t(`${DIRECTION_TEXT_PREFIX}${direction}`)}`;
    return [
        arrow,
        el('span', { class: CLASSES.screenReader, text: spoken }),
    ];
}

function effectPart(part)
{
    const partNode = el('span', {
        class: CLASSES.part,
        [DIRECTION_ATTRIBUTE]: part.dir || NO_DIRECTION,
    });
    if (part.before)
    {
        partNode.append(el('span', { text: part.before }));
    }
    partNode.append(el('span', { class: valueClass(part.dir), text: String(part.value) }));
    if (part.dir)
    {
        for (const directionNode of directionNodes(part.dir))
        {
            partNode.append(directionNode);
        }
    }
    if (part.after)
    {
        partNode.append(el('span', { text: part.after }));
    }
    return partNode;
}

function costChips(summary)
{
    if (!(summary.costs || []).length)
    {
        return null;
    }
    return el(
        'span',
        { class: CLASSES.costs },
        summary.costs.map((cost) => el('span', { class: CLASSES.chip, text: String(cost) })),
    );
}

function tileClass(summary)
{
    return summary.className
        ? `${CLASSES.tile} ${summary.className}`
        : CLASSES.tile;
}

function buildTile(summary, {
    onSelect,
    selectedId,
    idAttr,
    disabledIds,
})
{
    const isDisabled = Boolean(disabledIds?.has?.(summary.id) || summary.disabled);
    const costs = costChips(summary);
    const tile = el(
        'button',
        {
            type: 'button',
            class: tileClass(summary),
            [idAttr]: summary.id,
            'data-focusable': TRUE_TEXT,
            'aria-pressed': String(summary.id === selectedId),
            ...(summary.attrs || {}),
        },
        [
            el('span', { class: CLASSES.name, text: summary.name }),
            EffectLine(summary),
            costs,
        ],
    );
    if (isDisabled)
    {
        tile.disabled = true;
        tile.setAttribute('aria-disabled', TRUE_TEXT);
    }
    tile.addEventListener('click', () =>
    {
        if (!tile.disabled)
        {
            onSelect?.(summary.id, tile);
        }
    });
    return tile;
}

function moveFocus(tiles, event)
{
    const step = ARROWS[event.key];
    if (!step)
    {
        return;
    }
    const liveTiles = tiles.filter((tile) => !tile.disabled);
    const focusedTile = event.target?.closest?.(TILE_SELECTOR) ?? event.target;
    const focusedIndex = liveTiles.indexOf(focusedTile);
    if (focusedIndex < 0)
    {
        return;
    }
    event.preventDefault?.();
    const nextIndex = (focusedIndex + step + liveTiles.length) % liveTiles.length;
    liveTiles[nextIndex].focus?.({ preventScroll: true });
}

export function EffectLine(summary)
{
    if (summary.html)
    {
        return el('span', { class: CLASSES.effectHtml, html: summary.html });
    }
    const line = summary.line || [];
    if (!line.length)
    {
        return el('span', { class: CLASSES.effectText, text: summary.text || '' });
    }
    const effectNode = el('span', { class: CLASSES.effect });
    line.forEach((part, index) =>
    {
        if (index)
        {
            effectNode.append(el('span', { class: CLASSES.separator, text: PART_SEPARATOR_TEXT }));
        }
        effectNode.append(effectPart(part));
    });
    return effectNode;
}

/**
 * CardOptionGrid(summaries, { onSelect, selectedId, idAttr, disabledIds }) -> the grid element.
 * `summaries` are summarizeCardOption results: { id, name, line, costs, text? }. `idAttr` is the
 * data attribute that carries each tile's id (the caller's hook, e.g. data-reaction-option).
 */
export function CardOptionGrid(
    summaries,
    {
        onSelect = null,
        selectedId = null,
        idAttr = DEFAULT_ID_ATTRIBUTE,
        disabledIds = null,
    } = {},
)
{
    const tileOptions = {
        onSelect,
        selectedId,
        idAttr,
        disabledIds,
    };
    const tiles = summaries.map((summary) => buildTile(summary, tileOptions));
    const grid = optionGrid(tiles, { class: CLASSES.grid, role: GRID_ROLE });
    grid.addEventListener('keydown', (event) => moveFocus(tiles, event));
    return grid;
}

/**
 * MarkCardOptions(grid, idAttr, ids, { ordered }) -> sets aria-pressed for every tile whose id is
 * in `ids` (an array, in pick order). Ordered choices also show the pick position on the tile.
 */
export function MarkCardOptions(
    grid,
    idAttr,
    ids,
    { ordered = false } = {},
)
{
    for (const tile of grid.querySelectorAll(`[${idAttr}]`))
    {
        const position = ids.indexOf(tile.getAttribute(idAttr));
        const isPicked = position >= 0;
        tile.setAttribute('aria-pressed', String(isPicked));
        tile.querySelector?.(ORDER_SELECTOR)?.remove?.();
        if (ordered && isPicked)
        {
            const orderBadge = el('span', { class: CLASSES.order, text: String(position + 1) });
            tile.insertBefore?.(orderBadge, tile.firstChild);
        }
    }
}
