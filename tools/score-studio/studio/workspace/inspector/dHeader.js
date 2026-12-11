// The D header: the card's name, class and type on the left, the view menu, the lock and ⋮ on
// the right. The name renames the card; class and type are dropdowns; CP follows the score.
import inspector from '../config/inspector.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';
import { WorkspaceToast } from '../kit/toast.js';
import { CardMenuItems } from './cardMenu.js';
import { CardViewModel, BasicsRows } from './cardViewModel.js';
import { RenameCard } from './cardFieldEdits.js';
import {
    CurrentView,
    InspectedCard,
    InspectedKind,
    LockedCardId,
    SetLockedCardId,
    ShowsRecord,
} from './inspectorState.js';
import { CpChip, PickAndApply, ValueButton } from './inspectorUi.js';
import { ViewLabel, ViewMenuItems } from './dViews.js';
import { OpenDesignStudio } from './designStudioSurface.js';
import { RedrawInspector } from './inspectorRedraw.js';
import { ItemHeaderParts } from './itemHeader.js';
import { RecordHeaderParts } from './recordHeader.js';
import { CharacterHeaderParts } from '../character/characterHeader.js';
import { IsCharacterInspected } from '../character/characterInspector.js';
import { GalleryKind } from '../../../workingContext.js';

const { classes, attributes, glyphs, menu, fit } = inspector;
const HEADER = 'workspaceInspector.header';
const [CLASS_FIELD, TYPE_FIELD] = menu.tightFields;

function headerText(key, tokens)
{
    return StudioText(`${HEADER}.${key}`, tokens);
}

function fieldButton(card, fieldId)
{
    const [row] = BasicsRows(card, [fieldId]);
    const tip = headerText('fieldTip', {
        field: row.label,
        value: row.text,
    });
    const button = ValueButton(row.text, tip, (anchor) => PickAndApply(anchor, card, row));
    button.dataset[attributes.dataLabel] = menu.tightLabels[fieldId];
    return button;
}

function nameInput(card)
{
    const input = El(DomTag.Input, classes.nameEdit);
    input.value = card.name;
    input.title = headerText('nameTip');
    input.setAttribute(DomAttr.ariaLabel, headerText('nameLabel'));
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            input.blur();
        }
        if (event.key === KeyName.Escape)
        {
            input.value = card.name;
            input.blur();
        }
    });
    input.addEventListener(DomEvent.Change, () => renameTo(card, input.value.trim()));
    return input;
}

function renameTo(card, name)
{
    if (!name || name === card.name)
    {
        RedrawInspector();
        return;
    }
    RenameCard(card.id, name);
    WorkspaceToast(headerText('renamed', { name }), null);
}

function identityOf(card)
{
    const view = CardViewModel(card);
    const identity = El(DomTag.Div, classes.dCard);
    identity.append(
        nameInput(card),
        fieldButton(card, CLASS_FIELD),
        El(DomTag.Span, classes.dSep, glyphs.separator),
        fieldButton(card, TYPE_FIELD),
    );
    if (view.cp !== null)
    {
        identity.append(CpChip(headerText('cp', { cp: view.cp })));
    }
    return identity;
}

function viewButton()
{
    const button = El(DomTag.Button, classes.dView);
    button.append(`${ViewLabel(CurrentView())} `, El(DomTag.Span, classes.caret, glyphs.view));
    BindMenu(button, ViewMenuItems);
    return button;
}

function lockButton(card)
{
    const locked = LockedCardId() === card.id;
    const button = El(DomTag.Button, classes.lock + (locked ? ` ${classes.lockOn}` : ''));
    button.innerHTML = inspector.lockIcon;
    button.setAttribute(DomAttr.ariaPressed, String(locked));
    button.title = locked
        ? headerText('lockOnTip')
        : headerText('lockOffTip', { name: card.name });
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        SetLockedCardId(locked ? null : card.id);
        WorkspaceToast(
            locked
                ? headerText('unlocked')
                : headerText('locked', { name: card.name }),
            null,
        );
    });
    return button;
}

function moreButton(card, head)
{
    const more = MenuButton();
    more.title = headerText('menuTip');
    BindMenu(more, () => CardMenuItems(card, more, head.classList.contains(classes.tight)));
    return more;
}

function rightOf(card, head)
{
    const right = El(DomTag.Div, classes.dRight);
    if (card)
    {
        right.append(lockButton(card), moreButton(card, head));
    }
    return right;
}

/** Marks the header tight when the name has no room, which moves Class and Type to the menu. */
export function FitDHead(head)
{
    const identity = head.querySelector(inspector.selectors.dCard);
    if (!identity)
    {
        return;
    }
    head.classList.remove(classes.tight);
    const name = identity.firstElementChild;
    const cutName = Boolean(name) && name.scrollWidth > name.clientWidth + fit.overlapSlackPx;
    const overlaps = identity.scrollWidth > identity.clientWidth + fit.overlapSlackPx;
    head.classList.toggle(classes.tight, overlaps || cutName);
}

const headObserver = typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver((entries) => entries.forEach((entry) =>
    {
        if (!entry.target.isConnected)
        {
            headObserver.unobserve(entry.target);
            return;
        }
        FitDHead(entry.target);
    }));

// A card whose identity cannot be measured still gets its header, so the inspector draws.
function identityOrEmpty(card)
{
    try
    {
        return card
            ? identityOf(card)
            : El(DomTag.Div, classes.dCard);
    }
    catch (error)
    {
        console.error(card?.id, error);
        return El(DomTag.Div, classes.dCard);
    }
}

function cardParts(head)
{
    const card = InspectedCard();
    return {
        identity: identityOrEmpty(card),
        right: rightOf(card, head),
    };
}

function headerParts(head)
{
    if (IsCharacterInspected())
    {
        return CharacterHeaderParts();
    }
    if (ShowsRecord())
    {
        return RecordHeaderParts();
    }
    return InspectedKind() === GalleryKind.Items
        ? ItemHeaderParts(head)
        : cardParts(head);
}

function designQuickButton()
{
    const label = [
        designCfg.glyphs.design,
        StudioText(designCfg.textKeys.openDesign),
    ].join(designCfg.punctuation.space);
    const button = El(DomTag.Button, designCfg.classes.headerDesignBtn, label);
    button.type = InputType.button;
    button.title = StudioText(designCfg.textKeys.openDesignTip);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        OpenDesignStudio();
    });
    return button;
}

/** Fills the header element (the node head's .custom div) for the inspected card or item. */
export function RenderDHeader(head)
{
    head.classList.add(classes.dHead);
    const parts = headerParts(head);
    const designButton = inspector.header.showDesignButton
        ? [designQuickButton()]
        : [];
    head.append(parts.identity, ...designButton, viewButton(), parts.right);
    headObserver?.observe(head);
    queueMicrotask(() => FitDHead(head));
}
