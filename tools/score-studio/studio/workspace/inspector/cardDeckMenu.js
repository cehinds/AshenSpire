// The card menu's Add to deck and Remove from deck. Each opens a menu of decks, the mockup's
// add-to-list menu, and runs Studio's own pane action on the deck picked.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { LivePaneFacts, RunPaneAction } from '../../paneActionHandlers.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ShowMenu } from '../kit/menu.js';
import { WithCardSelected } from './cardFieldEdits.js';

const { deckMenu } = inspector.menu;
const NONE_KEY = 'workspaceInspector.menu.deck.none';
const NO_TEXT = '';

const RowsOf = Object.freeze({
    add: (facts) => facts.decksToAdd,
    remove: (facts) => facts.decksHolding,
});

function directionOf(action)
{
    return Object.entries(deckMenu.directions)
        .map(([name, direction]) => ({ name, ...direction }))
        .find((direction) => StudioText(direction.labelKey) === action.label);
}

function rowsOf(card, direction)
{
    let rows = [];
    WithCardSelected(card.id, () =>
    {
        rows = RowsOf[direction.name](LivePaneFacts());
    });
    return rows;
}

function entryOf(card, direction, row)
{
    const run = row.disabled
        ? () => WorkspaceToast(row.hint, null)
        : () => WithCardSelected(
            card.id,
            () => RunPaneAction(direction.action, { id: row.id }),
        );
    return {
        icon: direction.icon,
        label: row.label,
        hint: row.disabled
            ? deckMenu.heldMark
            : NO_TEXT,
        tip: row.hint,
        run,
    };
}

function noneEntry(direction)
{
    return {
        icon: direction.icon,
        label: StudioText(NONE_KEY),
    };
}

function openDeckMenu(card, direction, anchor)
{
    const rows = rowsOf(card, direction);
    const entries = rows.length
        ? rows.map((row) => entryOf(card, direction, row))
        : [noneEntry(direction)];
    const head = { head: StudioText(direction.headKey) };
    ShowMenu(
        anchor,
        [head, ...entries],
        true,
    );
}

/** The function that opens the deck menu for a Studio card action, or null for any other. */
export function DeckMenuRunner(card, action, anchor)
{
    const direction = directionOf(action);
    return direction
        ? () => openDeckMenu(card, direction, anchor)
        : null;
}
