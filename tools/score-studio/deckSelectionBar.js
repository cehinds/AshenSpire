// The bar over the open deck's rows: it acts on the checked cards, and hides when none are shown.
import barTable from './deckSelectionBar.json' with { type: 'json' };
import { OpenDeckTileMenu } from './deckTileMenu.js';
import { StudioText } from './studioText.js';
import { DomEvent, DomAttr } from './studio/kit/dom.js';

const {
    actions,
    classes,
} = barTable;
const ElementTag = Object.freeze({
    div: 'div',
    button: 'button',
    span: 'span',
});
const RARITY_SUBMENU = 'rarities';

function titleCase(word)
{
    return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * ctx: document, run(actionId, argument). paint() then sets what the bar can do:
 * { count, editable, decks: [{ id, name }] }.
 */
export function CreateDeckSelectionBar(ctx)
{
    const documentRef = ctx.document;
    const element = documentRef.createElement(ElementTag.div);
    element.className = classes.bar;
    element.setAttribute(DomAttr.ariaLabel, StudioText('gallery.deckBar.label'));
    const counter = documentRef.createElement(ElementTag.span);
    counter.className = classes.count;
    const buttons = new Map();
    let latest = {
        count: 0,
        editable: false,
        decks: [],
    };
    const children = (action) =>
    {
        if (action.submenu === RARITY_SUBMENU)
        {
            return barTable.rarities.map(rarity => ({
                label: titleCase(rarity),
                run: () => ctx.run(action.id, rarity),
            }));
        }
        const rows = latest.decks.map(deck => ({
            label: deck.name,
            run: () => ctx.run(action.id, deck.id),
        }));
        return rows.length
            ? rows
            : [
                {
                    label: StudioText('gallery.deckBar.noDecks'),
                    run: () =>
                    {},
                },
            ];
    };
    for (const action of actions)
    {
        const button = documentRef.createElement(ElementTag.button);
        button.type = ElementTag.button;
        button.className = classes.button;
        button.dataset[barTable.dataAction] = action.id;
        button.textContent = StudioText(action.textKey);
        button.addEventListener(DomEvent.Click, () =>
        {
            if (!action.submenu)
            {
                ctx.run(action.id);
                return;
            }
            OpenDeckTileMenu(documentRef, button, children(action));
        });
        buttons.set(action.id, button);
    }
    element.append(counter, ...buttons.values());
    return {
        element,
        paint(next)
        {
            latest = next;
            counter.textContent = StudioText(
                'gallery.deckBar.count',
                { count: next.count },
            );
            for (const action of actions)
            {
                const button = buttons.get(action.id);
                const blocked = action.editsDeck && !next.editable;
                button.disabled = !action.always && (next.count === 0 || Boolean(blocked));
                button.hidden = Boolean(blocked) && !action.always;
            }
        },
    };
}
