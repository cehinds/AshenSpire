const SHOWN_PANEL_CLASS = 'is-active';
const RULES_HOST = '[data-customization-view="rules"]';
const HIDDEN_ANCESTOR = '[hidden]';

/** The dock reparents tab-content without making it the active gallery tab. */
export function ContentPanelShown(panel)
{
    return Boolean(panel?.isConnected && !panel.closest(HIDDEN_ANCESTOR)
        && (panel.classList.contains(SHOWN_PANEL_CLASS) || panel.closest(RULES_HOST)));
}
