// tools/score-studio/studio/kit/systemsStore.js — reusable Undo/Redo, crash-safe draft
// autosave/restore, baseline/revert, and keyboard shortcut controller for Systems Studio tabs.
import systemsConfig from './systemsStudio.json' with { type: 'json' };
import {
    BindSystemsUndoShortcuts,
    ClearSystemsDraft,
    LoadSystemsDraft,
    SaveSystemsDraft,
} from './systemsDraft.js';

const {
    flags: SYS_FLAGS,
} = systemsConfig;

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
    isValidDraft = () => SYS_FLAGS.yes,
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
            state.dirty = SYS_FLAGS.no;
        },

        restoreSavedDraft()
        {
            const saved = LoadSystemsDraft(draftKey);
            if (saved?.payload && isValidDraft(saved.payload))
            {
                restore(state, cloneValue(saved.payload));
                state.dirty = SYS_FLAGS.yes;
                onDraftRestored?.(saved);
                return SYS_FLAGS.yes;
            }
            return SYS_FLAGS.no;
        },

        pushUndo()
        {
            state.undoStack.push(cloneValue(snapshot()));
            if (state.undoStack.length > undoLimit)
            {
                state.undoStack.shift();
            }
            state.redoStack = [];
            state.dirty = SYS_FLAGS.yes;
            SaveSystemsDraft(draftKey, snapshot());
            onSync?.();
        },

        undo()
        {
            if (!state.undoStack.length)
            {
                return SYS_FLAGS.no;
            }
            state.redoStack.push(cloneValue(snapshot()));
            restore(state, state.undoStack.pop());
            state.dirty = SYS_FLAGS.yes;
            SaveSystemsDraft(draftKey, snapshot());
            onSync?.();
            onAfterHistory?.(systemsConfig.historyActions.undo);
            return SYS_FLAGS.yes;
        },

        redo()
        {
            if (!state.redoStack.length)
            {
                return SYS_FLAGS.no;
            }
            state.undoStack.push(cloneValue(snapshot()));
            restore(state, state.redoStack.pop());
            state.dirty = SYS_FLAGS.yes;
            SaveSystemsDraft(draftKey, snapshot());
            onSync?.();
            onAfterHistory?.(systemsConfig.historyActions.redo);
            return SYS_FLAGS.yes;
        },

        revert()
        {
            if (!state.baseline)
            {
                return SYS_FLAGS.no;
            }
            restore(state, cloneValue(state.baseline));
            state.undoStack = [];
            state.redoStack = [];
            state.dirty = SYS_FLAGS.no;
            ClearSystemsDraft(draftKey);
            onSync?.();
            onAfterHistory?.(systemsConfig.historyActions.revert);
            return SYS_FLAGS.yes;
        },

        markSaved()
        {
            state.baseline = cloneValue(snapshot());
            state.dirty = SYS_FLAGS.no;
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
