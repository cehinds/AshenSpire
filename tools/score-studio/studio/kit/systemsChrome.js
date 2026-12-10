// tools/score-studio/studio/kit/systemsChrome.js — shared HTML chrome helpers composed from
// standalone MVC partial view components (`kit/components/*`) and `studioText/systemsStudio.json`.
import systemsConfig from './systemsStudio.json' with { type: 'json' };
import { SystemsText } from './systemsText.js';
import { DomEvent } from './dom.js';
import { RenderMenuItem } from './vsMenuParts.js';
import {
    CloseDeployPopover,
    OpenDeployPopover,
} from '../deployPopover.js';
import {
    BadgeHtml,
    ButtonHtml,
    CheckboxHtml,
    JoinHtml,
    OptionHtml,
    SubtabStripHtml,
} from './components/index.js';

const { chrome } = systemsConfig;
const COMMON_TEXT = chrome.syncDot.textGroup;
const TEXT_JOIN = chrome.syncDot.pathJoin;

/** Renders the saved / unsaved status as a colored dot with a tooltip, via `_Badge.html`. */
export function SystemsSyncBadgeHtml(dirty, id = null)
{
    const tone = dirty
        ? chrome.badgeWarnClass
        : chrome.badgeOkClass;
    const tipName = dirty
        ? chrome.syncDot.unsavedTip
        : chrome.syncDot.savedTip;
    return BadgeHtml({
        tone,
        id,
        className: chrome.syncDot.className,
        title: SystemsText([COMMON_TEXT, tipName].join(TEXT_JOIN)),
    });
}

/** Renders the ⋮ button that opens a Systems toolbar's menu (see BindSystemsMenu). */
export function SystemsMenuButtonHtml(id)
{
    return ButtonHtml({
        id,
        variant: chrome.toolbarMenu.variant,
        label: SystemsText([COMMON_TEXT, chrome.toolbarMenu.glyph].join(TEXT_JOIN)),
        title: SystemsText([COMMON_TEXT, chrome.toolbarMenu.tip].join(TEXT_JOIN)),
    });
}

/**
 * Opens the toolbar menu from its ⋮ button. entries() runs on every open and returns
 * [{ label, disabled, run }], so each entry shows the tab's current state.
 */
export function BindSystemsMenu(root, id, entries)
{
    const button = root.querySelector(chrome.toolbarMenu.idSelectorPrefix + id);
    button.addEventListener(DomEvent.Click, () => OpenDeployPopover(
        button,
        () => entries().map(entry => RenderMenuItem({
            label: entry.label,
            disabled: Boolean(entry.disabled),
            onPick: () =>
            {
                CloseDeployPopover();
                entry.run();
            },
        })),
        { alignRight: true },
    ));
}

/** Renders Undo and Redo toolbar icon buttons via the standalone `_Button.html` partial. */
export function SystemsHistoryButtonsHtml({ prefix, canUndo, canRedo })
{
    return JoinHtml([
        ButtonHtml({
            id: `${prefix}-undo`,
            label: SystemsText('common.undoGlyph'),
            title: SystemsText('common.undoTip'),
            disabled: !canUndo,
        }),
        ButtonHtml({
            id: `${prefix}-redo`,
            label: SystemsText('common.redoGlyph'),
            title: SystemsText('common.redoTip'),
            disabled: !canRedo,
        }),
    ]);
}

/** Renders a labeled checkbox toggle control via the standalone `_Checkbox.html` partial. */
export function SystemsCheckboxHtml({
    id,
    checked,
    labelKey,
    titleKey = null,
})
{
    return CheckboxHtml({
        id,
        checked,
        label: SystemsText(labelKey),
        title: titleKey ? SystemsText(titleKey) : null,
    });
}

/** Renders a row of Studio subtab buttons via the standalone `SubtabStripHtml` component. */
export function SystemsSubtabsHtml(items, activeTab)
{
    return SubtabStripHtml({
        items,
        activeTab,
        resolveLabel: item => SystemsText(item.labelKey, item.tokens),
    });
}

/** Renders a single `<option>` element via the standalone `_Option.html` partial. */
export function SystemsOptionHtml(value, label, isSelected)
{
    return OptionHtml({
        value,
        label,
        selected: isSelected,
    });
}
