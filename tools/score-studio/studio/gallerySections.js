// The grouped gallery: Loadouts, Decks, Cards and Equipment as sections, each a row of tiles with
// its "+ New" tile first. The card grid itself moves into the Cards section so every card hook
// keeps working; the other sections draw their own tiles.
import sectionConfig from './gallerySections.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { StudioText } from '../studioText.js';
import { CreateLoadout } from '../loadoutStore.js';
import { NewFromSection } from './newFromSection.js';
import { Capitalise } from './studioCore.js';
import { GalleryClassName } from './galleryClasses.js';
import {
    NotifyGalleryRendered,
    OnGalleryRendered,
} from './gallerySelection.js';
import { RunTileAction } from './kit/tileActions.js';
import { DomTag } from './kit/dom.js';
import {
    BuildGalleryTile,
    BuildNewTile,
    GalleryMetaText,
} from './galleryTile.js';
import { GetFilteredCards } from './cardGallery.js';
import {
    RenderItemCardPreview,
    RenderItemsGrid,
    SortedFilteredItems,
} from './itemsGallery.js';
import { RestoredItemSearch } from './galleryAllSync.js';
import { CreateLazyRenderer } from './kit/lazyRender.js';
import { CreateCoalescedRender } from './kit/coalescedRender.js';
import {
    ListTile,
    VisibleListRows,
} from './listsGallery.js';
import { ShowsAll } from './galleryContentKinds.js';

const {
    classes,
    sections,
} = sectionConfig;
const SELECTED_CLASS = 'is-selected';
let gridPlaceholder = null;
const observerOptions = { rootMargin: sectionConfig.preview.rootMargin };
const lazyPreviews = CreateLazyRenderer(
    typeof IntersectionObserver === 'function'
        ? callback => new IntersectionObserver(callback, observerOptions)
        : null,
);

const newActions = {
    newLoadout: () => CreateLoadout({ name: StudioText(sectionConfig.newLoadoutNameKey) }),
    newDeck: () => StudioUi[sectionConfig.deckFileUi]?.[sectionConfig.deckFileMethod]?.(),
    newGear: () => NewFromSection(sectionConfig.newGearSection),
};

function node(tag, className, text = '')
{
    const created = document.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
}

function cardsGrid()
{
    return document.getElementById(sectionConfig.cardsGridId);
}

function hostOf(galleryKey)
{
    const id = `${sectionConfig.hostIdPrefix}${galleryKey}`;
    const existing = document.getElementById(id);
    if (existing)
    {
        return existing;
    }
    const host = node(DomTag.Div, classes.host);
    host.id = id;
    host.hidden = true;
    cardsGrid().parentElement.append(host);
    return host;
}

function mountCardsGrid(section)
{
    const grid = cardsGrid();
    if (!gridPlaceholder)
    {
        gridPlaceholder = node(DomTag.Span, '');
        grid.before(gridPlaceholder);
    }
    section.append(grid);
}

function restoreCardsGrid()
{
    if (!gridPlaceholder)
    {
        return;
    }
    gridPlaceholder.replaceWith(cardsGrid());
    gridPlaceholder = null;
}

function classText(classId)
{
    return classId && classId !== sectionConfig.classlessId
        ? GalleryClassName(classId)
        : StudioText(sectionConfig.classlessKey);
}

// The item's card preview is drawn when its tile nears the viewport, one shared observer for all.
function itemArt(entry)
{
    const art = node(DomTag.Div, sectionConfig.preview.artClass);
    lazyPreviews.Watch(
        art,
        () => RenderItemCardPreview(
            entry,
            art,
            sectionConfig.preview.level,
        ),
    );
    return art;
}

