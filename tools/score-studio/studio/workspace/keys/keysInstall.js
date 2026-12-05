// Installs the workspace key table: one capture listener that runs the matching action and stops
// Studio's own key handler and the area-level ones, so a key never fires twice.
import keyTable from '../config/keys.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import { IsTextEntry } from '../../shortcuts.js';
import { KeyActions } from './keysActions.js';
import {
    FindBindings,
    KeyBindings,
} from './workspaceKeys.js';

const CAPTURE = true;
const NOT_DONE = false;
let installed = false;

function isInCode(target)
{
    return Boolean(target?.closest?.(keyTable.codeViewSelector));
}

function isInExplorer(target)
{
    return Boolean(target?.closest?.(keyTable.explorerViewSelector));
}

function onKeyDown(bindings, event)
{
    if (document.querySelector(keyTable.openDialogSelector))
    {
        return;
    }
    const matches = FindBindings(
        bindings,
        event,
        IsTextEntry(event.target),
        isInCode(event.target),
        isInExplorer(event.target),
    );
    const handled = matches.find(({ binding, argument }) => KeyActions[binding.action](argument)
        !== NOT_DONE);
    if (!handled)
    {
        return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
}

/** Starts listening for the table's keys on the workspace page; safe to call twice. */
export function InstallWorkspaceKeys()
{
    if (installed)
    {
        return false;
    }
    installed = true;
    const bindings = KeyBindings();
    window.addEventListener(DomEvent.KeyDown, (event) => onKeyDown(bindings, event), CAPTURE);
    return true;
}
