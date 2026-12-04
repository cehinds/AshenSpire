// The toolbar's pickers (content type, class), its layout variables and the kind options.
// Split from galleryToolbar.js with no change in behaviour.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { state } from './studioState.js';
import { StudioText } from '../studioText.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import { GalleryClasses } from './galleryClasses.js';
import { ClassPickerRows } from './galleryToolbarModel.js';
import { ContentCount } from './galleryContentKinds.js';
import { ListsContentOf } from './listsGallery.js';
import { GalleryKind } from '../workingContext.js';

const {
    layout,
    contentTypes,
    dropdown,
    textKeys,
} = toolbarConfig;

export function typeOf(contentId)
{
    return contentTypes.find(type => type.id === contentId);
}

export function typeRows()
{
    return contentTypes.map(type => ({
        id: type.id,
        label: StudioText(type.labelKey),
        meta: String(ContentCount(type.id)),
    }));
}

export function classRows()
{
    return ClassPickerRows(
        GalleryClasses(),
        {
            all: StudioText(textKeys.classAll),
            classless: StudioText(textKeys.classClassless),
        },
    );
}

export function node(tag, className = '')
{
    const created = document.createElement(tag);
    created.className = className;
    return created;
}

function pickerTexts(label)
{
    return {
        searchPlaceholder: label,
        emptyText: StudioText(textKeys.typePlaceholder),
    };
}

export function mountPicker(host, rows, selectedId, label, onPick)
{
    const picker = CreateSearchableDropdown({
        doc: document,
        items: rows,
        texts: pickerTexts(label),
        config: dropdown,
        initialIds: [selectedId],
        onSelectionChange: ids_ => ids_[0] && onPick(ids_[0]),
    });
    host.replaceChildren(picker.node);
}

export function applyLayout()
{
    const root = document.documentElement;
    for (const [name, variable] of Object.entries(layout.variables))
    {
        root.style.setProperty(variable, `${layout[name]}${layout.unit}`);
    }
}

export function kindOptions(galleryKey)
{
    const contentId = ListsContentOf(galleryKey);
    if (contentId === GalleryKind.Cards)
    {
        const types = [...new Set(state.cards.map(card => card.type).filter(Boolean))].sort();
        return types.map(type => ({
            id: type,
            label: type,
        }));
    }
    return contentId === GalleryKind.Items
        ? toolbarConfig.itemKinds.map(kind => ({
            id: kind,
            label: kind,
        }))
        : [];
}
