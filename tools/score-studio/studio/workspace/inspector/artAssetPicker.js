// Searchable cross-category visual asset picker for the Card Art Studio:
// displays active target layer + current asset, filters by All/Background/Object/Effect/Symbol/Cue,
// paginates smoothly, previews on hover, supports drag-and-drop, and offers Reload / Fetch art.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ArtAssetCatalog } from '../../cardArtRows.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { BuildArtSourceBar } from './artSourceBar.js';

const { tags, studioSections } = inspector;
const { art } = studioSections;
const { inputTypes, modal: artModal } = art;
const {
    classes,
    canvas: canvasCfg,
    cssParts,
    events,
    glyphs,
    textKeys: Keys,
    units,
} = artStudio;
const ALL_CATEGORY = artStudio.assetCategories[canvasCfg.zero];

function categoryLabel(category)
{
    return StudioText(artStudio.categoryTextPrefix + category);
}

function fallbackSvgFor(kind)
{
    return glyphs.categoryFallbackSvgs[kind] || glyphs.categoryFallbackSvgs[ALL_CATEGORY];
}

function versionedUrl(url, version)
{
    if (!url || !version)
    {
        return url;
    }
    const joiner = url.includes(canvasCfg.queryPrefix)
        ? canvasCfg.cacheBustJoin
        : canvasCfg.cacheBustQuery;
    return url + joiner + version;
}

function buildTargetBar(row, onPickAsset)
{
    const bar = El(tags.div, classes.pickerTargetBar);
    const activeAsset = row.asset?.name || StudioText(Keys.none);
    const label = El(
        tags.span,
        classes.pickerTargetName,
        StudioText(Keys.pickerTarget, { layer: row.label, asset: activeAsset }),
    );
    bar.append(label);
    if (!row.isCustom && row.asset?.value !== null)
    {
        const resetBtn = El(tags.button, inspector.classes.toolButton, StudioText(Keys.useDefault));
        resetBtn.type = inputTypes.button;
        resetBtn.addEventListener(DomEvent.Click, () => onPickAsset(null, StudioText(Keys.useDefault)));
        bar.append(resetBtn);
    }
    return bar;
}

function buildMissingNotice(onReloadArt, onFetchArt)
{
    const notice = El(tags.div, classes.missingNotice);
    notice.hidden = true;
    const text = El(tags.span, '', StudioText(Keys.missingArtNotice));
    const actions = El(tags.div, classes.missingActions);
    const reloadBtn = El(
        tags.button,
        inspector.classes.toolButton,
        [glyphs.reload, StudioText(Keys.reloadArt)].join(units.space),
    );
    reloadBtn.type = inputTypes.button;
    reloadBtn.title = StudioText(Keys.reloadArtTip);
    reloadBtn.addEventListener(DomEvent.Click, () => onReloadArt?.(reloadBtn));

    const fetchBtn = El(
        tags.button,
        inspector.classes.toolButton,
        [glyphs.fetch, StudioText(Keys.fetchArt)].join(units.space),
    );
    fetchBtn.type = inputTypes.button;
    fetchBtn.addEventListener(DomEvent.Click, () => onFetchArt?.(fetchBtn));

    actions.append(reloadBtn, fetchBtn);
    notice.append(text, actions);
    return notice;
}

