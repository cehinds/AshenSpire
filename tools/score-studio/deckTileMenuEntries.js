// The entries of a deck tile's menu, built from deckTileMenu.json for one deck.
import menuTable from './deckTileMenu.json' with { type: 'json' };
import { deckCatalogOptions } from './deckCatalog.js';
import { StudioText } from './studioText.js';

const CLASS_PREFIX = 'class:';
const TextKey = Object.freeze({
    noClass: 'gallery.deckMenu.noClass',
    noDecks: 'gallery.deckMenu.noDecks',
});

function classChildren(state, deck, handlers)
{
    const none = {
        label: StudioText(TextKey.noClass),
        checked: !deck.assignedClassId,
        run: () => handlers.assignClass(menuTable.noClassValue),
    };
    const rows = deckCatalogOptions(state)
        .filter(option => option.id.startsWith(CLASS_PREFIX))
        .map((option) =>
        {
            const classId = option.id.slice(CLASS_PREFIX.length);
            return {
                label: option.name,
                checked: classId === deck.assignedClassId,
                run: () => handlers.assignClass(classId),
            };
        });
    return [
        none,
        ...rows,
    ];
}

function deckChildren(state, deck, handlers)
{
    const rows = (state.customDecks || [])
        .filter(other => other.id !== deck.id)
        .map(other => ({
            label: other.name,
            run: () => handlers.assignList(other.id),
        }));
    return rows.length
        ? rows
        : [
            {
                label: StudioText(TextKey.noDecks),
                run: () =>
                {},
            },
        ];
}

const submenuBuilders = Object.freeze({
    classes: classChildren,
    decks: deckChildren,
});

/** The menu entries for `deck`: a built-in list only gets the items that do not edit it. */
export function DeckMenuEntries(state, deck, handlers)
{
    return menuTable.items
        .filter(item => !item.editable || !deck.readOnly)
        .map(item => ({
            label: StudioText(item.textKey),
            danger: Boolean(item.danger),
            checked: item.id === menuTable.activeItemId && Boolean(deck.isActiveDeckList),
            run: () => handlers[item.id](),
            children: item.submenu
                ? submenuBuilders[item.submenu](state, deck, handlers)
                : null,
        }));
}
