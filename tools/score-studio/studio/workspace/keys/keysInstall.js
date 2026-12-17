// Installs the workspace key table: one capture listener that runs the matching action and stops
// Studio's own key handler and the area-level ones, so a key never fires twice.
import { ActiveBindings } from './preferences.js';
import quick from '../quickControls/config.json' with { type: 'json' };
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

function onKeyDown(defaults, event)
{
    if (event.target?.closest?.(quick.selectors.local)
        || document.querySelector(keyTable.openDialogSelector))
    {
        return;
    }
    const bindings = ActiveBindings();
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
        // A reassigned chord must not fall through to the old document shortcuts.
        if (matches.length || !FindBindings(
            defaults,
            event,
            IsTextEntry(event.target),
            isInCode(event.target),
            isInExplorer(event.target),
        ).length)
        {
            return;
        }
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
