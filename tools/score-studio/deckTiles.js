// A deck tile in the Decks pane: name, class and count, a mini SP cost curve and an Active badge.
import tileTable from './deckTiles.json' with { type: 'json' };
import { StaminaCostOf } from '../../src/model/chargedCost.js';
import { CopiesOf } from './deckCopies.js';
import { StudioText } from './studioText.js';
import { DomAttr } from './studio/kit/dom.js';

const {
    classes,
    curve,
} = tileTable;
const TextKey = Object.freeze({
    activeBadge: 'gallery.deckTile.activeBadge',
    curveTip: 'gallery.deckTile.curveTip',
    menuLabel: 'gallery.deckTile.menuLabel',
    warnTip: 'gallery.deckTile.warnTip',
});
const ElementTag = Object.freeze({
    button: 'button',
    span: 'span',
});
const PERCENT = 100;
const MENU_POPUP = 'menu';

function element(documentRef, tag, className, text = '')
{
    const node = documentRef.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

/** How many of the deck's cards sit at each SP cost, the last bucket holding the rest. */
export function DeckCostCurve(cards, deck, buckets = curve.buckets)
{
    const counts = new Array(buckets).fill(0);
    const byId = new Map((cards || []).map(card => [card.id, card]));
    for (const cardId of deck.cardIds)
    {
        const card = byId.get(cardId);
        if (!card)
        {
            continue;
        }
        const cost = Math.max(0, Math.round(Number(StaminaCostOf(card)) || 0));
        counts[Math.min(cost, buckets - 1)] += CopiesOf(deck, cardId);
    }
    return counts;
}

function renderCurve(documentRef, counts)
{
    const holder = element(documentRef, ElementTag.span, classes.curve);
    holder.title = StudioText(
        TextKey.curveTip,
        { last: counts.length - 1 },
    );
    const tallest = Math.max(1, ...counts);
    for (const count of counts)
    {
        const bar = element(documentRef, ElementTag.span, classes.bar);
        bar.style.setProperty(tileTable.barProperty, `${(count / tallest) * PERCENT}%`);
        holder.append(bar);
    }
    return holder;
}

function renderMain(documentRef, model)
{
    const main = element(documentRef, ElementTag.button, classes.main);
    main.type = ElementTag.button;
    const head = element(documentRef, ElementTag.span, classes.head);
    head.append(
        element(documentRef, ElementTag.span, classes.name, model.name),
        element(documentRef, ElementTag.span, classes.info, model.info),
    );
    const foot = element(documentRef, ElementTag.span, classes.foot);
    foot.append(renderCurve(documentRef, model.curve));
    if (model.isActive)
    {
        foot.append(
            element(documentRef, ElementTag.span, classes.badge, StudioText(TextKey.activeBadge)),
        );
    }
    if (model.warnings > 0)
    {
        const warn = element(documentRef, ElementTag.span, classes.warn, String(model.warnings));
        warn.title = StudioText(
            TextKey.warnTip,
            { count: model.warnings },
        );
        foot.append(warn);
    }
    main.append(head, foot);
    return main;
}

/** The ⋮ button that opens the tile's menu. */
export function RenderTileMenuButton(documentRef, name)
{
    const button = element(documentRef, ElementTag.button, classes.menu, tileTable.menuMark);
    button.type = ElementTag.button;
    const label = StudioText(
        TextKey.menuLabel,
        { name },
    );
    button.title = label;
    button.setAttribute(DomAttr.ariaLabel, label);
    button.setAttribute(DomAttr.ariaHasPopup, MENU_POPUP);
    return button;
}

/**
 * The tile's content: model is { name, info, curve, isActive, warnings }. The caller owns the
 * outer row, its click and its drop wiring.
 */
export function RenderDeckTileParts(documentRef, model)
{
    return renderMain(documentRef, model);
}
