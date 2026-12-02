import config from './toast.json' with { type: 'json' };

let toastTimer = null;

/** Show an explicit outcome; callers that omit it keep the neutral status. */
export function Toast(message, outcome = config.neutral)
{
    const element = document.getElementById(config.id);
    if (!element)
    {
        return;
    }
    const kind = config.outcomes[outcome] ? outcome : config.neutral;
    const presentation = config.outcomes[kind];
    element.textContent = message;
    element.dataset.outcome = kind;
    element.style.background = presentation.background || '';
    element.style.color = presentation.foreground || '';
    element.style.borderColor = presentation.border || '';
    element.setAttribute('role', presentation.role);
    element.setAttribute('aria-live', presentation.live);
    element.classList.remove(config.hiddenClass);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() =>
    {
        element.classList.add(config.hiddenClass);
    }, config.visibleMs);
}
