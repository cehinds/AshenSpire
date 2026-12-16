// Row B's count, group and display controls (B9, B10a, B11): the item count text and one button
// that shows the grouping and the display, opening a picker for both.
import input from '../config/galleryInput.json' with { type: 'json' };
import { OpenSheet } from './spreadsheet.js';
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowBConfig.js';
import galleryViews from '../config/galleryViews.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { FoldMenuHeads } from '../kit/fold.js';
import { WorkspaceToast } from '../kit/toast.js';
import { AnchorMenu, CloseMenu, OpenMenuAnchor, PlaceMenu } from '../kit/menu.js';
import {
    ChooseDisplay,
    DisplayOf,
    GalleryFilterState,
    SetGrouped,
    ViewKey,
} from './galleryFilterState.js';
import { ViewOf } from './galleryViews.js';

const { classes, glyphs, ids, roles, textKeys, views } = rowB;
const SINGLE_ITEM = 1;
const NO_LABEL = '';
const SEPARATOR_ENTRY = '-';
const PICKED_GROUP = 'group';
const PICKED_DISPLAY = 'display';
// Which part of the picker was used last; the button shows that choice's icon.
let lastPicked = PICKED_DISPLAY;

function describe(choice, section)
{
    const base = `${section}.${choice.id}`;
    return {
        ...choice,
        label: StudioText(`${base}.label`),
        tip: StudioText(`${base}.tip`),
    };
}

/** The display choices { id, icon, label, tip } in order. */
export function DisplayChoices()
{
    return views.display.map(choice => describe(choice, textKeys.display));
}

/** The card size choices { id, icon, label, tip } in order: the Cards view's size rows. */
export function SizeChoices()
{
    return galleryViews.cardSizes.choices.map(choice => describe(choice, textKeys.display));
}

/** The grouping choices { id, icon, label, tip } in order. */
export function GroupChoices()
{
    return views.grouping.map(choice => describe(choice, textKeys.grouping));
}

/** The grouping choice that is current, as its id. */
export function GroupIdOf(grouped)
{
    return grouped
        ? views.grouping[0].id
        : views.grouping[1].id;
}

/** The count's words: "14 items", with "ordered by type" when the combined set is. */
export function CountText(count, state)
{
    const noun = StudioText(
        count === SINGLE_ITEM
            ? textKeys.countOne
            : textKeys.countMany,
        { count },
    );
    const ordered = !state.grouped && state.combinedByType
        ? StudioText(textKeys.orderedByType)
        : NO_LABEL;
    return noun + ordered;
}

function pickerTip(choice)
{
    return choice.tip
        ? StudioText(textKeys.pickerTip, {
            label: choice.label,
            tip: choice.tip,
        })
        : choice.label;
}

function buildPickerItem(choice, picked, onPick)
{
    const activeClass = picked
        ? ` ${classes.active}`
        : NO_LABEL;
    const item = El(DomTag.Div, classes.menuItem + activeClass);
    item.title = pickerTip(choice);
    item.setAttribute('role', roles.menuItemRadio);
    item.setAttribute(roles.ariaChecked, String(picked));
    item.append(
        El(DomTag.Span, classes.icon, choice.icon),
        El(DomTag.Span, NO_LABEL, choice.label),
        El(DomTag.Span, classes.hint, picked
            ? glyphs.check
            : NO_LABEL),
    );
    item.addEventListener(DomEvent.Click, () =>
    {
        CloseMenu();
        onPick(choice.id);
    });
    return item;
}

function buildPickerEntry(choice, current, onPick)
{
    if (choice === SEPARATOR_ENTRY)
    {
        return El(DomTag.HorizontalRule);
    }
    if (choice.head)
    {
        return El(DomTag.Div, kit.menu.classes.head, choice.head);
    }
    return buildPickerItem(choice, current.includes(choice.id), onPick);
}

/** A vertical dropdown: icon and name per row, the current choices ticked; heads group rows. */
export function IconPicker(anchor, choices, current, onPick)
{
    if (OpenMenuAnchor() === anchor)
    {
        CloseMenu();
        return;
    }
    CloseMenu();
    const menu = El(DomTag.Div, classes.iconPicker);
    menu.append(...choices.map(choice => buildPickerEntry(choice, current, onPick)));
    FoldMenuHeads(menu, `picker:${anchor.id}`);
    PlaceMenu(menu, anchor);
    AnchorMenu(anchor);
}

function changeGrouping(pickedId)
{
    const grouped = pickedId === views.grouping[0].id;
    SetGrouped(grouped);
    WorkspaceToast(StudioText(
        grouped
            ? textKeys.toastSections
            : textKeys.toastCombined,
    ));
}

function pickChoice(pickedId)
{
    if (pickedId === input.sheet.id)
    {
        OpenSheet();
        return;
    }
    if (pickedId.startsWith(views.groupPrefix))
    {
        lastPicked = PICKED_GROUP;
        changeGrouping(pickedId);
        return;
    }
    lastPicked = PICKED_DISPLAY;
    ChooseDisplay(ViewKey(), pickedId);
}

/** B11 with B10a inside: grouping, a separator, then the display; the button shows the icon of
 * the choice picked last. */
export function GroupAndDisplayButton()
{
    const { grouped } = GalleryFilterState();
    const groupId = GroupIdOf(grouped);
    const grouping = GroupChoices().find(choice => choice.id === groupId);
    const displays = DisplayChoices();
    const mode = DisplayOf(ViewKey());
    const display = displays.find(choice => choice.id === ViewOf(mode)) || displays[0];
    const button = El(DomTag.Button, classes.viewButton);
    const shownChoice = lastPicked === PICKED_GROUP
        ? grouping
        : display;
    button.append(
        El(
            DomTag.Span,
            classes.icon,
            shownChoice.icon,
        ),
        El(
            DomTag.Span,
            classes.caret,
            glyphs.caret,
        ),
    );
    button.title = StudioText(textKeys.viewTip, {
        group: grouping.label,
        display: display.label,
    });
    button.id = ids.viewButton;
    button.dataset[kit.menu.anchorDataKey] = kit.menu.anchorDataValue;
    const choices = [
        {
            head: StudioText(textKeys.groupHead),
        },
        ...GroupChoices(),
        SEPARATOR_ENTRY,
        {
            head: StudioText(textKeys.displayHead),
        },
        ...displays,
        input.sheet,
        SEPARATOR_ENTRY,
        {
            head: StudioText(galleryViews.cardSizes.headKey),
        },
        ...SizeChoices(),
    ];
    button.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        IconPicker(
            button,
            choices,
            [
                groupId,
                display.id,
                mode,
            ],
            pickChoice,
        );
    });
    return button;
}

/** Paints the count, and the All box's tip, and the display button into row B. */
export function RenderToolbarExtras(count)
{
    const state = GalleryFilterState();
    const countText = CountText(count, state);
    const countSlot = document.getElementById(ids.count);
    countSlot.textContent = countText;
    countSlot.hidden = false;
    document.getElementById(ids.selectAllText).textContent = StudioText(textKeys.selectAll);
    document.getElementById(ids.selectAllWrap).title = countText;
    const groupSlot = document.getElementById(ids.group);
    groupSlot.hidden = true;
    groupSlot.replaceChildren();
    document.getElementById(ids.display).replaceChildren(GroupAndDisplayButton());
}
