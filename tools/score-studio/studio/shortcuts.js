// Score Studio's keyboard shortcuts, from shortcuts.json: Escape, Save, Undo and Redo.
// Wire() adds the one document keydown listener that runs them.
import shortcutTable from './shortcuts.json' with { type: 'json' };
import {
    AnyMenuOpen,
    CloseMenus,
} from './menus.js';
import { SaveStudioFiles } from './menuBuilder.js';
import { SaveSelectedCardAs } from './paneActionHandlers.js';
import { SaveShownContentEditor } from '../contentEditor/contentEditor.js';
import {
    CloseInspectorSheet,
    IsInspectorSheetOpen,
} from './inspectorSheet.js';
import { DomEvent } from './kit/dom.js';
import { HandleDockLayoutShortcut } from './dock/dockShortcuts.js';
import { ApplyDockLayoutNumber } from './dock/dockWorkspace.js';

const escapeShortcut = shortcutTable.escape;
const textEntryInputTypes = new Set(shortcutTable.textEntryInputTypes);

const ChordActions = Object.freeze({
    save: chord =>
    {
        if (SaveShownContentEditor(document.getElementById(chord.contentPanelId)))
        {
            return;
        }
        SaveStudioFiles();
    },
    saveAs: () => SaveSelectedCardAs(),
    click: chord => document.getElementById(chord.clickId).click(),
});

function onEscape()
{
    if (AnyMenuOpen())
    {
        CloseMenus();
        return;
    }
    if (IsInspectorSheetOpen() && !document.querySelector(escapeShortcut.openDialogSelector))
    {
        CloseInspectorSheet();
    }
}

// A chord's shift or alt, when given, must match; when left out, either state matches.
function modifierMatches(expected, pressed)
{
    return expected === undefined || expected === pressed;
}

function chordFor(event)
{
    const key = event.key.toLowerCase();
    return shortcutTable.chords.find(chord => chord.key === key
        && modifierMatches(chord.shift, event.shiftKey)
        && modifierMatches(chord.alt, event.altKey));
}

function onKeydown(event)
{
    if (event.key === escapeShortcut.key)
    {
        onEscape();
        return;
    }
    if (!event.ctrlKey && !event.metaKey)
    {
        return;
    }
    const layoutShortcut = {
        isTextEntry: IsTextEntry,
        apply: ApplyDockLayoutNumber,
    };
    if (HandleDockLayoutShortcut(event, layoutShortcut))
    {
        return;
    }
    const chord = chordFor(event);
    if (!chord || (!chord.inTextEntry && IsTextEntry(event.target)))
    {
        return;
    }
    event.preventDefault();
    ChordActions[chord.action](chord);
}

/** Fields where the browser's own undo applies to typing; checkboxes and selects are not. */
export function IsTextEntry(target)
{
    if (target instanceof HTMLTextAreaElement)
    {
        return true;
    }
    if (target instanceof HTMLInputElement)
    {
        return textEntryInputTypes.has(target.type);
    }
    return Boolean(target?.isContentEditable);
}

/** Adds the document keydown listener that runs every shortcut. */
export function Wire()
{
    document.addEventListener(DomEvent.KeyDown, onKeydown);
}
