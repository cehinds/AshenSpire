// Builds the dock's layout manager with Studio's own dialogs and toast, and its Layouts list.
import { ConfirmDeckChange } from '../../deckConfirm.js';
import { AskName } from '../paneNameDialog.js';
import { Toast } from '../toast.js';
import { DockLayoutManager } from './dockLayoutManager.js';
import { CreateLayoutsList } from './dockLayoutMenu.js';

/** deps: { book, getLayout(), text, onApplied() }. Returns { manager, list }. */
export function CreateLayoutManager({
    book,
    getLayout,
    text,
    onApplied,
})
{
    const manager = new DockLayoutManager({
        book,
        getLayout,
        text,
        dialogs: {
            askName: (texts, initial) => AskName(document, texts, initial),
            confirm: (texts) => ConfirmDeckChange(document, texts),
        },
        notify: (message) => Toast(message),
        onApplied,
    });
    manager.Start();
    return {
        manager,
        list: CreateLayoutsList({
            manager,
            text,
        }),
    };
}
