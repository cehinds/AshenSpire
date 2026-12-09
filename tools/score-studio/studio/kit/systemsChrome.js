// tools/score-studio/studio/kit/systemsChrome.js — shared HTML chrome helpers composed from
// standalone MVC partial view components (`kit/components/*`) and `studioText/systemsStudio.json`.
import systemsConfig from './systemsStudio.json' with { type: 'json' };
import { SystemsText } from './systemsText.js';
import {
    BadgeHtml,
    ButtonHtml,
    CheckboxHtml,
    JoinHtml,
    OptionHtml,
    SubtabStripHtml,
} from './components/index.js';

const { chrome } = systemsConfig;

/** Renders an Unsaved / Synced status badge via the standalone `_Badge.html` partial. */
export function SystemsSyncBadgeHtml(dirty, id = null)
{
    const tone = dirty
        ? chrome.badgeWarnClass
        : chrome.badgeOkClass;
    const labelKey = dirty
        ? 'common.unsaved'
        : 'common.synced';
    return BadgeHtml({
        label: SystemsText(labelKey),
        tone,
        id,
    });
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
