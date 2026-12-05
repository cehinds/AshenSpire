// The shared gallery tile actions: a hover checkbox, a three-dot button and one action menu per
// tile kind (card, item, deck, loadout), with the menu's entries and order read from the JSON.
import tileConfig from './tileActions.json' with { type: 'json' };
import { ContextMenu } from './contextMenu.js';
import { DomEvent } from './dom.js';
import { StudioText } from '../../studioText.js';
import { TileMenuKinds } from '../workspace/kinds/kindViews.js';

const {
    sizes,
    cssVariables,
    classes,
    selectors,
    attributes,
    entries,
} = tileConfig;
const {
    actionKind: TILE_ACTION,
    checkboxType: CHECKBOX_TYPE,
    buttonType: BUTTON_TYPE,
    buttonTag: BUTTON_TAG,
    inputTag: INPUT_TAG,
    ariaExpanded: ARIA_EXPANDED,
    ariaLabel: ARIA_LABEL,
    ariaHasPopup: ARIA_HASPOPUP,
    menuPopup: MENU_POPUP,
    unit: PX,
    moreLabelKey: MORE_LABEL_KEY,
    selectLabelKey: SELECT_LABEL_KEY,
} = tileConfig.dom;

const kinds = TileMenuKinds();
const handlers = new Map();
const selectionProviders = new Map();
let tileMenu = null;

function flag(value)
{
    return String(Boolean(value));
}

function entryItem(name)
{
    const entry = entries[name];
    return {
        id: name,
        label: StudioText(entry.textKey),
        action: TILE_ACTION,
        args: { name },
        iconPath: entry.iconPath,
        shortcut: entry.shortcut,
        danger: Boolean(entry.danger),
        activeLabel: entry.activeTextKey
            ? StudioText(entry.activeTextKey)
            : undefined,
    };
}

/** The menu items for one tile kind, in the JSON's order; an unknown kind gets the default. */
export function TileMenuItems(kind)
{
    const names = (kinds[kind] || kinds[tileConfig.defaultKind]).entries;
    return names.map(name => name === tileConfig.separator
        ? { separator: true }
        : entryItem(name)
    );
}

/** The action names a tile kind's menu offers, separators left out. */
export function TileMenuActionNames(kind)
{
    return TileMenuItems(kind).filter(item => !item.separator).map(item => item.id);
}

/** Registers what an action does; the handler gets { kind, id, ids, tile }. */
export function SetTileActionHandler(name, handler)
{
    handlers.set(name, handler);
}

export function ClearTileActionHandlers()
{
    handlers.clear();
}

/** Runs the named action; an action with no handler does nothing. */
export function RunTileAction(name, payload)
{
    const handler = handlers.get(name);
    return handler
        ? handler(payload)
        : undefined;
}

/** Tells the kit how one kind's tiles are selected: { isSelected, setSelected, count }. */
export function SetTileSelectionProvider(kind, provider)
{
    selectionProviders.set(kind, provider);
}

function providerFor(kind)
{
    return selectionProviders.get(kind) || null;
}

/** The selected ids when this tile is one of several selected, otherwise just the tile. */
function payloadIds(kind, id)
{
    const provider = providerFor(kind);
    const chosen = provider?.selectedIds?.() || [];
    return chosen.length > 1 && chosen.includes(id)
        ? chosen
        : [id];
}

function tilePayload(tile)
{
    const kind = tile.dataset[attributes.kind];
    const id = tile.dataset[attributes.id];
    return {
        kind,
        id,
        ids: payloadIds(kind, id),
        tile,
    };
}

function resolvePress({ target })
{
    const tile = target.closest?.(attributes.kindSelector);
    if (!tile)
    {
        return null;
    }
    const payload = tilePayload(tile);
    return {
        items: TileMenuItems(payload.kind),
        context: payload,
    };
}

function runItem(action, args, context)
{
    if (action === TILE_ACTION)
    {
        RunTileAction(args.name, context);
    }
}

/** The one menu every tile uses; created on first use for the given document. */
export function TileMenu(doc = document)
{
    if (!tileMenu)
    {
        tileMenu = new ContextMenu({
            doc,
            resolve: resolvePress,
            run: runItem,
        });
    }
    return tileMenu;
}

/** Lets a right-click anywhere in `root` open the tile menu; returns the function that stops. */
export function AttachTileContextMenu(root)
{
    return TileMenu(root.ownerDocument || root).Attach(root);
}

/** Writes the kit's sizes to CSS variables on `root` so tileActions.css reads them. */
export function InstallTileActionStyles(root = document.documentElement)
{
    for (const [sizeName, variable] of Object.entries(cssVariables))
    {
        root.style.setProperty(variable, `${sizes[sizeName]}${PX}`);
    }
}

