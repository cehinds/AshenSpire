// Row B's Undo and Redo as split buttons: the button steps once, the arrow beside it lists the
// recent steps by name and a pick runs that many in one go (Studio's own history).
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { BuildTimeline } from '../../history/historyTimeline.js';
import { EntryLabel } from '../../history/historyList.js';
import { HistorySnapshots, StepHistory } from '../../history.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { HistoryMenuSteps } from './rowBHistorySteps.js';
import { HistoryAvailable, RedoChange, UndoChange } from './rowBStudio.js';

const { history, ids } = rowB;
const { classes, glyphs, keys, directions } = history;
const FIRST_STEP_NUMBER = 1;
const { tags } = kit;
const buttons = {};

function buildButton(className, glyph, tipKey)
{
    const button = El(tags.button, className, glyph);
    button.title = StudioText(tipKey);
    button.addEventListener(rowB.events.mouseDown, event => event.preventDefault());
    return button;
}

function menuItems(direction)
{
    const entries = BuildTimeline(HistorySnapshots());
    const rows = HistoryMenuSteps(entries, history.menuStepCap)[direction];
    return rows.map((row, index) => ({
        label: EntryLabel(entries[row.labelIndex], StudioText),
        hint: String(index + FIRST_STEP_NUMBER),
        run: () => StepHistory(row.steps),
    }));
}

function buildPair(direction, glyph, tipKey, menuTipKey, onStep)
{
    const button = buildButton(classes.button, glyph, tipKey);
    button.addEventListener(DomEvent.Click, onStep);
    const caret = buildButton(classes.caret, rowB.glyphs.caret, menuTipKey);
    BindMenu(caret, () => menuItems(direction), false);
    buttons[direction] = {
        button,
        caret,
    };
    return [button, caret];
}

/** Replaces the two plain buttons in the History toolbar with the two split buttons. */
export function InstallHistoryButtons()
{
    const host = document.getElementById(ids.history);
    host.replaceChildren(
        ...buildPair(directions.undo, glyphs.undo, keys.undoTip, keys.undoMenuTip, UndoChange),
        ...buildPair(directions.redo, glyphs.redo, keys.redoTip, keys.redoMenuTip, RedoChange),
    );
}

/** Enables each button and its arrow only when Studio has something to undo or redo. */
export function PaintHistoryButtons()
{
    const available = HistoryAvailable();
    Object.entries(buttons).forEach(([direction, pair]) =>
    {
        pair.button.disabled = !available[direction];
        pair.caret.disabled = !available[direction];
    });
}
