// A split Save button: the main part saves, the ▾ part opens a menu of more ways to save. The
// caller passes the words, the data keys that mark each part, and the menu entries.
import config from './saveSplitButton.json' with { type: 'json' };
import { ClassNames } from './attrUtils.js';
import { ButtonHtml } from './button.js';
import { SpanHtml } from './pane.js';
import { RenderMenuItem } from '../vsMenuParts.js';
import {
    CloseDeployPopover,
    OpenDeployPopover,
} from '../../deployPopover.js';

const CLASSES = config.classes;

/** The two buttons; `mainData` and `menuData` are data-attribute maps that mark each part. */
export function SaveSplitButtonHtml({
    label,
    menuLabel,
    saveTip,
    menuTip,
    mainData,
    menuData,
    className = null,
    mainDisabled = false,
})
{
    return SpanHtml({
        className: ClassNames(CLASSES.split, className),
        content: [
            ButtonHtml({
                variant: config.variant,
                className: CLASSES.main,
                label,
                title: saveTip,
                disabled: mainDisabled,
                data: mainData,
            }),
            ButtonHtml({
                variant: config.variant,
                className: CLASSES.menu,
                label: menuLabel,
                title: menuTip,
                data: menuData,
            }),
        ],
    });
}

function menuNodes(entries)
{
    return entries.map(entry => RenderMenuItem({
        label: entry.label,
        title: entry.title ?? '',
        hint: entry.hint ?? '',
        disabled: Boolean(entry.disabled),
        onPick: () =>
        {
            CloseDeployPopover();
            entry.onPick();
        },
    }));
}

/** Opens the menu under the ▾ part; `entries()` runs on each open: { label, title, disabled, onPick }. */
export function OpenSaveSplitMenu(anchor, entries)
{
    OpenDeployPopover(anchor, () => menuNodes(entries()), config.menuAlign);
}
