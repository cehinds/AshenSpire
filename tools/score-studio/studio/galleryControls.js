// The Cards and Items gallery toolbars' Rebalance split button and deck list field.
// galleryControls.json holds one entry per gallery; menuBuilder.js builds them after the menus.
import galleryTable from './galleryControls.json' with { type: 'json' };
import { StudioUi } from './studioState.js';
import { AutoNameSelectedCards } from './naming.js';
import {
    MenuItemButton,
    MenuMarkup,
} from './menus.js';
import { StudioText } from '../studioText.js';
import { BindControls } from './kit/controlBinder.js';

const OPEN_DIALOG_SELECTOR = 'dialog[open]';
const BUTTON_TYPE = 'button';
const ARIA_EXPANDED = 'aria-expanded';
const ARIA_CONTROLS = 'aria-controls';
const ARIA_LABEL = 'aria-label';
const ARIA_HASPOPUP = 'aria-haspopup';
const EXPANDED_FALSE = 'false';
const ElementTag = Object.freeze({
    button: 'button',
    div: 'div',
    label: 'label',
});
const GalleryClass = Object.freeze({
    compactRow: 'compact-gallery-controls',
    deckField: 'filter-list-field',
    quickAction: 's-btn gallery-quick-action',
    split: 'gallery-balance-split',
    caret: 's-btn gallery-balance-caret',
    caretPanel: 'studio-menu-panel is-right',
    parkedRow: 'studio-toolbar-parking',
});
const GalleryText = Object.freeze({
    deckList: 'menus.galleryControls.deckList',
    rebalance: 'menus.galleryControls.rebalance',
    caret: 'menus.galleryControls.caret',
    rebalanceItem: 'cardsTab.gallery.rebalance',
});

function clickById(id)
{
    document.getElementById(id)?.click();
}

function hasCardSelection(controls)
{
    return controls.usesCardSelection && StudioUi.cardSelectionUi?.selectedIds().length;
}

function quickBalance(controls)
{
    if (hasCardSelection(controls))
    {
        StudioUi.cardSelectionUi.balanceSelected();
        return;
    }
    clickById(controls.autoBalanceId);
}

function quickRename(controls, caret)
{
    const ids = controls.usesCardSelection
        ? StudioUi.cardSelectionUi?.selectedIds() || []
        : [];
    if (ids.length)
    {
        AutoNameSelectedCards([...ids]);
    }
    else
    {
        clickById(controls.renameAllId);
    }
    if (!document.querySelector(OPEN_DIALOG_SELECTOR))
    {
        caret.focus();
    }
}

function addDeckField(controls)
{
    const deckLabel = document.createElement(ElementTag.label);
    deckLabel.className = GalleryClass.deckField;
    deckLabel.textContent = StudioText(GalleryText.deckList);
    deckLabel.append(document.getElementById(controls.deckSelectId));
    document.querySelector(controls.deckFieldHostSelector).prepend(deckLabel);
}

function balanceButton(controls)
{
    const button = document.createElement(ElementTag.button);
    button.id = controls.balanceButtonId;
    button.type = BUTTON_TYPE;
    button.className = GalleryClass.quickAction;
    button.textContent = StudioText(GalleryText.rebalance);
    button.title = StudioText(controls.balanceTipKey);
    return button;
}

function caretButton(controls)
{
    const caret = document.createElement(ElementTag.button);
    caret.id = controls.caretId;
    caret.type = BUTTON_TYPE;
    caret.className = GalleryClass.caret;
    caret.textContent = StudioText(GalleryText.caret);
    caret.setAttribute(ARIA_LABEL, StudioText(controls.caretLabelKey));
    caret.setAttribute(ARIA_HASPOPUP, MenuMarkup.menuRole);
    caret.setAttribute(ARIA_EXPANDED, EXPANDED_FALSE);
    caret.setAttribute(ARIA_CONTROLS, controls.caretMenuId);
    return caret;
}

function caretPanel(controls)
{
    const options = document.createElement(ElementTag.div);
    options.id = controls.caretMenuId;
    options.className = GalleryClass.caretPanel;
    options.setAttribute(MenuMarkup.roleAttribute, MenuMarkup.menuRole);
    options.hidden = true;
    const rename = MenuItemButton(controls.renameButtonId, StudioText(controls.renameKey));
    const rebalance = MenuItemButton(null, StudioText(GalleryText.rebalanceItem));
    options.append(rebalance, rename);
    return {
        options,
        rename,
        rebalance,
    };
}

// The button goes in the row first, then into its split beside the caret menu.
function addBalanceSplit(row, controls)
{
    const button = balanceButton(controls);
    row.append(button);
    const split = document.createElement(ElementTag.div);
    split.className = GalleryClass.split;
    button.replaceWith(split);
    split.append(button);
    const menu = document.createElement(ElementTag.div);
    menu.className = MenuMarkup.menuClass;
    const caret = caretButton(controls);
    const panel = caretPanel(controls);
    menu.append(caret, panel.options);
    split.append(menu);
    return {
        balance: button,
        caret,
        rename: panel.rename,
        rebalance: panel.rebalance,
    };
}

function galleryActions(controls, caret)
{
    return {
        quickBalance: () => quickBalance(controls),
        quickRename: () => quickRename(controls, caret),
    };
}

function buildGallery(controls)
{
    const row = document.querySelector(controls.rowSelector);
    row.classList.add(GalleryClass.compactRow);
    addDeckField(controls);
    const targets = addBalanceSplit(row, controls);
    BindControls(
        galleryTable.bindings,
        galleryActions(controls, targets.caret),
        { targets },
    );
    row.append(document.getElementById(controls.filtersButtonId));
}

/** Builds each gallery's controls, then parks the toolbar rows whose buttons moved to the menus. */
export function BuildGalleryControls()
{
    for (const controls of galleryTable.controls)
    {
        buildGallery(controls);
    }
    for (const row of document.querySelectorAll(galleryTable.parkedRowSelector))
    {
        row.classList.add(GalleryClass.parkedRow);
    }
}
