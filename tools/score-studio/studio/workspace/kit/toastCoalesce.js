// Consecutive edits to one field (same key, inside the window) update one toast, not a stack.

/**
 * Updates the toast in `stack` that carries `key` when it is younger than the window; returns
 * false when there is none to update. `settings` is the toast block of kit.json.
 */
export function UpdateCoalescedToast(
    stack,
    message,
    key,
    settings,
    now = Date.now(),
)
{
    const existing = Array.from(stack.children)
        .find(child => child.dataset[settings.coalesceKeyData] === key);
    const age = now - Number(existing?.dataset[settings.shownAtData]);
    if (!existing || age > settings.coalesceMs)
    {
        return false;
    }
    existing.firstElementChild.textContent = String(message);
    existing.dataset[settings.shownAtData] = String(now);
    existing.restartHide?.();
    return true;
}
