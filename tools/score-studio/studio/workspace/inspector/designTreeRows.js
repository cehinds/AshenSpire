// Tree row builders for the unified Design Studio middle column:
// clear THIS CARD vs GLOBAL section headers, Global Overlay Rule rows, and the Icon Rail row.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { FormatMatchCount } from './designOverlayModel.js';

const { tags, studioSections } = inspector;
const { inputTypes, modal: artModal } = studioSections.art;
const {
    classes,
    domEvents,
    externalTextKeys: ExtKeys,
    glyphs,
    matchKinds,
    punctuation,
    scopes,
    textKeys: Keys,
} = designCfg;
const { canvas: canvasCfg, classes: artClasses, events: artEvents, glyphs: artGlyphs } = artStudio;

function joinClasses(...parts)
{
    return parts.filter(Boolean).join(punctuation.space);
}

function smallSvgButton(svgMarkup, title, onClick, active = false)
{
    const btn = El(tags.button, inspector.classes.toolButton);
    btn.type = inputTypes.button;
    btn.innerHTML = svgMarkup;
    btn.title = title;
    btn.classList.toggle(artClasses.chipActive, active);
    btn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick();
    });
    return btn;
}

/** Builds a middle-column section header with a clear THIS CARD or GLOBAL scope badge. */
export function BuildSectionHeader(title, scopeKind, actionNodes = [])
{
    const head = El(tags.div, classes.sectionHead);
    const left = El(tags.div, artClasses.inlineRow);
    left.append(El(tags.span, artModal.panelHeadClass, title));
    if (scopeKind)
    {
        const isGlobal = scopeKind === scopes.global;
        const badge = El(
            tags.span,
            joinClasses(classes.scopeTag, isGlobal ? classes.scopeGlobal : classes.scopeCard),
            StudioText(isGlobal ? Keys.scopeGlobal : Keys.scopeThisCard),
        );
        left.append(badge);
    }
    const right = El(tags.div, classes.sectionActions);
    right.append(...actionNodes);
    head.append(left, right);
    return head;
}

/** Builds one Global Overlay Rule row with thumbnail, match pill, eye/reorder/duplicate/delete, and asset drop. */
export function BuildOverlayRuleItem(row, isSelected, actions)
{
    const item = El(tags.div, joinClasses(artModal.layerItemClass, classes.overlayRuleRow));
    item.dataset.overlayLayerId = row.layerId;
    item.classList.toggle(artModal.layerSelectedClass, isSelected);
    item.classList.toggle(artModal.layerHiddenClass, !row.value);
    item.classList.toggle(classes.overlayRuleUnmatched, !row.matchesActive);

    const thumbWrap = El(tags.div, artModal.layerThumbWrapClass);
    if (row.asset?.thumbUrl)
    {
        const img = El(tags.image, artModal.layerThumbClass);
        img.alt = '';
        img.addEventListener(domEvents.error, () =>
        {
            img.remove();
            thumbWrap.innerHTML = artGlyphs.categoryFallbackSvgs.effect;
        });
        img.src = row.asset.thumbUrl;
        thumbWrap.append(img);
    }
    else
    {
        thumbWrap.innerHTML = artGlyphs.categoryFallbackSvgs.effect;
    }

    const meta = El(tags.div, artModal.layerMetaClass);
    const titleRow = El(tags.div, artModal.layerTitleRowClass);
    titleRow.append(El(tags.span, artClasses.layerName, row.label));
    const countPill = El(
        tags.span,
        row.matchCount
            ? classes.matchBadge
            : joinClasses(classes.matchBadge, classes.matchZero),
        FormatMatchCount(row.matchCount, row.isItems),
    );
    if (row.matchedNames?.length)
    {
        countPill.title = StudioText(Keys.allMatchesTitle, {
            list: row.matchedNames.join(punctuation.commaSpace),
        });
    }
    titleRow.append(countPill);

    const matchDesc = row.rule.matchKind === matchKinds.default
        ? StudioText(Keys.matchValueAll)
        : [
            row.rule.matchKind,
            row.rule.matchValue || punctuation.emDash,
        ].join(punctuation.colonSpace);
    const sub = El(tags.div, artModal.layerSubClass, matchDesc);

    const controls = El(tags.div, artModal.layerActionsClass);
    const eyeBtn = smallSvgButton(
        row.value ? artGlyphs.eyeOpenSvg : artGlyphs.eyeClosedSvg,
        StudioText(ExtKeys.layerOn),
        () => actions.toggleEnabled(row),
        row.value,
    );
    const upBtn = smallSvgButton(
        artGlyphs.moveUpSvg,
        StudioText(ExtKeys.artMoveUp),
        () => actions.move(row, -1),
    );
    upBtn.disabled = row.overlayIndex === 0;
    const downBtn = smallSvgButton(
        artGlyphs.moveDownSvg,
        StudioText(ExtKeys.artMoveDown),
        () => actions.move(row, 1),
    );
    downBtn.disabled = row.overlayIndex >= actions.totalCount - 1;
    const dupBtn = smallSvgButton(
        artGlyphs.duplicateSvg,
        StudioText(ExtKeys.artDuplicateTip),
        () => actions.duplicate(row),
    );
    const delBtn = smallSvgButton(
        artGlyphs.deleteSvg,
        StudioText(ExtKeys.artDeleteTip),
        () => actions.remove(row),
    );
    controls.append(eyeBtn, upBtn, downBtn, dupBtn, delBtn);

    meta.append(titleRow, sub, controls);
    item.append(thumbWrap, meta);

    item.addEventListener(DomEvent.Click, () => actions.select(row.layerId));
    item.addEventListener(artEvents.dragOver, (event) =>
    {
        if (event.dataTransfer?.types?.includes(canvasCfg.dragAssetMime))
        {
            event.preventDefault();
            item.classList.add(artClasses.layerRowDrop);
        }
    });
    item.addEventListener(artEvents.dragLeave, () => item.classList.remove(artClasses.layerRowDrop));
    item.addEventListener(artEvents.drop, (event) =>
    {
        item.classList.remove(artClasses.layerRowDrop);
        const assetId = event.dataTransfer?.getData(canvasCfg.dragAssetMime);
        if (assetId)
        {
            event.preventDefault();
            actions.replaceAsset(row, assetId);
        }
    });
    return item;
}

/** Builds the clickable Global Card Icon Rail row in the unified Design Studio tree. */
export function BuildIconRailTreeItem(controller, isSelected, onSelect)
{
    const item = El(tags.div, joinClasses(artModal.layerItemClass, classes.iconRailRow));
    item.dataset.designNode = designCfg.prefixes.iconRail;
    item.classList.toggle(artModal.layerSelectedClass, isSelected);

    const iconWrap = El(tags.div, artModal.layerThumbWrapClass, glyphs.iconRail);
    const meta = El(tags.div, artModal.layerMetaClass);
    const titleRow = El(tags.div, artModal.layerTitleRowClass);
    titleRow.append(El(tags.span, artClasses.layerName, StudioText(Keys.iconRailRowTitle)));
    if (controller.IsDirty())
    {
        titleRow.append(El(tags.span, classes.dirtyBadge, punctuation.bullet));
    }
    const sub = El(
        tags.div,
        artModal.layerSubClass,
        StudioText(Keys.iconRailRowSub, { template: controller.TemplateName() }),
    );
    meta.append(titleRow, sub);
    item.append(iconWrap, meta);
    item.addEventListener(DomEvent.Click, () => onSelect());
    return item;
}
