// Layer stack rows (cohesive monochrome SVGs, drag-to-reorder, inline custom-layer rename,
// asset drop targets) and compact 2-column layer pill switcher for the Card Art Studio modal.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { MakeReorderable } from '../kit/reorder.js';
import { ValuePicker } from '../kit/valuePicker.js';

const { studioSections } = inspector;
const { art } = studioSections;
const { modal: artModal, defaultTransform } = art;
const {
    canvas: canvasCfg,
    classes,
    defaults,
    glyphs,
    textKeys: Keys,
    units,
} = artStudio;

function blendLabel(mode)
{
    return StudioText(artStudio.blendTextPrefix + mode);
}

function layerSummaryText(row)
{
    const parts = [];
    if (!row.value)
    {
        parts.push(StudioText(Keys.hidden));
    }
    const opacityPct = Math.round(row.transform.opacity * defaults.percentScale);
    const defaultPct = Math.round(
        (row.defaultOpacity ?? defaultTransform.opacity) * defaults.percentScale,
    );
    if (opacityPct !== defaultPct)
    {
        parts.push(opacityPct + units.percent);
    }
    if (row.transform.rotation !== defaults.rotation)
    {
        parts.push(Math.round(row.transform.rotation) + units.degree);
    }
    if (row.transform.scale !== defaults.scale)
    {
        parts.push(Math.round(row.transform.scale * defaults.percentScale) + units.percent);
    }
    if (row.transform.blendMode && row.transform.blendMode !== defaults.blendMode)
    {
        parts.push(blendLabel(row.transform.blendMode));
    }
    if (row.backgroundTint && row.backgroundTint.value !== undefined)
    {
        parts.push(row.backgroundTint.label);
    }
    return parts.join(art.summarySeparator);
}

function smallSvgButton(svgMarkup, title, onClick, active = false)
{
    const btn = El(DomTag.Button, inspector.classes.toolButton);
    btn.type = InputType.button;
    btn.innerHTML = svgMarkup;
    btn.title = title;
    btn.setAttribute(kit.menu.ariaLabelAttribute, title);
    btn.classList.toggle(classes.chipActive, active);
    btn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick();
    });
    return btn;
}

function startInlineRename(nameEl, row, onRename)
{
    const input = El(DomTag.Input, classes.layerNameInput);
    input.type = InputType.text;
    input.value = row.label;
    input.setAttribute(kit.menu.ariaLabelAttribute, StudioText(Keys.renameTip));
    let finished = false;

    function finish(commit)
    {
        if (finished)
        {
            return;
        }
        finished = true;
        const next = input.value.trim();
        input.replaceWith(nameEl);
        if (commit && next && next !== row.label)
        {
            onRename(row, next);
        }
    }

    input.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            event.stopPropagation();
            finish(true);
            return;
        }
        if (event.key === KeyName.Escape)
        {
            event.preventDefault();
            event.stopPropagation();
            finish(false);
        }
    });
    input.addEventListener(DomEvent.Blur, () => finish(true));
    nameEl.replaceWith(input);
    input.focus();
    input.select();
}

function buildNameNode(row, actions)
{
    const nameClass = row.isCustom
        ? [classes.layerName, classes.layerNameEditable].join(kit.classSeparator)
        : classes.layerName;
    const nameEl = El(DomTag.Span, nameClass, row.label);
    if (row.isCustom)
    {
        nameEl.title = StudioText(Keys.renameTip);
        nameEl.addEventListener(DomEvent.DoubleClick, (event) =>
        {
            event.stopPropagation();
            startInlineRename(nameEl, row, actions.rename);
        });
    }
    return nameEl;
}

