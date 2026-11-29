// The Score Studio toast: one short status line that hides itself.
const TOAST_ELEMENT_ID = 'studio-toast';
const HIDDEN_CLASS = 'hidden';
const TOAST_VISIBLE_MS = 2800;

let toastTimer = null;

/** Shows a message in the toast, restarting its hide timer. */
export function Toast(message)
{
    const toastElement = document.getElementById(TOAST_ELEMENT_ID);
    toastElement.textContent = message;
    toastElement.classList.remove(HIDDEN_CLASS);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() =>
    {
        toastElement.classList.add(HIDDEN_CLASS);
    }, TOAST_VISIBLE_MS);
}
