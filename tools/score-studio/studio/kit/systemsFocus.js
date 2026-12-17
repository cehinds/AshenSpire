// tools/score-studio/studio/kit/systemsFocus.js — One-click Systems Focus toggle that
// folds the left Explorer and bottom Output docks so Systems Studios and the UI Layout
// canvas get spacious center-pane real estate, then restores them cleanly on click.
import focusConfig from './systemsFocus.json' with { type: 'json' };
import { ButtonHtml } from './components/button.js';
import { SetAutoHide } from '../workspace/panels/panelsModelDocks.js';
import { GetPanels, MutatePanels } from '../workspace/panels/panelsStore.js';

const {
    docks,
    classes,
    labels,
    flags: FOCUS_FLAGS,
} = focusConfig;
let savedDockState = null;

/** True when Systems Focus mode is currently active (left + bottom docks folded). */
export function IsSystemsFocusActive()
{
    const panels = GetPanels();
    if (!panels?.autoHide)
    {
        return FOCUS_FLAGS.no;
    }
    return Boolean(panels.autoHide[docks.left] && panels.autoHide[docks.bottom]);
}

/** Toggles left and bottom dock autoHide so center Systems panes expand cleanly. */
export function ToggleSystemsFocus()
{
    const panels = GetPanels();
    if (!panels?.autoHide)
    {
        return FOCUS_FLAGS.no;
    }
    if (IsSystemsFocusActive())
    {
        const restore = savedDockState || {
            [docks.left]: FOCUS_FLAGS.no,
            [docks.bottom]: FOCUS_FLAGS.no,
        };
        savedDockState = null;
        MutatePanels((draft) =>
        {
            SetAutoHide(draft, docks.left, Boolean(restore[docks.left]));
            SetAutoHide(draft, docks.bottom, Boolean(restore[docks.bottom]));
        });
        return FOCUS_FLAGS.no;
    }
    savedDockState = {
        [docks.left]: Boolean(panels.autoHide[docks.left]),
        [docks.bottom]: Boolean(panels.autoHide[docks.bottom]),
    };
    MutatePanels((draft) =>
    {
        SetAutoHide(draft, docks.left, FOCUS_FLAGS.yes);
        SetAutoHide(draft, docks.bottom, FOCUS_FLAGS.yes);
    });
    return FOCUS_FLAGS.yes;
}

/** Renders the HTML for a compact Focus / Restore Docks toolbar button. */
export function SystemsFocusButtonHtml(id)
{
    const active = IsSystemsFocusActive();
    const label = active ? labels.restore : labels.focus;
    const title = active ? labels.restoreTip : labels.focusTip;
    const variant = active ? `${classes.button}${classes.activeSuffix}` : classes.button;
    return ButtonHtml({
        id,
        label,
        title,
        variant,
    });
}
