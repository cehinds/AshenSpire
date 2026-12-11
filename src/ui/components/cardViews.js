// Card views: which parts of a card face show in each place a card is drawn.
// A screen tags the element that holds its cards (TagCardView); the rules come from
// balance.cardViews (src/model/cardViewsCss.js) and live in one style element, so a changed
// setting shows at once without redrawing a card.
import { balance } from '../../content/balance.js';
import { CardViewsCss } from '../../model/cardViewsCss.js';

/** The mounts a screen can tag; each is the `mount` of a view row in balance.cardViews. */
export const CardMounts = Object.freeze({
    hand: 'hand',
    reward: 'reward',
    draft: 'draft',
    shop: 'shop',
    pile: 'pile',
    inspect: 'inspect',
    deckEditor: 'deckEditor',
    creation: 'creation',
    upgrade: 'upgrade',
    characterSheet: 'characterSheet',
    settingsPreview: 'settingsPreview',
    studioGallery: 'studioGallery',
    studioPreview: 'studioPreview',
    studioInspector: 'studioInspector',
    studioDeckList: 'studioDeckList',
});

/** Marks `holder` as the place the named view draws its cards; returns the holder. */
export function TagCardView(holder, mount)
{
    holder?.setAttribute?.(balance.cardViews.mountAttribute, mount);
    return holder;
}

function styleElement(id)
{
    const found = document.getElementById(id);
    if (found)
    {
        return found;
    }
    const created = document.createElement('style');
    created.id = id;
    document.head.append(created);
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
    if (typeof document === 'undefined')
    {
        return;
    }
    styleElement(balance.cardViews.styleElementId).textContent = CardViewsStyleText();
}

const NOTE_KEY = '$note';

/** Studio follows its section: the edited value replaces the shipped one until the page reloads. */
export function SetCardViewsPreview(value)
{
    if (!value || typeof value !== 'object')
    {
        return false;
    }
    const { [NOTE_KEY]: _note, ...settings } = value;
    Object.assign(balance.cardViews, settings);
    ApplyCardViews();
    return true;
}
