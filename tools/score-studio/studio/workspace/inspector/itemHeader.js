// The D header for equipment: the item's name, kind and type on the left, the CP with its rank,
// and ⋮ with the item's tile actions on the right. The name renames the item; the type is a
// dropdown; the kind is shown but cannot change.
import inspector from '../config/inspector.json' with { type: 'json' };
import gallery from '../config/galleryConfig.js';
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { RenameSelectedItem } from '../../itemEdits.js';
import { TileMenuEntries } from '../gallery/galleryTileMenu.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ItemEdits } from './itemFieldEdits.js';
import { ItemHeader } from './itemViewModel.js';
import { InspectedItem } from './inspectorState.js';
import { RedrawInspector } from './inspectorRedraw.js';
import {
    PickField,
    ToastWithUndo,
    ValueButton,
} from './inspectorUi.js';

const { classes, attributes, glyphs, menu, item } = inspector;
const ITEM_TEXT = 'workspaceInspector.item';
const KIND_LABEL = menu.tightLabels.class;
const TYPE_LABEL = menu.tightLabels.type;
const SEPARATOR_ENTRY = '-';
const TIGHT_TIP_TEXT = 'workspaceInspector.header.tightTip';

function headerWords(key, tokens)
{
    return StudioText(`${ITEM_TEXT}.header.${key}`, tokens);
}

function renameTo(entry, name)
{
    if (!name || name === entry.name)
    {
        RedrawInspector();
        return;
    }
    RenameSelectedItem(name);
    WorkspaceToast(headerWords('renamed', { name }), null);
}

function nameInput(entry)
{
    const input = El(DomTag.Input, classes.nameEdit);
    input.value = entry.name;
    input.title = headerWords('nameTip');
    input.setAttribute(DomAttr.ariaLabel, headerWords('nameLabel'));
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            input.blur();
        }
        if (event.key === KeyName.Escape)
        {
            input.value = entry.name;
            input.blur();
        }
    });
    input.addEventListener(DomEvent.Change, () => renameTo(entry, input.value.trim()));
    return input;
}

// The kind cannot change, so it is plain text with its tip, not a button that does nothing.
function kindLabel(view)
{
    const label = El(DomTag.Span, item.kindLabelClasses);
    label.textContent = view.kindText;
    label.title = headerWords('kindTip', { kind: view.kindText });
    label.dataset[attributes.dataLabel] = KIND_LABEL;
    return label;
}

function pickType(anchor, row)
{
    PickField(anchor, row, (value) =>
    {
        if (value === row.value)
        {
            return;
        }
        ItemEdits[row.action](...row.args, value);
        ToastWithUndo(StudioText(`${ITEM_TEXT}.fields.changed`, {
            field: row.label,
            value: row.choices.find((choice) => choice.value === value)?.label ?? value,
        }));
    });
}

function typeButton(row)
{
    const button = ValueButton(
        row.text,
        headerWords('typeTip', { field: row.label, value: row.text }),
        (anchor) => pickType(anchor, row),
    );
    button.dataset[attributes.dataLabel] = TYPE_LABEL;
    return button;
}

// A click on the CP reads like a value, so it says what it is instead of folding the Inspector.
function cpChip(view)
{
    const cp = El(DomTag.Span, classes.cp, headerWords('cp', { cp: view.cp, rank: view.rankName }));
    cp.title = headerWords('cpTip');
    cp.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        WorkspaceToast(headerWords('cpTip'), null);
    });
    return cp;
}

function identityOf(entry)
{
    const view = ItemHeader(entry);
    const identity = El(DomTag.Div, classes.dCard);
    identity.append(nameInput(entry), kindLabel(view));
    if (view.typeRow)
    {
        identity.append(El(DomTag.Span, classes.dSep, glyphs.separator), typeButton(view.typeRow));
    }
    identity.append(cpChip(view));
    return identity;
}

// Delete asks once, in Studio's own confirm; the menu adds no second modal.
function menuEntries(entry)
{
    const row = {
        kind: gallery.kinds.item,
        id: entry.key,
    };
    return TileMenuEntries(row, null, item.hiddenMenuActions);
}

// A narrow header hides the type button, so the menu offers the type first.
function tightEntries(entry, anchor)
{
    const { typeRow: row } = ItemHeader(entry);
    if (!row)
    {
        return [];
    }
    return [
        {
            icon: glyphs.fieldIcon,
            label: `${row.label}: ${row.text}`,
            tip: StudioText(TIGHT_TIP_TEXT),
            run: () => pickType(anchor, row),
        },
        SEPARATOR_ENTRY,
    ];
}

function moreButton(entry, head)
{
    const more = MenuButton();
    more.title = headerWords('menuTip');
    BindMenu(
        more,
        () => [
            ...(head.classList.contains(classes.tight)
                ? tightEntries(entry, more)
                : []),
            ...menuEntries(entry),
        ],
    );
    return more;
}

/** The header's identity and right side for the inspected item (empty without one). */
export function ItemHeaderParts(head)
{
    const entry = InspectedItem();
    const right = El(DomTag.Div, classes.dRight);
    if (entry)
    {
        right.append(moreButton(entry, head));
    }
    return {
        identity: entry
            ? identityOf(entry)
            : El(DomTag.Div, classes.dCard),
        right,
    };
}
