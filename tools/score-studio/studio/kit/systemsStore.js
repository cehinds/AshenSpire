// tools/score-studio/studio/kit/systemsStore.js — reusable Undo/Redo, crash-safe draft
// autosave/restore, baseline/revert, and keyboard shortcut controller for Systems Studio tabs.
import systemsConfig from './systemsStudio.json' with { type: 'json' };
import {
    BindSystemsUndoShortcuts,
    ClearSystemsDraft,
    LoadSystemsDraft,
    SaveSystemsDraft,
} from './systemsDraft.js';

/**
 * Creates a uniform history & draft store backed by an existing Studio tab `state` object.
 * Eliminates duplicated pushUndo / undo / redo / revert / draft-restore / Ctrl+Z boilerplate.
 */
export function CreateSystemsStore({
    draftKey,
    panelId,
    state,
    snapshot,
    restore = (targetState, data) => Object.assign(targetState, data),
    isValidDraft = () => true,
    onSync = null,
    onAfterHistory = null,
    onDraftRestored = null,
    undoLimit = systemsConfig.undoLimit,
})
{
    const cloneValue = value => structuredClone(value);

    const store = {
        markBaseline()
        {
            state.baseline = cloneValue(snapshot());
            state.undoStack = [];
            state.redoStack = [];
            state.dirty = false;
        },

        restoreSavedDraft()
        {
            const saved = LoadSystemsDraft(draftKey);
            if (saved?.payload && isValidDraft(saved.payload))
            {
                restore(state, cloneValue(saved.payload));
                state.dirty = true;
                onDraftRestored?.(saved);
                return true;
            }
            return false;
        },

        pushUndo()
        {
            state.undoStack.push(cloneValue(snapshot()));
            if (state.undoStack.length > undoLimit)
            {
                state.undoStack.shift();
            }
            state.redoStack = [];
            state.dirty = true;
            SaveSystemsDraft(draftKey, snapshot());
            onSync?.();
        },

        undo()
        {
            if (!state.undoStack.length)
            {
                return false;
            }
            state.redoStack.push(cloneValue(snapshot()));
            restore(state, state.undoStack.pop());
            state.dirty = true;
            SaveSystemsDraft(draftKey, snapshot());
            onSync?.();
            onAfterHistory?.(systemsConfig.historyActions.undo);
            return true;
        },

        redo()
        {
            if (!state.redoStack.length)
            {
                return false;
            }
            state.undoStack.push(cloneValue(snapshot()));
            restore(state, state.redoStack.pop());
            state.dirty = true;
            SaveSystemsDraft(draftKey, snapshot());
            onSync?.();
            onAfterHistory?.(systemsConfig.historyActions.redo);
            return true;
        },

        revert()
        {
            if (!state.baseline)
            {
                return false;
            }
            restore(state, cloneValue(state.baseline));
            state.undoStack = [];
            state.redoStack = [];
            state.dirty = false;
            ClearSystemsDraft(draftKey);
            onSync?.();
            onAfterHistory?.(systemsConfig.historyActions.revert);
            return true;
        },

        markSaved()
        {
            state.baseline = cloneValue(snapshot());
            state.dirty = false;
            ClearSystemsDraft(draftKey);
            onSync?.();
        },

        clearDraft()
        {
            ClearSystemsDraft(draftKey);
        },

        bindShortcuts()
        {
            if (panelId)
            {
                BindSystemsUndoShortcuts(panelId, {
                    onUndo: () => store.undo(),
                    onRedo: () => store.redo(),
                });
            }
        },
    };

    return store;
}