function releaseWhenClosed(button, doc)
{
    const release = () =>
    {
        queueMicrotask(() =>
        {
            if (tileMenu?.IsOpen)
            {
                return;
            }
            button.setAttribute(ARIA_EXPANDED, flag(false));
            doc.removeEventListener(DomEvent.Click, release, true);
            doc.removeEventListener(DomEvent.KeyDown, release, true);
        });
    };
    doc.addEventListener(DomEvent.Click, release, true);
    doc.addEventListener(DomEvent.KeyDown, release, true);
}

function openFromButton(button, tile)
{
    const doc = button.ownerDocument;
    const payload = tilePayload(tile);
    const box = button.getBoundingClientRect();
    TileMenu(doc).Open({
        x: box.left,
        y: box.bottom,
        items: TileMenuItems(payload.kind),
        context: payload,
        rightEdge: tile.getBoundingClientRect().right,
    });
    button.setAttribute(ARIA_EXPANDED, flag(true));
    releaseWhenClosed(button, doc);
}

function buildMoreButton(doc, tile, name)
{
    const button = doc.createElement(BUTTON_TAG);
    button.type = BUTTON_TYPE;
    button.className = classes.more;
    button.textContent = tileConfig.menuMark;
    button.setAttribute(ARIA_LABEL, StudioText(MORE_LABEL_KEY, { name }));
    button.setAttribute(ARIA_HASPOPUP, MENU_POPUP);
    button.setAttribute(ARIA_EXPANDED, flag(false));
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        openFromButton(button, tile);
    });
    button.addEventListener(DomEvent.KeyDown, event => event.stopPropagation());
    return button;
}

function buildCheckbox(doc, tile, kind, id, name)
{
    const box = doc.createElement(INPUT_TAG);
    box.type = CHECKBOX_TYPE;
    box.className = classes.check;
    box.setAttribute(ARIA_LABEL, StudioText(SELECT_LABEL_KEY, { name }));
    box.checked = Boolean(providerFor(kind)?.isSelected(id));
    tile.classList.toggle(classes.checked, box.checked);
    box.addEventListener(DomEvent.Click, event => event.stopPropagation());
    box.addEventListener(DomEvent.KeyDown, event => event.stopPropagation());
    box.addEventListener(DomEvent.Change, () =>
    {
        providerFor(kind)?.setSelected(id, box.checked);
    });
    return box;
}

/**
 * Makes a node a draggable drop target of `kind` for tile drag and drop, with no checkbox or menu
 * button (the Deploy & Lists pane rows). A mergeOnly node never reorders; it only merges.
 */
export function MarkTile(node, {
    kind,
    id,
    name,
    mergeOnly = false,
})
{
    node.dataset[attributes.kind] = kind;
    node.dataset[attributes.id] = id;
    node.dataset[attributes.name] = name;
    if (mergeOnly)
    {
        node.dataset[attributes.mergeOnly] = mergeOnly;
    }
    node.draggable = true;
}

/** Adds the checkbox and the three-dot button to a tile; a tile already decorated is skipped. */
export function DecorateTile(tile, {
    kind,
    id,
    name,
})
{
    if (tile.querySelector(selectors.more))
    {
        return;
    }
    const doc = tile.ownerDocument || document;
    MarkTile(
        tile,
        {
            kind,
            id,
            name,
        },
    );
    tile.classList.add(classes.host);
    tile.append(
        buildCheckbox(
            doc,
            tile,
            kind,
            id,
            name,
        ),
        buildMoreButton(doc, tile, name),
    );
}

/** Syncs every grid under `root` that holds a tile of `kind`; the same kind may sit in several. */
export function SyncAllTileChecks(root, kind)
{
    const grids = new Set();
    for (const tile of root.querySelectorAll(attributes.kindSelector))
    {
        if (tile.dataset[attributes.kind] === kind && tile.parentElement)
        {
            grids.add(tile.parentElement);
        }
    }
    grids.forEach(grid => SyncTileChecks(grid, kind));
}

/** Marks every decorated tile in `grid` checked or not, and the grid as selecting or not. */
export function SyncTileChecks(grid, kind)
{
    const provider = providerFor(kind);
    if (!provider)
    {
        return;
    }
    for (const tile of grid.querySelectorAll(attributes.kindSelector))
    {
        const box = tile.querySelector(selectors.check);
        const checked = provider.isSelected(tile.dataset[attributes.id]);
        if (box)
        {
            box.checked = checked;
        }
        tile.classList.toggle(classes.checked, checked);
    }
    grid.classList.toggle(classes.selecting, provider.count() > 0);
}