/** Builds the searchable, cross-category, drag-and-drop visual asset drawer for a layer. */
export function BuildVisualAssetPicker({
    row,
    state,
    artVersion = canvasCfg.zero,
    onPickAsset,
    onApplyCustomSource,
    onUploadError,
    onHoverPreview,
    onReloadArt,
    onFetchArt,
    onSwitchToControls,
})
{
    const container = El(tags.div);
    const targetBar = buildTargetBar(row, onPickAsset);
    if (row.isComponent && !row.supportsArt)
    {
        const empty = El(tags.div, classes.componentEmpty);
        empty.append(El(
            tags.div,
            inspector.classes.muted,
            StudioText(Keys.componentNoAssets, { layer: row.label }),
        ));
        if (onSwitchToControls)
        {
            const openBtn = El(
                tags.button,
                inspector.classes.toolButton,
                StudioText(Keys.editTransformBtn),
            );
            openBtn.type = inputTypes.button;
            openBtn.addEventListener(DomEvent.Click, onSwitchToControls);
            empty.append(openBtn);
        }
        container.append(targetBar, empty);
        return container;
    }
    const sourceBar = BuildArtSourceBar({
        currentSource: row.asset?.effectiveId || '',
        onApplySource: (source) =>
            (onApplyCustomSource || onPickAsset)(source, source || StudioText(Keys.useDefault)),
        onUploadError,
    });
    const hint = El(tags.div, inspector.classes.muted, StudioText(Keys.dragHint));
    const missingNotice = buildMissingNotice(onReloadArt, onFetchArt);
    const catRow = El(tags.div, classes.assetCatRow);
    const search = El(tags.input, artModal.artSearchClass);
    search.type = inputTypes.search;
    search.placeholder = StudioText(Keys.assetSearch);
    search.value = state.query;
    const grid = El(tags.div, artModal.artGridClass);
    const footer = El(tags.div);

    const catalog = ArtAssetCatalog();

    function drawCategories()
    {
        catRow.replaceChildren();
        for (const cat of artStudio.assetCategories)
        {
            const btn = El(tags.button, classes.assetCatBtn, categoryLabel(cat));
            btn.type = inputTypes.button;
            btn.classList.toggle(classes.chipActive, state.category === cat);
            btn.addEventListener(DomEvent.Click, () =>
            {
                state.category = cat;
                state.limit = artStudio.pickerPageSize;
                drawCategories();
                drawGrid();
            });
            catRow.append(btn);
        }
    }

    function filteredEntries()
    {
        const term = search.value.trim().toLowerCase();
        state.query = search.value;
        const base = state.category === ALL_CATEGORY
            ? catalog
            : catalog.filter((entry) => entry.kind === state.category);
        if (!term)
        {
            return base;
        }
        return base.filter((entry) =>
            entry.name.toLowerCase().includes(term)
            || entry.id.toLowerCase().includes(term)
            || entry.kind.toLowerCase().includes(term));
    }

    function isChoiceActive(choice, effectiveVisible)
    {
        if (choice.value === null)
        {
            return !row.isCustom && row.asset.value === null && !effectiveVisible;
        }
        return choice.value === row.asset.value || choice.value === row.asset.effectiveId;
    }

    function buildTile(choice, effectiveVisible)
    {
        const tile = El(tags.button, artModal.artTileClass);
        tile.type = inputTypes.button;
        tile.title = choice.hint
            ? choice.label + cssParts.openParen + choice.hint + cssParts.closeParen
            : choice.label;
        const active = isChoiceActive(choice, effectiveVisible);
        tile.classList.toggle(artModal.layerSelectedClass, active);
        if (choice.value)
        {
            tile.draggable = true;
            tile.addEventListener(events.dragStart, (event) =>
            {
                event.dataTransfer?.setData(canvasCfg.dragAssetMime, choice.value);
                event.dataTransfer?.setData(canvasCfg.dragTextMime, choice.value);
            });
        }
        const thumbWrap = El(tags.div, classes.tileThumbWrap);
        const fallback = El(tags.span, classes.tileFallback);
        fallback.innerHTML = fallbackSvgFor(choice.kind);
        fallback.hidden = true;
        const thumb = El(tags.image, artModal.artTileThumbClass);
        thumb.alt = art.thumbAlt;
        thumb.addEventListener(events.error, () =>
        {
            thumb.hidden = true;
            fallback.hidden = false;
            missingNotice.hidden = false;
        });
        if (choice.thumbUrl)
        {
            thumb.src = versionedUrl(choice.thumbUrl, artVersion);
        }
        else
        {
            thumb.hidden = true;
            fallback.hidden = false;
        }
        thumbWrap.append(thumb, fallback);
        if (active)
        {
            const badge = El(tags.span, classes.tileActiveMark, glyphs.check);
            badge.title = StudioText(Keys.tileActiveMark);
            thumbWrap.append(badge);
        }
        const name = El(tags.span, artModal.artTileNameClass, choice.label);
        tile.append(thumbWrap, name);
        tile.addEventListener(kit.events.pointerEnter, () =>
            onHoverPreview({ layerId: row.layerId, assetId: choice.value }));
        tile.addEventListener(kit.events.pointerLeave, () => onHoverPreview(null));
        tile.addEventListener(DomEvent.Click, () =>
        {
            onHoverPreview(null);
            onPickAsset(choice.value, choice.label, choice.thumbUrl);
        });
        return tile;
    }

    function drawGrid()
    {
        grid.replaceChildren();
        footer.replaceChildren();
        const matches = filteredEntries();
        const visible = matches.slice(canvasCfg.zero, state.limit);
        const effectiveVisible = Boolean(row.asset.effectiveId)
            && visible.some((entry) => entry.id === row.asset.effectiveId);
        const defaultEntry = row.asset.choices[canvasCfg.zero];
        if (!row.isCustom && defaultEntry && defaultEntry.value === null && !state.query.trim())
        {
            grid.append(buildTile(defaultEntry, effectiveVisible));
        }
        for (const entry of visible)
        {
            grid.append(buildTile({
                value: entry.id,
                label: entry.name,
                kind: entry.kind,
                hint: [entry.id, entry.kind].join(units.hintJoin),
                thumbUrl: entry.thumbUrl,
            }, effectiveVisible));
        }
        const remaining = matches.length - visible.length;
        if (remaining > canvasCfg.zero)
        {
            const moreBtn = El(
                tags.button,
                classes.loadMoreBtn,
                StudioText(Keys.loadMore, { remaining }),
            );
            moreBtn.type = inputTypes.button;
            moreBtn.addEventListener(DomEvent.Click, () =>
            {
                state.limit += artStudio.pickerPageSize;
                drawGrid();
            });
            footer.append(moreBtn);
        }
    }

    search.addEventListener(DomEvent.Input, () =>
    {
        state.limit = artStudio.pickerPageSize;
        drawGrid();
    });
    drawCategories();
    drawGrid();
    container.append(targetBar, sourceBar, hint, missingNotice, catRow, search, grid, footer);
    return container;
}
