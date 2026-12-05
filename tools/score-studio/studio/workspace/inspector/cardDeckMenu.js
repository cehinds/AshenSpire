// The card menu's Add to deck, Remove from deck and Apply template. Each opens a pick menu, the
// mockup's add-to-list menu, and runs Studio's own pane action on the row picked.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { LivePaneFacts, RunPaneAction } from '../../paneActionHandlers.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ShowMenu } from '../kit/menu.js';
import { WithCardSelected } from './cardFieldEdits.js';

const { deckMenu } = inspector.menu;
const NO_TEXT = '';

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
        rows = LivePaneFacts()[direction.rowsFact];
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
        label: StudioText(direction.noneKey),
    };
}

function pickEntries(card, direction)
{
    const rows = rowsOf(card, direction);
    const entries = rows.length
        ? rows.map((row) => entryOf(card, direction, row))
        : [noneEntry(direction)];
    const head = { head: StudioText(direction.headKey) };
    return [head, ...entries];
}

function openPickMenu(card, direction, anchor)
{
    ShowMenu(
        anchor,
        pickEntries(card, direction),
        true,
    );
}

function directionNamed(name)
{
    return {
        name,
        ...deckMenu.directions[name],
    };
}

/** The entries (heading first) of the pick menu named in deckMenu.directions. */
export function PickMenuEntries(card, name)
{
    return pickEntries(card, directionNamed(name));
}

/** The function that opens the deck menu for a Studio card action, or null for any other. */
export function DeckMenuRunner(card, action, anchor)
{
    const direction = directionOf(action);
    return direction
        ? () => openPickMenu(card, direction, anchor)
        : null;
}

/** The card menu item that opens the pick menu named in deckMenu.directions. */
export function PickMenuItem(card, name, anchor)
{
    const direction = directionNamed(name);
    return {
        icon: direction.icon,
        label: StudioText(direction.labelKey),
        run: () => openPickMenu(card, direction, anchor),
    };
}

/** The pick menus that are not Studio card actions: each name with the label it goes after. */
export function ExtraPickMenus()
{
    return Object.entries(deckMenu.directions)
        .filter(([, direction]) => direction.after)
        .map(([name, direction]) => ({
            name,
            after: StudioText(direction.after),
        }));
}
