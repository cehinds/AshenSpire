import config from './cardContextMenu.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { SelectStudioCard } from './cardGallery.js';
import { SetCustomizationView } from './views.js';
import { OpenCardArtPicker } from './cardArtRows.js';
import { isAddedCard } from '../cardSelection.js';
import { StudioText } from '../studioText.js';
import { DomEvent, KeyName } from './kit/dom.js';

let menuNode = null;

function ensureMenu()
{
    if (menuNode)
    {
        return menuNode;
    }
    menuNode = document.createElement(config.divTag);
    menuNode.id = config.menuId;
    menuNode.className = config.menuClass;
    menuNode.setAttribute(config.menuRole, config.menuRole);
    menuNode.role = config.menuRole;
    menuNode.ariaLabel = StudioText(config.text.label);
    menuNode.hidden = true;
    document.body.append(menuNode);
    return menuNode;
}

export function CloseCardContextMenu()
{
    if (menuNode)
    {
        menuNode.hidden = true;
    }
}

function createActionItem({
    label,
    action,
    disabled = false,
    title = '',
})
{
    const item = document.createElement(config.buttonTag);
    item.type = config.buttonType;
    item.className = config.itemClass;
    item.role = config.itemRole;
    item.textContent = label;
    item.disabled = disabled;
    if (title)
    {
        item.title = title;
    }
    item.addEventListener(DomEvent.Click, () =>
    {
        CloseCardContextMenu();
        action();
    });
    return item;
}

function createSeparator()
{
    const separator = document.createElement(config.divTag);
    separator.className = config.separatorClass;
    separator.role = config.separatorRole;
    return separator;
}

function toggleCardSelection(cardId)
{
    const selectionUi = StudioUi.cardSelectionUi;
    if (!selectionUi)
    {
        return;
    }
    const current = selectionUi.selectedIds();
    const next = current.includes(cardId)
        ? current.filter((id) => id !== cardId)
        : [
            ...current,
            cardId,
        ];
    selectionUi.select(next, { enable: true });
}

function buildItems(card, selectedIds)
{
    const isMulti = selectedIds.length > 1 && selectedIds.includes(card.id);
    const isSelected = selectedIds.includes(card.id);
    const canDeleteSingle = isAddedCard(card);
    const anyAddedSelected = selectedIds.some((id) =>
        isAddedCard(state.cards.find((entry) => entry.id === id)));
    const deleteLabel = isMulti
        ? StudioText(config.text.deleteSelected, { count: selectedIds.length })
        : StudioText(config.text.delete);
    const deleteDisabled = isMulti
        ? !anyAddedSelected
        : !canDeleteSingle;
    const deleteAction = isMulti
        ? () => StudioUi.cardSelectionUi?.removeAdded()
        : () => document.getElementById(config.buttonIds.delete)?.click();
    return [
        createActionItem({
            label: StudioText(config.text.edit),
            action: () =>
            {
                SetCustomizationView(config.views.properties);
                document.getElementById(config.buttonIds.cardName)?.focus();
            },
        }),
        createActionItem({
            label: StudioText(config.text.design),
            action: OpenCardArtPicker,
        }),
        createActionItem({
            label: StudioText(config.text.tuneWeights),
            action: () => SetCustomizationView(config.views.weights),
        }),
        createActionItem({
            label: StudioText(config.text.duplicate),
            action: () => document.getElementById(config.buttonIds.duplicate)?.click(),
        }),
        createActionItem({
            label: StudioText(config.text.testSandbox),
            action: () => document.getElementById(config.buttonIds.sendSandbox)?.click(),
        }),
        createSeparator(),
        createActionItem({
            label: StudioText(config.text.addToDeck),
            action: () => SetCustomizationView(config.views.decks),
        }),
        createActionItem({
            label: StudioText(isSelected
                ? config.text.deselect
                : config.text.select),
            action: () => toggleCardSelection(card.id),
        }),
        createSeparator(),
        createActionItem({
            label: deleteLabel,
            action: deleteAction,
            disabled: deleteDisabled,
            title: deleteDisabled
                ? StudioText(config.text.protectedHint)
                : '',
        }),
    ];
}

function positionMenu(
    menu,
    clientX,
    clientY,
)
{
    menu.hidden = false;
    const rect = menu.getBoundingClientRect();
    const margin = config.edgeMarginPx;
    const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
    const left = Math.min(Math.max(margin, clientX), maxLeft);
    const top = Math.min(Math.max(margin, clientY), maxTop);
    menu.style.left = `${left}${config.pxUnit}`;
    menu.style.top = `${top}${config.pxUnit}`;
}

function openForTile(event)
{
    const tile = event.target.closest(config.tileSelector);
    if (!tile)
    {
        return;
    }
    const cardId = tile.dataset[config.cardIdDataset];
    const card = state.cards.find((entry) => entry.id === cardId);
    if (!card)
    {
        return;
    }
    event.preventDefault();
    SelectStudioCard(cardId);
    const selectedIds = StudioUi.cardSelectionUi?.selectedIds() || [];
    const menu = ensureMenu();
    menu.replaceChildren(...buildItems(card, selectedIds));
    positionMenu(
        menu,
        event.clientX,
        event.clientY,
    );
}

export function Wire()
{
    const grid = document.getElementById(config.gridId);
    if (!grid)
    {
        return;
    }
    grid.addEventListener(config.contextMenuEvent, openForTile);
    document.addEventListener(config.pointerDownEvent, (event) =>
    {
        if (menuNode && !menuNode.hidden && !menuNode.contains(event.target))
        {
            CloseCardContextMenu();
        }
    });
    document.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Escape)
        {
            CloseCardContextMenu();
        }
    });
    window.addEventListener(
        config.scrollEvent,
        CloseCardContextMenu,
        true,
    );
}
