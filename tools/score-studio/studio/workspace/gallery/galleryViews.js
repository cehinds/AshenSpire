// The gallery's three views, as pure functions over config/galleryViews.json: which view and class
// a stored display id means, and the card size a Cards view remembers. No page access.
//
// API
//   NormalizeDisplay(id)          the current mode id for any id, old or new; unknown gives the default
//   ViewOf(mode)                  "cards", "boxes" or "list"
//   ModeClassOf(mode)             the class after the as- prefix that styles the mode
//   CardSizeOf(mode)              "large", "medium" or "small" for a Cards mode, else null
//   ModeForChoice(choiceId, size) the mode a menu choice means: a view id, or a mode id itself
import rowB from '../config/rowB.json' with { type: 'json' };
import galleryViews from '../config/galleryViews.json' with { type: 'json' };

const { views, modes, cardSizes, legacyModes } = galleryViews;

function isMode(id)
{
    return Object.hasOwn(modes, id);
}

// Row B's default may still hold an old id.
function defaultMode()
{
    const stored = rowB.views.defaultDisplay;
    return isMode(stored)
        ? stored
        : legacyModes[stored];
}

/** The current mode id for any id, old or new; one that is unknown gives the default. */
export function NormalizeDisplay(id)
{
    if (isMode(id))
    {
        return id;
    }
    return legacyModes[id] ?? defaultMode();
}

/** The view a mode belongs to: cards, boxes or list. */
export function ViewOf(mode)
{
    return modes[NormalizeDisplay(mode)].view;
}

/** The class, after the as- prefix, that styles the mode. */
export function ModeClassOf(mode)
{
    return modes[NormalizeDisplay(mode)].modeClass;
}

/** The card size of a Cards mode, or null for the other views. */
export function CardSizeOf(mode)
{
    const normal = NormalizeDisplay(mode);
    return ViewOf(normal) === views.cards
        ? normal.slice(cardSizes.modePrefix.length)
        : null;
}

/** The mode a menu choice means: the Cards view takes the size it last had. */
export function ModeForChoice(choiceId, size = cardSizes.default)
{
    return choiceId === views.cards
        ? `${cardSizes.modePrefix}${size}`
        : NormalizeDisplay(choiceId);
}
