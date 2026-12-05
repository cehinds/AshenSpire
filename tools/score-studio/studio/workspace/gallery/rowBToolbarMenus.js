// How people reach Customize toolbar: two rows in View > Toolbars, and a
// right-click on row B. The host is row B's own prefs and pin, passed in so nothing is cyclic.
import rowB from '../config/rowB.json' with { type: 'json' };
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RegisterMenuSection } from '../menus/menubar.js';
import { OpenCustomize } from './rowBCustomize.js';

const { customize, ids } = rowB;
const { textKeys } = customize;
const PIN_HINT = 'Ctrl+F1';

function byId(id)
{
    return document.getElementById(id);
}

function showRows(host)
{
    const pinned = host.isPinned();
    return [
        {
            icon: pinned
                ? topbar.glyphs.checked
                : topbar.glyphs.unchecked,
            label: StudioText(textKeys.pinnedLabel),
            hint: PIN_HINT,
            tip: StudioText(textKeys.pinnedTip),
            run: () => host.setPinned(!pinned),
        },
        {
            label: StudioText(textKeys.menuLabel),
            tip: StudioText(textKeys.menuTip),
            run: () => OpenCustomize(byId(ids.row), host),
        },
    ];
}

function bindContextMenu(host)
{
    byId(ids.toolbar).addEventListener(customize.contextEvent, event =>
    {
        event.preventDefault();
        OpenCustomize(byId(ids.row), host);
    });
}

/** Adds the Window menu rows and the right-click on row B. */
export function InstallToolbarMenus(host)
{
    RegisterMenuSection(rowB.toolbars.menuSection, () => showRows(host));
    bindContextMenu(host);
}
