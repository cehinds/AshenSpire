// tools/score-studio/studio/kit/systemsChrome.js — shared HTML partials for Dynamic Systems
// Studio toolbars, badges, subtabs, and checkbox controls using `studioText/systemsStudio.json`
// and `kit/systemsStudio.json`.
import { EscapeHtml } from '../studioCore.js';
import systemsConfig from './systemsStudio.json' with { type: 'json' };
import { SystemsText } from './systemsText.js';

const { chrome } = systemsConfig;

/** Renders an Unsaved / Synced status badge from `systemsStudio.json`. */
export function SystemsSyncBadgeHtml(dirty)
{
    const badgeClass = dirty
        ? chrome.badgeWarnClass
        : chrome.badgeOkClass;
    const labelKey = dirty
        ? 'common.unsaved'
        : 'common.synced';
    const label = EscapeHtml(SystemsText(labelKey));
    return `<span class="sys-badge ${badgeClass}">${label}</span>`;
}

/** Renders Undo and Redo toolbar icon buttons from `systemsStudio.json`. */
export function SystemsHistoryButtonsHtml({ prefix, canUndo, canRedo })
{
    const undoDisabled = canUndo
        ? ''
        : chrome.attrDisabled;
    const redoDisabled = canRedo
        ? ''
        : chrome.attrDisabled;
    const undoTip = EscapeHtml(SystemsText('common.undoTip'));
    const undoGlyph = EscapeHtml(SystemsText('common.undoGlyph'));
    const redoTip = EscapeHtml(SystemsText('common.redoTip'));
    const redoGlyph = EscapeHtml(SystemsText('common.redoGlyph'));
    return [
        `<button id="${prefix}-undo" class="s-btn s-btn-sm" type="button"`,
        ` title="${undoTip}"${undoDisabled}>${undoGlyph}</button>`,
        `<button id="${prefix}-redo" class="s-btn s-btn-sm" type="button"`,
        ` title="${redoTip}"${redoDisabled}>${redoGlyph}</button>`,
    ].join('');
}

/** Renders a labeled checkbox toggle control from `systemsStudio.json`. */
export function SystemsCheckboxHtml({
    id,
    checked,
    labelKey,
    titleKey = null,
})
{
    const checkedAttr = checked
        ? chrome.attrChecked
        : '';
    const titleAttr = titleKey
        ? ` title="${EscapeHtml(SystemsText(titleKey))}"`
        : '';
    const label = EscapeHtml(SystemsText(labelKey));
    return [
        `<label class="studio-check"${titleAttr}>`,
        `<input id="${id}" type="checkbox"${checkedAttr} /> ${label}`,
        '</label>',
    ].join('');
}

/** Renders a row of Studio subtab buttons from `systemsStudio.json`. */
export function SystemsSubtabsHtml(items, activeTab)
{
    return items
        .map(item =>
        {
            const activeClass = activeTab === item.tab
                ? chrome.activeSubtabClass
                : '';
            const label = EscapeHtml(SystemsText(item.labelKey, item.tokens));
            return [
                `<button id="${item.id}" class="sys-subtab${activeClass}"`,
                ` type="button">${label}</button>`,
            ].join('');
        })
        .join('');
}

/** Renders a single `<option>` element with safe escaping and selected state. */
export function SystemsOptionHtml(value, label, isSelected)
{
    const selectedAttr = isSelected
        ? chrome.attrSelected
        : '';
    const safeVal = EscapeHtml(value);
    const safeLabel = EscapeHtml(label);
    return `<option value="${safeVal}"${selectedAttr}>${safeLabel}</option>`;
}
