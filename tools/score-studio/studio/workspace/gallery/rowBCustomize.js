// Customize toolbar: a popover listing row B's parts, each with a show check, a grip to drag it
// into place and move buttons. The row follows every change; Reset puts the mockup's row back.
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import {
    AnchorMenu,
    CheckRow,
    CloseMenu,
    OpenMenuAnchor,
    PlaceMenu,
} from '../kit/menu.js';
import { MakeReorderable } from '../kit/reorder.js';
import { WorkspaceToast } from '../kit/toast.js';
import {
    CustomizableKeys,
    DefaultToolbarPrefs,
    IsPartShown,
    WithPartMoved,
    WithPartShown,
} from './rowBToolbarPrefs.js';

const { customize } = rowB;
const { classes, glyphs, textKeys } = customize;
const { tags } = kit;
const KEY_DATA = 'key';

function buildMoveButton(glyph, tipKey, disabled, onClick)
{
    const button = El(tags.button, '', glyph);
    button.title = StudioText(tipKey);
    button.disabled = disabled;
    button.addEventListener(DomEvent.Click, event =>
    {
        event.preventDefault();
        onClick();
    });
    return button;
}

function buildMoveButtons(context, index, count)
{
    const buttons = El(tags.span, classes.order);
    const move = by => () => context.move(index, index + by);
    buttons.append(
        buildMoveButton(glyphs.up, textKeys.moveUp, index === 0, move(-customize.step)),
        buildMoveButton(glyphs.down, textKeys.moveDown, index === count - 1, move(customize.step)),
    );
    return buttons;
}

function buildPartRow(context, key, index, count)
{
    const prefs = context.host.getPrefs();
    const name = StudioText(`${textKeys.parts}.${key}`);
    const row = CheckRow(name, IsPartShown(prefs, key), shown =>
    {
        context.apply(WithPartShown(context.host.getPrefs(), key, shown));
    }, buildMoveButtons(context, index, count), StudioText(textKeys.dragTip));
    const grip = El(tags.span, classes.grip, glyphs.grip);
    grip.title = StudioText(textKeys.dragTip);
    grip.addEventListener(DomEvent.Click, event => event.preventDefault());
    row.prepend(grip);
    row.dataset[KEY_DATA] = key;
    return row;
}

function buildResetRow(context)
{
    const reset = El(tags.div, classes.reset, StudioText(textKeys.reset));
    reset.title = StudioText(textKeys.resetTip);
    reset.addEventListener(DomEvent.Click, () =>
    {
        context.apply(DefaultToolbarPrefs());
        WorkspaceToast(StudioText(textKeys.resetDone), null);
    });
    return [El(tags.hr), reset];
}

function rebuild(context)
{
    const keys = CustomizableKeys(context.host.getPrefs());
    context.menuNode.replaceChildren(
        El(tags.div, kit.menu.classes.head, StudioText(textKeys.head)),
        ...keys.map((key, index) => buildPartRow(context, key, index, keys.length)),
        ...buildResetRow(context),
    );
}

function buildContext(host)
{
    const context = {
        host,
        menuNode: El(tags.div, classes.menu),
    };
    context.apply = prefs =>
    {
        host.setPrefs(prefs);
        rebuild(context);
    };
    context.move = (from, to) => context.apply(WithPartMoved(host.getPrefs(), from, to));
    return context;
}

/** The popover's node: the parts of row B with their checks, order and the Reset row. */
export function CustomizePopover(host)
{
    const context = buildContext(host);
    rebuild(context);
    // Rows are rebuilt mid-click; keep the click from reaching the menu's outside-click close.
    context.menuNode.addEventListener(DomEvent.Click, event => event.stopPropagation());
    MakeReorderable(context.menuNode, {
        itemSelector: customize.rowSelector,
        handle: customize.handleSelector,
        axis: customize.axis,
        onMove: (from, to) => context.move(from, to),
    });
    return context.menuNode;
}

/** Opens Customize toolbar under the anchor, or closes it when it is already open there. */
export function OpenCustomize(anchor, host)
{
    if (OpenMenuAnchor() === anchor)
    {
        CloseMenu();
        return;
    }
    CloseMenu();
    anchor.dataset[kit.menu.anchorDataKey] = kit.menu.anchorDataValue;
    PlaceMenu(CustomizePopover(host), anchor, true);
    AnchorMenu(anchor);
}
