// The D header: the card's name, class and type on the left, the view menu, the lock and ⋮ on
// the right. The name renames the card; class and type are dropdowns; CP follows the score.
import layout from '../config/propertyLayout.json' with { type: 'json' };
import { ToggleInspectorLock } from '../gallery/galleryActions.js';
import { LayoutMenuItems } from './propertyLayout.js';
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
    InspectorPin,
    InspectorTarget,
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
import {
    FitHeader,
    HiddenDataTexts,
    KeepHeaderFitted,
    MarkPart,
    PartNode,
    PartKinds,
    TitleJoin,
} from '../kit/headerCollapse.js';

const { classes, attributes, glyphs, menu, fit } = inspector;
const { parts } = inspector.header;
const HEADER_ID = inspector.header.headerId;
const HEADER = 'workspaceInspector.header';
const [CLASS_FIELD, TYPE_FIELD] = menu.tightFields;

function markPart(node, id, kind = PartKinds.data)
{
    return MarkPart(node, id, kind);
}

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
        markPart(nameInput(card), parts.name),
        markPart(fieldButton(card, CLASS_FIELD), parts.class),
        markPart(
            El(DomTag.Span, classes.dSep, glyphs.separator),
            parts.class,
            PartKinds.decor,
        ),
        markPart(fieldButton(card, TYPE_FIELD), parts.type),
    );
    if (view.cp !== null)
    {
        identity.append(markPart(CpChip(headerText('cp', { cp: view.cp })), parts.cost));
    }
    return identity;
}

function viewButton()
{
    const button = El(DomTag.Button, classes.dView);
    button.append(`${ViewLabel(CurrentView())} `, El(DomTag.Span, classes.caret, glyphs.view));
    BindMenu(button, () => [...LayoutMenuItems(), ...ViewMenuItems()]);
    return markPart(button, parts.view);
}

function lockButton(name)
{
    const locked = Boolean(InspectorPin());
    const button = El(DomTag.Button, classes.lock + (locked ? ` ${classes.lockOn}` : ''));
    button.innerHTML = inspector.lockIcon;
    button.setAttribute(DomAttr.ariaPressed, String(locked));
    button.title = locked ? layout.words.lockTip : layout.words.lock + layout.space + name;
    button.setAttribute(DomAttr.ariaLabel, button.title);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ToggleInspectorLock(name);
    });
    return markPart(button, parts.lock);
}

function moreButton(card, head)
{
    const more = MenuButton();
    more.title = headerText('menuTip');
    BindMenu(more, () => CardMenuItems(card, more, head.classList.contains(classes.tight)));
    return markPart(more, parts.menu);
}

function rightOf(card, head)
{
    const right = El(DomTag.Div, classes.dRight);
    if (card)
    {
        right.append(moreButton(card, head));
    }
    return right;
}

// The card name is squeezed when its box is narrower than its text, or the identity is clipped.
function nameIsCramped(head)
{
    const identity = head.querySelector(inspector.selectors.dCard);
    const name = identity?.firstElementChild;
    if (!name)
    {
        return false;
    }
    const cutName = name.scrollWidth > name.clientWidth + fit.overlapSlackPx;
    return cutName || identity.scrollWidth > identity.clientWidth + fit.overlapSlackPx;
}

// The hidden parts' values go to the name's hover title, so nothing is lost.
function titleHiddenParts(head)
{
    const name = PartNode(head, parts.name);
    if (!name)
    {
        return;
    }
    const base = name.dataset.baseTitle ?? name.title;
    name.dataset.baseTitle = base;
    name.title = [base, ...HiddenDataTexts(head)].join(TitleJoin);
    const tight = HiddenDataTexts(head).length > 0;
    head.classList.toggle(classes.tight, tight);
}

const fitHooks = {
    isCramped: nameIsCramped,
    onFit: titleHiddenParts,
};

/** Hides whole header parts, lowest priority first, until the rest fit without squashing. */
export function FitDHead(head)
{
    FitHeader(head, HEADER_ID, fitHooks);
}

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
    const target = InspectorTarget();
    if (target)
    {
        const name = parts.identity.querySelector(DomTag.Input)?.value || target.id;
        parts.right.prepend(lockButton(name));
    }
    const designButton = inspector.header.showDesignButton
        ? [designQuickButton()]
        : [];
    head.append(parts.identity, ...designButton, viewButton(), parts.right);
    KeepHeaderFitted(head, HEADER_ID, fitHooks);
}
