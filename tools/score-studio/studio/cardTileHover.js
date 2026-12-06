// The hover buttons on a gallery card tile. One column per tile is added on first hover and run
// through the same command functions as the pane strip and the tile's right-click menu.
import hoverTable from './cardTileHover.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { SelectStudioCard } from './cardGallery.js';
import { RunPaneAction } from './paneActionHandlers.js';
import { isAddedCard } from '../cardSelection.js';
import { DomIds } from './kit/studioConfig.js';
import { StudioText } from '../studioText.js';
import { TextGroup } from './kit/text.js';
import { BindControls } from './kit/controlBinder.js';

const EDIT_ACTION = 'edit';
const GROUP_ROLE = 'group';
const BUTTON_TYPE = 'button';
const Tag = Object.freeze({
    button: 'button',
    div: 'div',
});
const Attr = Object.freeze({
    role: 'role',
    ariaLabel: 'aria-label',
});
const hoverText = TextGroup('contextMenu.hover');
const HoverEvent = Object.freeze({
    click: 'click',
});

function cardFor(tile)
{
    const cardId = tile.getAttribute(hoverTable.idAttribute);
    return state.cards.find(card => card.id === cardId);
}

function factsFor(card)
{
    return { canDelete: isAddedCard(card) };
}

function titleOf(
    spec,
    card,
    enabled,
)
{
    const key = !enabled && spec.offTitleKey
        ? spec.offTitleKey
        : spec.titleKey;
    return StudioText(key, { name: card.name || card.id });
}

function runButton(spec, card)
{
    SelectStudioCard(card.id);
    if (spec.action === EDIT_ACTION)
    {
        StudioUi.cardEditorDockUi?.edit(card.id);
        return;
    }
    RunPaneAction(spec.action, {});
}

function paintButton(
    button,
    spec,
    card,
)
{
    const enabled = !spec.enabledFact || factsFor(card)[spec.enabledFact];
    const title = titleOf(
        spec,
        card,
        enabled,
    );
    button.title = title;
    button.setAttribute(Attr.ariaLabel, title);
    button.disabled = !enabled;
}

function buildButton(spec)
{
    const button = document.createElement(Tag.button);
    button.type = BUTTON_TYPE;
    button.className = hoverTable.buttonClass;
    button.dataset.tileAction = spec.id;
    button.textContent = spec.glyph;
    return button;
}

function buildColumn(tile)
{
    const column = document.createElement(Tag.div);
    column.className = hoverTable.columnClass;
    column.setAttribute(Attr.role, GROUP_ROLE);
    column.setAttribute(Attr.ariaLabel, hoverText.group());
    for (const spec of hoverTable.buttons)
    {
        const button = buildButton(spec);
        button.addEventListener(HoverEvent.click, event =>
        {
            event.stopPropagation();
            runButton(spec, cardFor(tile));
        });
        column.append(button);
    }
    tile.append(column);
    return column;
}

function showColumn(tile)
{
    const card = cardFor(tile);
    if (!card)
    {
        return;
    }
    const column = tile.querySelector(`.${hoverTable.columnClass}`) || buildColumn(tile);
    hoverTable.buttons.forEach((spec, index) =>
    {
        paintButton(
            column.children[index],
            spec,
            card,
        );
    });
}

function onHover(event)
{
    const tile = event.target.closest?.(hoverTable.tileSelector);
    if (tile)
    {
        showColumn(tile);
    }
}

/** The grid's hover and focus listeners, from cardTileHover.json's bindings. */
export function Wire()
{
    BindControls(
        hoverTable.bindings,
        { onHover },
        { ids: { dom: DomIds } },
    );
}
