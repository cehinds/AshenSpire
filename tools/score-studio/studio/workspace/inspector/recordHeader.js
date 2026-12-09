// The D header for a record that is not a card or gear: its name, its kind and ⋮ with its tile
// actions. The name renames it; the kind is shown but cannot change.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { TileMenuEntries } from '../gallery/galleryTileMenu.js';
import { EditRecordField } from '../kinds/kindActions.js';
import { KindOf } from '../kinds/kindRegistry.js';
import { FindRecord } from '../kinds/kindRecords.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';
import { RedrawInspector } from './inspectorRedraw.js';
import { InspectedRecord } from './inspectorState.js';

const { classes, attributes, menu, record: layout } = inspector;
const HEADER_TEXT = 'workspaceInspector.record.header';
const KIND_LABEL = menu.tightLabels.class;

function headerWords(key, tokens)
{
    return StudioText(`${HEADER_TEXT}.${key}`, tokens);
}

function renameTo(target, record, name)
{
    const field = KindOf(target.kind).fields.find(
        candidate => candidate.id === KindOf(target.kind).source.nameField,
    );
    if (!name || name === record.name || !EditRecordField(target.kind, target.id, field, name))
    {
        RedrawInspector();
    }
}

function nameInput(target, record)
{
    const input = El(DomTag.Input, classes.nameEdit);
    input.value = record.name;
    input.disabled = Boolean(record.builtin);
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
            input.value = record.name;
            input.blur();
        }
    });
    input.addEventListener(DomEvent.Change, () => renameTo(target, record, input.value.trim()));
    return input;
}

function kindLabel(target)
{
    const label = El(DomTag.Span, layout.kindLabelClasses);
    label.textContent = StudioText(`workspaceGallery.badge.${target.kind}`);
    label.title = headerWords('kindTip');
    label.dataset[attributes.dataLabel] = KIND_LABEL;
    return label;
}

function moreButton(target)
{
    const more = MenuButton();
    more.title = headerWords('menuTip');
    BindMenu(
        more,
        () => TileMenuEntries(target, null, layout.hiddenMenuActions),
    );
    return more;
}

/** The header's identity and right side for the inspected record (empty without one). */
export function RecordHeaderParts()
{
    const target = InspectedRecord();
    const record = target && FindRecord(target.kind, target.id);
    const identity = El(DomTag.Div, classes.dCard);
    const right = El(DomTag.Div, classes.dRight);
    if (!record)
    {
        return {
            identity,
            right,
        };
    }
    identity.append(nameInput(target, record), kindLabel(target));
    right.append(moreButton(target));
    return {
        identity,
        right,
    };
}
