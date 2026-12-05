// The Debug head of the menu bar: shown only where appsettings say so, with one check row per
// toggle of config/debug.json.
import debug from '../config/debug.json' with { type: 'json' };
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { AppSetting } from '../settings/appSettings.js';
import {
    FlipToggle,
    IsToggleOn,
} from './debugState.js';
import { OpenLabelsModal } from './labels/labelsModal.js';

const { menu } = debug;
const { glyphs } = topbar;
const TEXT_ROOT = 'workspaceDebug.toggles';
const ACTION_ROOT = 'workspaceDebug.actions';
const SEPARATOR = '-';
const ACTION_RUNS = {
    labelsModal: OpenLabelsModal,
};

/** True when this environment shows the Debug menu. */
export function DebugMenuVisible()
{
    return AppSetting('debugMenu.visible', false) === true;
}

/** The menu heads that exist now: Debug drops out where the environment hides it. */
export function MenuHeadsNow(heads)
{
    return heads.filter((head) => head !== menu.head || DebugMenuVisible());
}

function toggleRow(toggle)
{
    return {
        icon: IsToggleOn(toggle.id)
            ? glyphs.checked
            : glyphs.unchecked,
        label: StudioText(`${TEXT_ROOT}.${toggle.id}.label`),
        tip: StudioText(`${TEXT_ROOT}.${toggle.id}.tip`),
        run: () => FlipToggle(toggle.id),
    };
}

function actionRow(action)
{
    return {
        label: StudioText(`${ACTION_ROOT}.${action.id}.label`),
        tip: StudioText(`${ACTION_ROOT}.${action.id}.tip`),
        run: ACTION_RUNS[action.id],
    };
}

/** The Debug menu's rows: the toggles, then the actions. */
export function DebugRows()
{
    return [
        ...debug.toggles.map(toggleRow),
        SEPARATOR,
        ...debug.actions.map(actionRow),
    ];
}

/** Adds the Debug button before Git when the environment shows it. */
export function EnsureDebugButton(frame)
{
    const buttons = [...frame.querySelectorAll(topbar.ids.menuButtons)];
    const known = buttons.some((button) => button.textContent.trim() === menu.head);
    const git = buttons.find((button) => button.textContent.trim() === menu.before);
    if (known || !git || !DebugMenuVisible())
    {
        return;
    }
    git.before(El(menu.buttonTag, menu.buttonClass, menu.head));
}
