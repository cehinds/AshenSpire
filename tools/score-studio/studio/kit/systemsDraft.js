// tools/score-studio/studio/kit/systemsDraft.js — config-driven crash-safe localStorage draft
// persistence and Ctrl+Z / Ctrl+Y keyboard Undo/Redo binding for Dynamic Systems Studio tabs.
import systemsConfig from './systemsStudio.json' with { type: 'json' };

const {
    numbers: SYS_NUMS,
    flags: SYS_FLAGS,
    tokens: SYS_TOKENS,
} = systemsConfig;
const STORAGE_PREFIX = systemsConfig.draftStoragePrefix;
const UNDO_KEY = systemsConfig.shortcuts.undoKey;
const REDO_KEY = systemsConfig.shortcuts.redoKey;
const TEXT_INPUT_TAGS = new Set(systemsConfig.shortcuts.textEntryTags);
const NON_TEXT_INPUT_TYPES = new Set(systemsConfig.shortcuts.nonTextInputTypes);

function storageAvailable()
{
    try
    {
        return typeof globalThis.localStorage !== 'undefined' && globalThis.localStorage !== null;
    }
    catch
    {
        return SYS_FLAGS.no;
    }
}

/** Persist a crash-safe JSON draft snapshot under `draftKey`. */
export function SaveSystemsDraft(draftKey, payload)
{
    if (!storageAvailable() || !draftKey)
    {
        return SYS_FLAGS.no;
    }
    try
    {
        globalThis.localStorage.setItem(
            `${STORAGE_PREFIX}${draftKey}`,
            JSON.stringify({ savedAt: Date.now(), payload }),
        );
        return SYS_FLAGS.yes;
    }
    catch
    {
        return SYS_FLAGS.no;
    }
}

/** Load a previously autosaved draft (`{ savedAt, payload }`) or null. */
export function LoadSystemsDraft(draftKey)
{
    if (!storageAvailable() || !draftKey)
    {
        return null;
    }
    try
    {
        const raw = globalThis.localStorage.getItem(`${STORAGE_PREFIX}${draftKey}`);
        if (!raw)
        {
            return null;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || parsed.payload === undefined)
        {
            return null;
        }
        return parsed;
    }
    catch
    {
        return null;
    }
}

/** Clear a saved draft once changes are saved to disk or reverted. */
export function ClearSystemsDraft(draftKey)
{
    if (!storageAvailable() || !draftKey)
    {
        return;
    }
    try
    {
        globalThis.localStorage.removeItem(`${STORAGE_PREFIX}${draftKey}`);
    }
    catch
    {
        // Ignore quota/privacy-mode errors.
    }
}

function isTextEntryElement(element)
{
    if (!element)
    {
        return SYS_FLAGS.no;
    }
    if (element.isContentEditable)
    {
        return SYS_FLAGS.yes;
    }
    if (TEXT_INPUT_TAGS.has(element.tagName))
    {
        const type = String(element.type || SYS_TOKENS.empty).toLowerCase();
        return !NON_TEXT_INPUT_TYPES.has(type);
    }
    return SYS_FLAGS.no;
}

function isPanelVisible(panelId)
{
    const panel = document.getElementById(panelId);
    if (!panel || !panel.isConnected)
    {
        return SYS_FLAGS.no;
    }
    const style = globalThis.getComputedStyle?.(panel);
    const isHiddenStyle = style
        && (style.display === SYS_TOKENS.displayNone
            || style.visibility === SYS_TOKENS.visibilityHidden);
    if (isHiddenStyle)
    {
        return SYS_FLAGS.no;
    }
    const rect = panel.getBoundingClientRect?.();
    return Boolean(rect && rect.width > SYS_NUMS.zero && rect.height > SYS_NUMS.zero);
}

const boundPanels = new Set();

/**
 * Bind Ctrl+Z / Cmd+Z (Undo) and Ctrl+Y / Cmd+Shift+Z (Redo) for a Systems Studio panel.
 * Fires only while the panel is visible and focus is not inside a text-entry control.
 */
export function BindSystemsUndoShortcuts(panelId, { onUndo, onRedo })
{
    if (typeof document === 'undefined' || !panelId || boundPanels.has(panelId))
    {
        return;
    }
    boundPanels.add(panelId);
    document.addEventListener('keydown', event =>
    {
        const mod = event.ctrlKey || event.metaKey;
        if (!mod || event.altKey)
        {
            return;
        }
        const key = String(event.key || SYS_TOKENS.empty).toLowerCase();
        if (key !== UNDO_KEY && key !== REDO_KEY)
        {
            return;
        }
        if (isTextEntryElement(document.activeElement) || !isPanelVisible(panelId))
        {
            return;
        }
        const isRedo = key === REDO_KEY || (key === UNDO_KEY && event.shiftKey);
        const handled = isRedo ? onRedo?.() : onUndo?.();
        if (handled)
        {
            event.preventDefault();
            event.stopPropagation();
        }
    });
}
