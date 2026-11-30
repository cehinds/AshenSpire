// Joins the native menu to the page: a command id sent by the app runs the menu entry with that
// id, the in-page menu bar is hidden because the native bar replaces it, and the page reports
// which entries are hidden or disabled so the native items follow them.
const NATIVE_MENU_CLASS = 'studio-native-menu';

function sameStates(left, right)
{
    return JSON.stringify(left) === JSON.stringify(right);
}

// Reports once at start, then after the page's own events and its hidden/disabled changes.
function watchStates({ settings, refresh, collect, report })
{
    let lastReported = null;
    let timer = null;
    let observer = null;
    const send = () =>
    {
        timer = null;
        refresh();
        // The refresh's own writes are not changes to report; dropping them ends the loop.
        observer?.takeRecords();
        const states = collect();
        if (!sameStates(states, lastReported))
        {
            lastReported = states;
            report(states);
        }
    };
    const schedule = () =>
    {
        clearTimeout(timer);
        timer = setTimeout(send, settings.stateReportDelayMs);
    };
    settings.stateReportEvents.forEach(
        (eventName) => document.addEventListener(eventName, schedule, true),
    );
    observer = new MutationObserver(schedule);
    observer.observe(
        document.body,
        {
            subtree: true,
            attributes: true,
            attributeFilter: settings.stateAttributes,
        },
    );
    schedule();
}

// The header's project name (with its unsaved mark) goes to the window title.
function watchProjectLabel({ labelId, report })
{
    const label = document.getElementById(labelId);
    if (!label)
    {
        return;
    }
    const send = () => report(label.textContent);
    new MutationObserver(send).observe(
        label,
        { childList: true, characterData: true, subtree: true },
    );
    send();
}

/**
 * Runs `run(commandId)` for each id the app sends that `isKnown` accepts and hides the bar
 * `menubar`. `state` ({ settings, refresh, collect }) keeps the native items' hidden and
 * disabled flags current. Returns the unsubscribe function; null without an adapter.
 */
export function ConnectNativeMenu({ adapter, run, isKnown, menubar, state, labelId })
{
    if (!adapter)
    {
        return null;
    }
    menubar.hidden = true;
    document.body.classList.add(NATIVE_MENU_CLASS);
    watchStates({ ...state, report: (states) => adapter.reportMenuState(states) });
    watchProjectLabel({ labelId, report: (label) => adapter.reportWindowTitle(label) });
    return adapter.onMenuCommand((commandId) =>
    {
        if (isKnown(commandId))
        {
            run(commandId);
        }
    });
}
