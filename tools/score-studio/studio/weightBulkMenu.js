// The Weights menu in the Weights toolbar: its items, named with how many rows each acts on,
// and one checkbox per scoring layer. Wire() binds the menu from weightBulkMenu.json.
import menuConfig from './weightBulkMenu.json' with { type: 'json' };
import { CurrentShownWeightEntries } from './weightsPanel.js';
import { CategoryName } from './weightCategoryCards.js';
import { FallbackCategoryId } from './weightSettings.js';
import {
    FilteredCategoryId,
    ImportWeightsFile,
    ScoringLayerEntries,
    ToggleScoringLayer,
    WeightBulkActions,
} from './weightBulkActions.js';
import { BindControls } from './kit/controlBinder.js';
import { StudioText } from '../studioText.js';

const markup = menuConfig.markup;
const scopes = menuConfig.scopes;
const placement = menuConfig.placement;

function element(tag, properties = {})
{
    return Object.assign(document.createElement(tag), properties);
}

// With no category in the filter the item reads its emptyLabelKey and is off.
function categoryItemState(
    item,
    context,
    deletable,
)
{
    if (!context.categoryId)
    {
        return {
            labelKey: item.emptyLabelKey,
            tokens: {},
            disabled: true,
            titleKey: menuConfig.pickCategoryTipKey,
        };
    }
    const isFallback = deletable && context.categoryId === FallbackCategoryId;
    return {
        labelKey: item.labelKey,
        tokens: { category: CategoryName(context.categoryId) },
        disabled: isFallback,
        titleKey: isFallback
            ? menuConfig.fallbackTipKey
            : null,
    };
}

// The words an item shows and whether it can run, from what it acts on.
function itemState(item, context)
{
    if (item.scope === scopes.shown)
    {
        return {
            labelKey: item.labelKey,
            tokens: { count: context.count },
            disabled: context.count === 0,
            titleKey: item.titleKey,
        };
    }
    if (item.scope === scopes.category || item.scope === scopes.deletable)
    {
        return categoryItemState(
            item,
            context,
            item.scope === scopes.deletable,
        );
    }
    return {
        labelKey: item.labelKey,
        tokens: {},
        disabled: false,
        titleKey: item.titleKey,
    };
}

function renderItem(item, context)
{
    if (item.separator)
    {
        return element(markup.separator);
    }
    const shown = itemState(item, context);
    const button = element(markup.button, {
        type: markup.buttonType,
        className: markup.itemClass,
        textContent: StudioText(shown.labelKey, shown.tokens),
        title: shown.titleKey
            ? StudioText(shown.titleKey)
            : '',
        disabled: shown.disabled,
    });
    button.setAttribute(markup.roleAttribute, markup.itemRole);
    button.dataset[menuConfig.itemDataset] = item.action;
    return button;
}

function renderLayer(layer)
{
    const label = element(markup.checkLabel, {
        className: markup.itemClass,
        title: layer.note,
    });
    const checkbox = element(markup.input, {
        type: markup.checkboxType,
        checked: layer.enabled,
    });
    checkbox.dataset[menuConfig.layerDataset] = layer.id;
    label.append(checkbox, layer.label);
    return label;
}

// No layers section in the scoring config means no layer items.
function renderLayers()
{
    const layers = ScoringLayerEntries();
    if (!layers.length)
    {
        return [];
    }
    const heading = element(markup.heading, {
        className: markup.headingClass,
        textContent: StudioText(menuConfig.layersHeadingKey),
    });
    return [
        element(markup.separator),
        heading,
        ...layers.map(renderLayer),
    ];
}

function pixels(value)
{
    return value + placement.unit;
}

function clampedStart(
    wanted,
    size,
    room,
)
{
    const latest = room - size - placement.margin;
    return Math.max(placement.margin, Math.min(wanted, latest));
}

// The open menu sits under its button, moved up or left so it stays inside the viewport.
function placeMenu()
{
    const panel = document.getElementById(menuConfig.menuId);
    if (panel.hidden)
    {
        return;
    }
    const anchor = document.getElementById(menuConfig.buttonId).getBoundingClientRect();
    const left = clampedStart(
        anchor.left,
        panel.offsetWidth,
        window.innerWidth,
    );
    const top = clampedStart(
        anchor.bottom + placement.gap,
        panel.offsetHeight,
        window.innerHeight,
    );
    panel.style.left = pixels(left);
    panel.style.top = pixels(top);
}

function runItem(event, match)
{
    WeightBulkActions[match.dataset[menuConfig.itemDataset]]?.();
}

const MenuActions = Object.freeze({
    runItem,
    placeMenu,
    toggleLayer: ToggleScoringLayer,
    importFile: ImportWeightsFile,
});

/** Redraws the menu's items for the rows shown now; the Weights tab calls it on every draw. */
export function RefreshWeightBulkMenu(shownCount = CurrentShownWeightEntries().length)
{
    const panel = document.getElementById(menuConfig.menuId);
    if (!panel)
    {
        return;
    }
    const context = {
        count: shownCount,
        categoryId: FilteredCategoryId(),
    };
    panel.replaceChildren(
        ...menuConfig.items.map((item) => renderItem(item, context)),
        ...renderLayers(),
    );
}

/** Binds the menu's items, layer checkboxes and Import file input. */
export function Wire()
{
    BindControls(menuConfig.bindings, MenuActions);
}
