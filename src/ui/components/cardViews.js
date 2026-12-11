// Card views: which parts of a card face show in each place a card is drawn.
// A screen tags the element that holds its cards (TagCardView); the rules come from
// balance.cardViews (src/model/cardViewsCss.js) and live in one style element, so a changed
// setting shows at once without redrawing a card.
import { balance } from '../../content/balance.js';
import { CardViewsCss } from '../../model/cardViewsCss.js';

/** The mounts a screen can tag: each is the `mount` of a view row in balance.cardViews. */
export const CardMounts = Object.freeze(Object.fromEntries(
    balance.cardViews.views.map((view) => [view.mount, view.mount]),
));

/** Marks `holder` as the place the named view draws its cards; returns the holder. */
export function TagCardView(holder, mount)
{
    holder?.setAttribute?.(balance.cardViews.mountAttribute, mount);
    return holder;
}

function styleElement(host)
{
    const { styleElementId, syntax } = balance.cardViews;
    const found = host.getElementById(styleElementId);
    if (found)
    {
        return found;
    }
    const created = host.createElement(syntax.styleTag);
    created.id = styleElementId;
    host.head.append(created);
    return created;
}

/** The rules for the current settings, as text. */
export function CardViewsStyleText()
{
    const sections = balance.illustratedCard?.textRules?.sections ?? [];
    return CardViewsCss(balance.cardViews, sections);
}

/** Writes the rules into the page; call at start and whenever balance.cardViews changes. */
export function ApplyCardViews()
{
    const host = globalThis.document;
    if (!host)
    {
        return;
    }
    styleElement(host).textContent = CardViewsStyleText();
}

/** Studio follows its section: the edited value replaces the shipped one until the page reloads. */
export function SetCardViewsPreview(value)
{
    if (!(value instanceof Object))
    {
        return false;
    }
    const { noteKey } = balance.cardViews.syntax;
    const settings = Object.fromEntries(
        Object.entries(value).filter(([key]) => key !== noteKey),
    );
    Object.assign(balance.cardViews, settings);
    ApplyCardViews();
    return true;
}
