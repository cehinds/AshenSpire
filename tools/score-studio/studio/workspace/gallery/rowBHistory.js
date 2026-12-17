// Row B's Undo and Redo as unified split buttons: the icon steps once, the compact arrow beside
// it opens recent steps by name (or an empty-state notice) plus a shortcut to the History pane.
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowBConfig.js';
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { BuildTimeline } from '../../history/historyTimeline.js';
import { EntryLabel } from '../../history/historyList.js';
import { HistorySnapshots, StepHistory } from '../../history.js';
import { RevealPane } from '../hosted/revealPane.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { HistoryMenuSteps } from './rowBHistorySteps.js';
import {
    HistoryAvailable,
    RedoChange,
    RedrawGalleryGrids,
    UndoChange,
} from './rowBStudio.js';
import { BuildReloadButton } from '../../galleryReload.js';

const { history, ids } = rowB;
const { classes, glyphs, keys, directions } = history;
const FIRST_STEP_NUMBER = 1;
const { menu } = kit;
const buttons = {};

function buildButton(className, glyph, tipKey)
{
    const button = El(DomTag.Button, className, glyph);
    button.title = StudioText(tipKey);
    button.addEventListener(DomEvent.MouseDown, event => event.preventDefault());
    return button;
}

function emptyRow(direction)
{
    const labelKey = direction === directions.undo ? keys.noUndo : keys.noRedo;
    const reasonKey = direction === directions.undo ? keys.noUndoReason : keys.noRedoReason;
    return {
        label: StudioText(labelKey),
        unavailable: StudioText(reasonKey),
    };
}

/** Builds the dropdown menu entries for undo or redo, always including the History pane link. */
export function HistoryDropdownItems(direction)
{
    const entries = BuildTimeline(HistorySnapshots());
    const rows = HistoryMenuSteps(entries, history.menuStepCap)[direction];
    const items = rows.length
        ? rows.map((row, index) => ({
            label: EntryLabel(entries[row.labelIndex], StudioText),
            hint: String(index + FIRST_STEP_NUMBER),
            run: () => StepHistory(row.steps),
        }))
        : [emptyRow(direction)];
    items.push(menu.separatorEntry, {
        label: StudioText(keys.openHistory),
        tip: StudioText(keys.openHistoryTip),
        run: () => RevealPane(history.paneId),
    });
    return items;
}

function buildPair(direction, glyph, tipKey, menuTipKey, onStep)
{
    const split = El(DomTag.Span, classes.split);
    const button = buildButton(classes.button, glyph, tipKey);
    button.addEventListener(DomEvent.Click, onStep);
    const caret = buildButton(classes.caret, rowB.glyphs.caret, menuTipKey);
    BindMenu(caret, () => HistoryDropdownItems(direction));
    split.append(button, caret);
    buttons[direction] = {
        split,
        button,
        caret,
    };
    return split;
}

/** Replaces the two plain buttons in the History toolbar with two unified split buttons. */
export function InstallHistoryButtons()
{
    const host = document.getElementById(ids.history);
    host.replaceChildren(
        buildPair(directions.undo, glyphs.undo, keys.undoTip, keys.undoMenuTip, UndoChange),
        buildPair(directions.redo, glyphs.redo, keys.redoTip, keys.redoMenuTip, RedoChange),
        BuildReloadButton(RedrawGalleryGrids, () => document.querySelector(history.reloadPaneSelector)),
    );
}

/** Enables each icon only when Studio has a step; keeps its menu arrow openable for options. */
export function PaintHistoryButtons()
{
    const available = HistoryAvailable();
    Object.entries(buttons).forEach(([direction, pair]) =>
    {
        const hasSteps = Boolean(available[direction]);
        pair.button.disabled = !hasSteps;
        pair.caret.disabled = false;
        pair.split.classList.toggle(classes.empty, !hasSteps);
    });
}
