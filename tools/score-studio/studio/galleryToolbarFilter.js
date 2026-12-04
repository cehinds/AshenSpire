// The toolbar's filter model and the re-render of a gallery's current content.
// Split from galleryToolbar.js with no change in behaviour.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import {
    ResetGalleryOf,
    ToolbarFilterCount,
    ToolbarViewFor,
    ViewsFor,
} from './galleryToolbarModel.js';
import { ShowsAll } from './galleryContentKinds.js';
import {
    GalleriesToRedraw,
    GalleriesToReset,
} from './galleryAllSync.js';
import { RenderSections } from './gallerySections.js';
import { ListsContentOf, RenderLists, ShowsLists } from './listsGallery.js';
import { RenderCardsGrid } from './cardGallery.js';
import { RenderItemsGrid } from './itemsGallery.js';
import { ResetGalleryFilters } from './filterPanel.js';
import { GalleryKind } from '../workingContext.js';
import {
    classRows,
    kindOptions,
    typeRows,
} from './galleryToolbarPickers.js';

const {
    galleries,
    classes: classConfig,
} = toolbarConfig;

export function legacyCount(galleryKey)
{
    const badge = document.getElementById(galleries[galleryKey].filterCountId);
    return Number(badge?.textContent) || 0;
}

const galleryRedraw = {
    [GalleryKind.Cards]: RenderCardsGrid,
    [GalleryKind.Items]: RenderItemsGrid,
};

function allScope(galleryKey)
{
    return {
        showsAll: ShowsAll(galleryKey),
        ownGallery: ResetGalleryOf(ListsContentOf(galleryKey), galleryKey),
    };
}

function redrawGalleries(galleryKeys)
{
    galleryKeys.forEach(key => galleryRedraw[key]());
}

export function rerenderContent(galleryKey)
{
    if (ShowsAll(galleryKey))
    {
        redrawGalleries(GalleriesToRedraw(allScope(galleryKey)));
        RenderSections(galleryKey);
        return;
    }
    if (ShowsLists(galleryKey))
    {
        RenderLists(galleryKey);
        return;
    }
    if (ListsContentOf(galleryKey) === GalleryKind.Cards)
    {
        RenderCardsGrid();
        return;
    }
    RenderItemsGrid();
}

function clickLegacy(galleryKey)
{
    document.getElementById(galleries[galleryKey].filtersButtonId)?.click();
}

export function filterModel(galleryKey, toolbar)
{
    const view = () => ToolbarViewFor(ListsContentOf(galleryKey));
    return {
        get view()
        {
            return view();
        },
        kindOptions: () => kindOptions(galleryKey),
        typeOptions: () => typeRows(),
        currentType: () => ListsContentOf(galleryKey),
        pickType: toolbar.chooseType,
        classOptions: () => classRows(),
        currentClass: () => view().classId,
        pickClass: toolbar.chooseClass,
        setSort: (sortId) =>
        {
            ViewsFor(ListsContentOf(galleryKey)).forEach((each) =>
            {
                each.sort = sortId;
            });
            toolbar.afterChange();
        },
        toggleKind: (kindId, on) =>
        {
            const kinds = view().kinds;
            if (on)
            {
                kinds.add(kindId);
            }
            else
            {
                kinds.delete(kindId);
            }
            toolbar.afterChange();
        },
        openMoreFilters: () => clickLegacy(galleryKey),
        clearAll: () =>
        {
            ViewsFor(ListsContentOf(galleryKey)).forEach((fresh) =>
            {
                fresh.classId = classConfig.allId;
                fresh.sort = toolbarConfig.defaultSort;
                fresh.kinds.clear();
            });
            GalleriesToReset(allScope(galleryKey)).forEach(ResetGalleryFilters);
            toolbar.afterChange();
        },
        badgeCount: () => ToolbarFilterCount(view()) + legacyCount(galleryKey),
    };
}