/** Builds one layer stack item with monochrome SVG icons, drag grip, drop target & inline rename. */
export function BuildLayerItem(row, modalState, actions)
{
    const item = El(DomTag.Div, artModal.layerItemClass);
    const isPrimary = row.layerId === modalState.selectedLayerId;
    const isMulti = !isPrimary && Boolean(modalState.selectedIds?.includes(row.layerId));
    item.classList.toggle(artModal.layerSelectedClass, isPrimary);
    item.classList.toggle(classes.layerMulti, isMulti);
    item.classList.toggle(artModal.layerHiddenClass, !row.value);
    item.classList.toggle(classes.layerSolo, modalState.soloLayerId === row.layerId);
    item.classList.toggle(classes.layerLocked, Boolean(row.isLocked));
    item.classList.toggle(classes.layerComponent, Boolean(row.isComponent));
    item.classList.toggle(classes.layerChild, Boolean(row.parentId));
    if (!row.fixed)
    {
        item.classList.add(classes.layerReorderable);
        item.dataset[kit.reorder.itemKeyDataKey] = row.layerId;
    }
    item.addEventListener(DomEvent.Click, (event) =>
        actions.select(row.layerId, { shiftKey: Boolean(event.shiftKey || event.ctrlKey) }));
    item.addEventListener(DomEvent.PointerEnter, () => actions.hover(row.layerId));
    item.addEventListener(DomEvent.PointerLeave, () => actions.hover(null));

    if (!row.isComponent)
    {
        item.addEventListener(DomEvent.DragOver, (event) =>
        {
            event.preventDefault();
            item.classList.add(classes.layerRowDrop);
        });
        item.addEventListener(
            DomEvent.DragLeave,
            () => item.classList.remove(classes.layerRowDrop),
        );
        item.addEventListener(DomEvent.Drop, (event) =>
        {
            event.preventDefault();
            item.classList.remove(classes.layerRowDrop);
            const assetId = event.dataTransfer?.getData(canvasCfg.dragAssetMime)
                || event.dataTransfer?.getData(canvasCfg.dragTextMime);
            if (assetId)
            {
                actions.replaceAsset(row.layerId, assetId);
            }
        });
    }

    const grip = El(DomTag.Span, classes.layerGrip);
    if (!row.fixed)
    {
        grip.innerHTML = glyphs.gripSvg;
        grip.title = StudioText(Keys.reorderTip);
    }

    const thumb = El(DomTag.Image, art.thumbClass);
    thumb.alt = art.thumbAlt;
    thumb.addEventListener(DomEvent.Error, () =>
    {
        thumb.style.visibility = canvasCfg.visibilityHidden;
    });
    if (row.asset.thumbUrl)
    {
        const joiner = row.asset.thumbUrl.includes(canvasCfg.queryPrefix)
            ? canvasCfg.cacheBustJoin
            : canvasCfg.cacheBustQuery;
        thumb.src = modalState.artVersion
            ? row.asset.thumbUrl + joiner + modalState.artVersion
            : row.asset.thumbUrl;
    }
    else
    {
        thumb.style.visibility = canvasCfg.visibilityHidden;
    }

    const meta = El(DomTag.Div, artModal.layerMetaClass);
    const titleRow = El(DomTag.Div, classes.inlineRow);
    if (row.hasChildren)
    {
        const collapsed = Boolean(modalState.collapsedParents?.has(row.layerId));
        const toggle = El(
            DomTag.Button,
            classes.treeToggle,
            collapsed ? glyphs.chevronRight : glyphs.chevronOpen,
        );
        toggle.type = InputType.button;
        toggle.addEventListener(DomEvent.Click, (event) =>
        {
            event.stopPropagation();
            actions.toggleParent?.(row.layerId);
        });
        titleRow.append(toggle);
    }
    titleRow.append(buildNameNode(row, actions));
    const groupInfo = actions.groupOf?.(row.layerId);
    if (groupInfo)
    {
        titleRow.append(El(DomTag.Span, classes.layerGroupTag, groupInfo.name));
    }
    if (row.sourceLabel)
    {
        const badgeClass = [
            classes.sourceBadge,
            canvasCfg.statePrefix + row.source,
        ].join(kit.classSeparator);
        const badge = El(DomTag.Span, badgeClass, row.sourceLabel);
        badge.title = row.sourceTip || '';
        titleRow.append(badge);
    }
    meta.append(titleRow);
    const summary = layerSummaryText(row);
    if (summary)
    {
        meta.append(El(DomTag.Span, inspector.classes.muted, summary));
    }

    const controls = El(DomTag.Div, artModal.layerControlsClass);
    if (!row.locked)
    {
        controls.append(smallSvgButton(
            row.value
                ? glyphs.eyeOpenSvg
                : glyphs.eyeClosedSvg,
            row.tip,
            () => actions.toggleShown(row),
            !row.value,
        ));
    }
    if (!row.isBackground && !row.isComponent)
    {
        controls.append(smallSvgButton(
            glyphs.soloSvg,
            StudioText(Keys.soloTip),
            () => actions.toggleSolo(row.layerId),
            modalState.soloLayerId === row.layerId,
        ));
    }
    controls.append(smallSvgButton(
        row.isLocked
            ? glyphs.lockSvg
            : glyphs.unlockSvg,
        StudioText(Keys.lockTip),
        () => actions.toggleLock(row),
        row.isLocked,
    ));
    if (!row.fixed)
    {
        controls.append(
            smallSvgButton(glyphs.moveUpSvg, StudioText(Keys.moveUp), () =>
                actions.step(row, art.stepUp)),
            smallSvgButton(glyphs.moveDownSvg, StudioText(Keys.moveDown), () =>
                actions.step(row, art.stepDown)),
        );
    }
    if (!row.isComponent)
    {
        controls.append(
            smallSvgButton(glyphs.duplicateSvg, StudioText(Keys.duplicateTip), () =>
                actions.duplicate(row)),
            smallSvgButton(glyphs.copySvg, StudioText(Keys.copyLayerTip), () => actions.copy(row)),
        );
    }
    if (row.isCustom)
    {
        controls.append(smallSvgButton(glyphs.deleteSvg, StudioText(Keys.deleteTip), () =>
            actions.remove(row)));
    }

    if (row.isComponent)
    {
        item.append(grip, meta, controls);
    }
    else
    {
        item.append(grip, thumb, meta, controls);
    }
    return item;
}

