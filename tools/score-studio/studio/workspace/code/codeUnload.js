// Leaving or reloading the page while a Code file has edits not applied asks the browser to
// confirm, so the edits are not lost silently. No DOM besides the event it is given.
import { AnyDirty } from './codeState.js';
import { DomEvent } from '../../kit/dom.js';

const BLOCKING_VALUE = '';

/** The beforeunload handler: asks the browser to confirm while any Code file is dirty. */
export function GuardUnappliedCode(event)
{
    if (!AnyDirty())
    {
        return false;
    }
    event.preventDefault();
    event.returnValue = BLOCKING_VALUE;
    return true;
}

/** Starts guarding the page. */
export function InstallCodeUnloadGuard()
{
    window.addEventListener(DomEvent.BeforeUnload, GuardUnappliedCode);
}
