// The D header for equipment: the item's name, kind and type on the left, the CP with its rank,
// and ⋮ with the item's tile actions on the right. The name renames the item; the type is a
// dropdown; the kind is shown but cannot change.
import inspector from '../config/inspector.json' with { type: 'json' };
import gallery from '../config/gallery.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, KeyName } from '../../kit/dom.js';
import { RenameSelectedItem } from '../../itemEdits.js';
import { TileMenuEntries } from '../gallery/galleryTileMenu.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { RunAfterConfirm } from './confirmAction.js';
import { MenuButton } from '../kit/components.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ItemEdits } from './itemFieldEdits.js';
import { ItemHeader } from './itemViewModel.js';
import { InspectedItem } from './inspectorState.js';
import { RedrawInspector } from './inspectorRedraw.js';
import {
    CpChip,
    PickField,
    ToastWithUndo,
    ValueButton,
} from './inspectorUi.js';

const { classes, tags, attributes, glyphs, menu, item } = inspector;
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
    const input = El(tags.input, classes.nameEdit);
    input.value = entry.name;
    input.title = headerWords('nameTip');
    input.setAttribute(attributes.ariaLabel, headerWords('nameLabel'));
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

function kindButton(view)
{
    const button = ValueButton(
        view.kindText,
        headerWords('kindTip', { kind: view.kindText }),
        () => undefined,
    );
    button.disabled = true;
    button.dataset[attributes.dataLabel] = KIND_LABEL;
    return button;
}

function pickType(anchor, row)
{
    PickField(anchor, row, (value) =>
    {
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

function identityOf(entry)
{
    const view = ItemHeader(entry);
    const identity = El(tags.div, classes.dCard);
    identity.append(nameInput(entry), kindButton(view));
    if (view.typeRow)
    {
        identity.append(El(tags.span, classes.dSep, glyphs.separator), typeButton(view.typeRow));
    }
    const cp = CpChip(headerWords('cp', { cp: view.cp, rank: view.rankName }));
    cp.title = headerWords('cpTip');
    identity.append(cp);
    return identity;
}

function confirmedEntry(entry, menuEntry)
{
    if (!menuEntry.danger || !menuEntry.run)
    {
        return menuEntry;
    }
    return {
        ...menuEntry,
        run: RunAfterConfirm(item.confirmDelete, entry.name, menuEntry.run),
    };
}

function menuEntries(entry)
{
    const row = {
        kind: gallery.kinds.item,
        id: entry.key,
    };
    return TileMenuEntries(row, null, item.hiddenMenuActions)
        .map((menuEntry) => confirmedEntry(entry, menuEntry));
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
        true,
    );
    return more;
}

/** The header's identity and right side for the inspected item (empty without one). */
export function ItemHeaderParts(head)
{
    const entry = InspectedItem();
    const right = El(tags.div, classes.dRight);
    if (entry)
    {
        right.append(moreButton(entry, head));
    }
    return {
        identity: entry
            ? identityOf(entry)
            : El(tags.div, classes.dCard),
        right,
    };
}