function itemTile(entry, kind)
{
    const metaText = GalleryMetaText([
        classText(entry.class || entry.classId || entry.assignedClassId),
        Capitalise(entry.kind || ''),
        Capitalise(entry.rarity || ''),
    ]);
    return BuildGalleryTile({
        kind,
        id: entry.key,
        name: entry.name,
        metaText,
        artNode: itemArt(entry),
        className: entry.key === state.selectedItemKey
            ? SELECTED_CLASS
            : '',
        onOpen: () => RunTileAction(
            sectionConfig.editAction,
            {
                kind,
                id: entry.key,
                ids: [entry.key],
            },
        ),
    });
}

function newTileFor(section)
{
    return BuildNewTile(
        StudioText(section.newLabelKey),
        StudioText(section.newTipKey),
        newActions[section.newAction],
    );
}

function sectionTiles(galleryKey, section)
{
    const tiles = [];
    if (section.newAction)
    {
        tiles.push(newTileFor(section));
    }
    if (section.content === 'items')
    {
        tiles.push(...SortedFilteredItems().map(({ entry }) => itemTile(entry, section.tileKind)));
    }
    else
    {
        tiles.push(...VisibleListRows(galleryKey, section.content).map(ListTile));
    }
    return tiles;
}

function sectionCount(galleryKey, section)
{
    if (section.mountsGrid)
    {
        return GetFilteredCards().length;
    }
    return section.content === 'items'
        ? SortedFilteredItems().length
        : VisibleListRows(galleryKey, section.content).length;
}

function buildSection(galleryKey, section)
{
    const element = node(DomTag.Section, classes.section);
    const head = node(DomTag.Div, classes.head);
    head.append(
        node(DomTag.Span, '', StudioText(section.titleKey)),
        node(DomTag.Span, classes.count, String(sectionCount(galleryKey, section))),
    );
    element.append(head);
    if (section.mountsGrid)
    {
        mountCardsGrid(element);
        return element;
    }
    const tiles = node(DomTag.Div, classes.tiles);
    tiles.append(...sectionTiles(galleryKey, section));
    element.append(tiles);
    return element;
}

// Any grid that redraws (an item edited, a card renamed) asks for the sections to follow once.
const followRender = CreateCoalescedRender(() => drawSections(sectionConfig.gallery));

/** Draws the sections of a gallery that shows All; does nothing for any other choice. */
export function RenderSections(galleryKey)
{
    if (galleryKey === sectionConfig.gallery)
    {
        followRender.Run();
    }
}

function drawSections(galleryKey)
{
    if (galleryKey !== sectionConfig.gallery || !ShowsAll(galleryKey))
    {
        return;
    }
    const host = hostOf(galleryKey);
    lazyPreviews.Reset();
    host.hidden = false;
    host.replaceChildren(...sections.map(section => buildSection(galleryKey, section)));
    NotifyGalleryRendered();
}

/** Shows the sections when the gallery's choice is All, and puts the card grid back otherwise. */
export function SyncSections(galleryKey)
{
    if (galleryKey !== sectionConfig.gallery)
    {
        return;
    }
    if (ShowsAll(galleryKey))
    {
        RenderSections(galleryKey);
        return;
    }
    restoreCardsGrid();
    const host = document.getElementById(`${sectionConfig.hostIdPrefix}${galleryKey}`);
    if (host)
    {
        host.hidden = true;
        host.replaceChildren();
    }
}

/** Makes the sections follow every gallery redraw while the gallery shows All. */
export function Wire()
{
    OnGalleryRendered(() =>
    {
        if (ShowsAll(sectionConfig.gallery))
        {
            followRender.Request();
        }
    });
}

/** After a reload restores the Cards search, gives the All view's Items search the same query. */
export function RestoreSharedAllState(cardSearch)
{
    const itemSearch = document.getElementById(sectionConfig.itemSearchId);
    const restored = RestoredItemSearch({
        showsAll: ShowsAll(sectionConfig.gallery),
        cardSearch,
        itemSearch: itemSearch?.value,
    });
    if (restored === null || !itemSearch)
    {
        return;
    }
    itemSearch.value = restored;
    RenderItemsGrid();
    followRender.Request();
}
