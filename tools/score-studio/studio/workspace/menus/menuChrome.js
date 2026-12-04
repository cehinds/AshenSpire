// What the Window menu lets you show or hide of the window itself: toasts and each menu of the
// menu bar. The choice is kept in this browser, apart from the panel layout.
import topbar from '../config/topbar.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import menuMap from './menuMap.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../../studioEnv.js';
import {
    ConfigureKit,
    KitFrame,
} from '../kit/kitHost.js';
import { WorkspaceToast } from '../kit/toast.js';
import { MenuHeadsNow } from '../debug/debugMenu.js';
import { FitTopbar } from '../topbar/topbarFit.js';

const { glyphs, ids } = topbar;
const STORAGE_KEY = `${workspaceConfig.storageKey}${topbar.storage.suffix}`;
const HEADS_ROOT = 'workspaceTopbar.menus.heads';
const CHROME_ROOT = 'workspaceTopbar.menus.chrome';
const providers = [];
let prefs = null;

function loadPrefs()
{
    const saved = ReadStoredJson(STORAGE_KEY, {});
    return {
        hiddenMenus: Array.isArray(saved.hiddenMenus)
            ? saved.hiddenMenus
            : [],
        showToasts: saved.showToasts !== false,
    };
}

function currentPrefs()
{
    prefs ??= loadPrefs();
    return prefs;
}

function savePrefs()
{
    WriteStoredJson(STORAGE_KEY, currentPrefs());
}

function words(name, tokens)
{
    return StudioText(`${CHROME_ROOT}.${name}`, tokens);
}

function checkGlyph(checked)
{
    return checked
        ? glyphs.checked
        : glyphs.unchecked;
}

/** Hides the menus the user turned off, then refits the bar for the menus that are left. */
export function ApplyMenuVisibility()
{
    const hidden = currentPrefs().hiddenMenus;
    KitFrame().querySelectorAll(ids.menuButtons).forEach((button) =>
    {
        button.hidden = hidden.includes(button.textContent.trim());
    });
    ConfigureKit({ toastsEnabled: currentPrefs().showToasts });
    FitTopbar();
}

function toggleToasts()
{
    const current = currentPrefs();
    current.showToasts = !current.showToasts;
    savePrefs();
    ApplyMenuVisibility();
    WorkspaceToast(words('toastsOn'), null);
}

function toggleMenu(name)
{
    const current = currentPrefs();
    const hidden = current.hiddenMenus.includes(name);
    current.hiddenMenus = hidden
        ? current.hiddenMenus.filter((item) => item !== name)
        : [...current.hiddenMenus, name];
    savePrefs();
    ApplyMenuVisibility();
    WorkspaceToast(words(hidden
        ? 'menuShown'
        : 'menuHidden', { menu: name }), null);
}

function menuRow(name)
{
    const locked = name === menuMap.lockedMenu;
    return {
        icon: checkGlyph(!currentPrefs().hiddenMenus.includes(name)),
        label: `${name}${words('menuSuffix')}`,
        tip: locked
            ? words('lockedTip')
            : words('menuTip', { menu: name }),
        run: locked
            ? () => WorkspaceToast(words('lockedToast'), null)
            : () => toggleMenu(name),
    };
}

/** Adds rows to the Window menu's Show section (the gallery toolbar pin, for one). */
export function RegisterShowRows(provider)
{
    providers.push(provider);
}

/** The Show section: toasts, then whatever other areas register. */
export function ShowRows()
{
    return [
        { head: StudioText(`${HEADS_ROOT}.show`) },
        {
            icon: checkGlyph(currentPrefs().showToasts),
            label: words('toasts'),
            tip: words('toastsTip'),
            run: toggleToasts,
        },
        ...providers.flatMap((provider) => provider()),
    ];
}

/** The Menu bar section: one row per menu, the locked one always on. */
export function MenuBarRows()
{
    return [
        { head: StudioText(`${HEADS_ROOT}.menuBar`) },
        ...MenuHeadsNow(menuMap.heads).map(menuRow),
    ];
}