function movedKeys(keys, from, to)
{
    const moved = [...keys];
    const [key] = moved.splice(from, canvasCfg.stepPositive);
    moved.splice(to, canvasCfg.zero, key);
    return moved;
}

/** Wires drag-to-reorder on the modal layer stack; onOrder receives top-first layer ids. */
export function BindModalLayerReorder(container, onOrder)
{
    MakeReorderable(container, {
        itemSelector: canvasCfg.layerReorderSelector,
        handle: canvasCfg.layerGripSelector,
        axis: canvasCfg.reorderAxis,
        onMove: (from, to, keys) => onOrder(movedKeys(keys, from, to)),
    });
}

/** Builds a Chrome-style single-row tab strip with a searchable overflow dropdown & + button. */
export function BuildLayerStrip(rows, modalState, onSelect, onAdd)
{
    const bar = El(DomTag.Div, classes.chromeTabBar);
    const overflowBtn = El(DomTag.Button, classes.chromeOverflowBtn, glyphs.chevronDown);
    overflowBtn.type = InputType.button;
    overflowBtn.title = StudioText(Keys.tabOverflowTip, { count: rows.length });
    overflowBtn.setAttribute(kit.menu.ariaLabelAttribute, overflowBtn.title);

    const list = El(DomTag.Div, classes.chromeTabList);
    const tabNodes = [];
    for (const row of rows)
    {
        const tab = El(DomTag.Button, classes.chromeTab);
        tab.type = InputType.button;
        tab.title = row.label;
        tab.classList.toggle(classes.chipActive, row.layerId === modalState.selectedLayerId);
        tab.classList.toggle(artModal.layerHiddenClass, !row.value);
        tab.append(El(DomTag.Span, classes.chromeTabLabel, row.label));
        tab.addEventListener(DomEvent.Click, (event) =>
            onSelect(row.layerId, { shiftKey: Boolean(event.shiftKey || event.ctrlKey) }));
        list.append(tab);
        tabNodes.push({ tab, row });
    }

    const addBtn = El(DomTag.Button, classes.chromeAddBtn, glyphs.add);
    addBtn.type = InputType.button;
    addBtn.title = StudioText(Keys.addLayerTip);
    addBtn.setAttribute(kit.menu.ariaLabelAttribute, addBtn.title);
    addBtn.addEventListener(DomEvent.Click, onAdd);

    overflowBtn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        const choices = rows.map((row) => ({
            value: row.layerId,
            label: row.parentId
                ? [glyphs.chevronRight, row.label].join(units.space)
                : row.label,
            hint: row.asset?.name || undefined,
        }));
        ValuePicker(
            overflowBtn,
            choices,
            modalState.selectedLayerId,
            (value) => onSelect(value),
            {
                searchable: true,
                searchPlaceholder: StudioText(Keys.tabSearch),
            },
        );
    });

    function fitTabs()
    {
        const width = list.clientWidth;
        if (!width)
        {
            return;
        }
        for (const entry of tabNodes)
        {
            entry.tab.hidden = false;
        }
        if (list.scrollWidth <= width)
        {
            return;
        }
        const activeIdx = tabNodes.findIndex((entry) =>
            entry.row.layerId === modalState.selectedLayerId);
        const pivot = activeIdx >= canvasCfg.zero ? activeIdx : canvasCfg.zero;
        const hideOrder = [
            ...tabNodes.slice(pivot + canvasCfg.stepPositive).reverse(),
            ...tabNodes.slice(canvasCfg.zero, pivot),
        ];
        let hiddenCount = canvasCfg.zero;
        for (const entry of hideOrder)
        {
            if (list.scrollWidth <= width)
            {
                break;
            }
            entry.tab.hidden = true;
            hiddenCount += canvasCfg.stepPositive;
        }
        if (hiddenCount > canvasCfg.zero)
        {
            overflowBtn.title = StudioText(Keys.tabOverflowTip, { count: hiddenCount });
        }
    }

    bar.append(overflowBtn, list, addBtn);
    if (globalThis.ResizeObserver)
    {
        const observer = new globalThis.ResizeObserver(() => fitTabs());
        observer.observe(list);
    }
    requestAnimationFrame(fitTabs);
    return bar;
}
