// The pencil's menu: tick the parts a section shows and, where the section allows it, move them
// up or down. Each click applies and is remembered; Reset brings the defaults back.
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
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
import {
    EnableMenuKeys,
    FocusEntryAt,
    FocusedEntryIndex,
    MarkMenuEntries,
} from '../kit/menuKeys.js';
import { WorkspaceToast } from '../kit/toast.js';
import { TitleOf } from '../panels/panelsContext.js';
import { GetPanels } from '../panels/panelsStore.js';
import { BasicsRows } from './cardViewModel.js';
import { ResetShownParts, SetShownParts, ShownParts } from './inspectorState.js';
import { MovePart, PartRows, PartsAreOrdered, TogglePart } from './sectionParts.js';

const { tags } = kit;
const { classes: menuClasses } = kit.menu;
const SECTION_TEXT = 'workspaceInspector.section';

function words(key, tokens)
{
    return StudioText(`${SECTION_TEXT}.${key}`, tokens);
}

function partLabel(sectionId, card, partId)
{
    if (sectionId === inspector.ids.basics)
    {
        return BasicsRows(card, [partId])[0].label;
    }
    return words(`parts.${sectionId}.${partId}`);
}

function moveButton(glyph, tip, run)
{
    const button = El(tags.button, tools.menu.moveClass, glyph);
    button.title = tip;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
        run();
    });
    return button;
}

function moveButtons(sectionId, row, shown, refill)
{
    const holder = El(tags.span, '');
    const move = (delta) =>
    {
        SetShownParts(sectionId, MovePart(shown, row.id, delta));
        refill();
    };
    const up = moveButton(tools.menu.up, words('partsMoveUp'), () => move(-1));
    const down = moveButton(tools.menu.down, words('partsMoveDown'), () => move(1));
    up.disabled = !row.canUp;
    down.disabled = !row.canDown;
    holder.append(up, down);
    return holder;
}

function partRow(context, row, shown)
{
    const { sectionId, card, refill } = context;
    const label = partLabel(sectionId, card, row.id);
    const extra = PartsAreOrdered(sectionId) && row.shown
        ? moveButtons(sectionId, row, shown, refill)
        : undefined;
    return CheckRow(
        label,
        row.shown,
        () =>
        {
            SetShownParts(sectionId, TogglePart(sectionId, shown, row.id));
            WorkspaceToast(
                words(
                    row.shown
                        ? 'partsHidden'
                        : 'partsShown',
                    {
                        part: label,
                        name: TitleOf(GetPanels(), sectionId),
                    },
                ),
                null,
            );
            refill();
        },
        extra,
    );
}

function footerItem(label, tip, run)
{
    const item = El(tags.div, menuClasses.item, label);
    item.title = tip;
    item.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        CloseMenu();
        run();
    });
    return item;
}

function fillMenu(node, context)
{
    const { sectionId, onLayout } = context;
    const name = TitleOf(GetPanels(), sectionId);
    const shown = ShownParts(sectionId);
    node.replaceChildren(El(tags.div, menuClasses.head, words('partsHead', { name })));
    PartRows(sectionId, shown).forEach((row) => node.append(partRow(context, row, shown)));
    node.append(El(tags.hr));
    if (onLayout)
    {
        node.append(footerItem(words('layout'), words('layoutTip'), onLayout));
    }
    node.append(footerItem(
        words('partsReset'),
        words('partsResetTip', { name }),
        () =>
        {
            ResetShownParts(sectionId);
            WorkspaceToast(words('partsResetDone', { name }), null);
        },
    ));
}

// A tick redraws the rows; the focus stays on the row it was on.
function refillMenu(node, context)
{
    const focused = FocusedEntryIndex(node);
    fillMenu(node, context);
    MarkMenuEntries(node);
    FocusEntryAt(node, focused);
}

/** Opens (or closes, from a second click) the parts menu under the pencil. */
export function TogglePartsMenu(anchor, sectionId, card, onLayout)
{
    if (OpenMenuAnchor() === anchor)
    {
        CloseMenu();
        return;
    }
    CloseMenu();
    const node = El(tags.div, menuClasses.menu);
    const context = {
        sectionId,
        card,
        onLayout,
        refill: () => refillMenu(node, context),
    };
    fillMenu(node, context);
    PlaceMenu(node, anchor, true);
    AnchorMenu(anchor);
    EnableMenuKeys(node, anchor, CloseMenu);
}
