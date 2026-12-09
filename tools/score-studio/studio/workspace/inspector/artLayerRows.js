// The Art layers rows of a card: for each layer a grip to reorder it, a thumbnail that opens the
// visual asset picker, Shown/Hidden toggle, background tint swatch (on background), and a tune
// button for inline opacity/rotation/size controls; then Reset to default layers.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ArtLayerColorPresets } from '../../cardArtRows.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El, Pixels } from '../kit/el.js';
import { MakeReorderable } from '../kit/reorder.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { BuildArtColorControl, CloseArtColorPopover } from './artColorPicker.js';
import { BuildArtNumericSlider } from './artNumericSlider.js';
import { PickRowValue, RowFrame } from './choiceRows.js';
import { ExplainWhenDisabled } from './disabledFeedback.js';
import { ValueButton } from './inspectorUi.js';

const { studioSections } = inspector;
const { art } = studioSections;
const Keys = art.textKeys;
const state = {
    focusLayer: null,
    openTuneLayer: null,
};

function stepOf(event)
{
    return event.altKey
        ? art.stepKeys[event.key]
        : undefined;
}

function gripNode(row, handlers)
{
    const grip = El(
        DomTag.Span,
        row.fixed
            ? art.gripFixedClass
            : art.gripClass,
    );
    grip.innerHTML = art.gripSvg;
    grip.title = row.gripTip;
    if (row.fixed)
    {
        return grip;
    }
    grip.tabIndex = art.gripTabIndex;
    grip.addEventListener(DomEvent.KeyDown, (event) =>
    {
        const step = stepOf(event);
        if (step === undefined)
        {
            return;
        }
        event.preventDefault();
        state.focusLayer = row.layerId;
        handlers.step(row, step);
    });
    return grip;
}

function thumbImage(row)
{
    const image = El(DomTag.Image, art.thumbClass);
    image.alt = art.thumbAlt;
    image.style.width = Pixels(art.thumbWidthPx);
    image.style.height = Pixels(art.thumbHeightPx);
    image.style.objectFit = art.thumbFit;
    image.addEventListener(DomEvent.Error, () =>
    {
        image.style.visibility = artStudio.canvas.visibilityHidden;
    });
    if (row.asset.thumbUrl)
    {
        image.src = row.asset.thumbUrl;
    }
    else
    {
        image.style.visibility = artStudio.canvas.visibilityHidden;
    }
    return image;
}

function assetButton(row, handlers)
{
    const open = (anchor) => ValuePicker(
        anchor,
        row.asset.choices,
        row.asset.value,
        (value) => handlers.asset(row, value),
        {
            placeholder: StudioText(Keys.assetSearch),
            showThumbs: true,
        },
    );
    const button = ValueButton('', row.asset.tip, open);
    button.classList.add(art.assetClass);
    button.style.flex = art.assetButtonFlex;
    button.style.width = art.assetButtonWidth;
    button.append(thumbImage(row));
    return button;
}

function shownButton(row, handlers, cell)
{
    const open = (anchor) => PickRowValue(anchor, row, { apply: handlers.shown });
    const button = ValueButton(row.text, row.tip, open);
    button.classList.add(art.shownClass);
    if (row.locked)
    {
        ExplainWhenDisabled(button, cell, row.tip);
    }
    return button;
}

function tintSwatchNode(tint)
{
    const isNone = tint.value === art.tintNoneValue;
    const dot = El(
        DomTag.Span,
        isNone
            ? [art.tintDotClass, art.tintNoneClass].join(kit.classSeparator)
            : art.tintDotClass,
    );
    if (!isNone)
    {
        dot.style.background = tint.effectiveColor
            || tint.defaultColor
            || art.tintAutoFallbackColor;
    }
    return dot;
}

function tintButton(row, handlers)
{
    const tint = row.backgroundTint;
    const open = (anchor) => ValuePicker(
        anchor,
        tint.choices,
        tint.value,
        (value) => handlers.tint(row, value),
        { placeholder: StudioText(Keys.tintSearch) },
    );
    const button = ValueButton('', tint.tip, open);
    button.classList.add(art.tintClass);
    button.append(tintSwatchNode(tint), El(DomTag.Span, '', tint.label));
    return button;
}

function colorSwatchesForLayer()
{
    const textPrefix = [
        studioSections.textPath,
        art.tintPresetPrefix,
    ].join(studioSections.pathSeparator);
    return ArtLayerColorPresets().map((preset) =>
    {
        const key = textPrefix + preset.id;
        const resolved = StudioText(key);
        return {
            value: preset.color,
            label: resolved === key
                ? preset.id
                : resolved,
        };
    });
}

function colorControlNode(row, handlers)
{
    if (row.isBackground && row.backgroundTint)
    {
        const tint = row.backgroundTint;
        const hexSwatches = tint.choices
            .filter((choice) => typeof choice.value === art.stringType && choice.value !== art.tintNoneValue)
            .map((choice) => (
                {
                    value: choice.value,
                    label: choice.label,
                }
            ));
        return BuildArtColorControl({
            label: StudioText(Keys.color),
            value: tint.value,
            displayColor: tint.effectiveColor || tint.defaultColor || art.tintAutoFallbackColor,
            defaultLabel: StudioText(Keys.tintAuto),
            resetValue: undefined,
            extraOptions: [
                {
                    value: undefined,
                    label: StudioText(Keys.tintAuto),
                    tip: StudioText(Keys.tintAutoFull),
                    swatch: tint.defaultColor || art.tintAutoFallbackColor,
                },
                {
                    value: art.tintNoneValue,
                    label: StudioText(Keys.tintNone),
                    tip: StudioText(Keys.tintNoneFull),
                    isNone: true,
                },
            ],
            swatches: hexSwatches,
            onLive: (val) => handlers.tintLive?.(row, val),
            onCommit: (val) => (handlers.tintCommit
                ? handlers.tintCommit(row, val)
                : handlers.tint(row, val)),
        }).rowEl;
    }
    return BuildArtColorControl({
        label: StudioText(Keys.color),
        value: row.transform.tintColor ?? null,
        defaultLabel: StudioText(Keys.colorDefault),
        resetValue: null,
        swatches: colorSwatchesForLayer(),
        onLive: (val) => handlers.transformLive?.(row, { tintColor: val }),
        onCommit: (val) => (handlers.colorCommit
            ? handlers.colorCommit(row, val)
            : handlers.transform(row, { tintColor: val })),
    }).rowEl;
}

function tunePanelNode(row, handlers)
{
    const { limits } = art;
    const transform = row.transform;
    const panel = El(DomTag.Div, art.tunePanelClass);
    const opacityPct = Math.round(transform.opacity * art.percentScale);
    const scalePct = Math.round(transform.scale * art.percentScale);
    panel.append(
        BuildArtNumericSlider({
            label: StudioText(Keys.opacity),
            min: limits.opacityMin,
            max: limits.opacityMax,
            step: limits.opacityStep,
            presets: artStudio.limits.opacity.presets,
            value: opacityPct,
            resetValue: Math.round(
                (row.defaultOpacity ?? art.defaultTransform.opacity) * art.percentScale,
            ),
            unit: art.percentUnit,
            onLive: (val) => handlers.transformLive?.(row, { opacity: val / art.percentScale }),
            onCommit: (val) => handlers.transform(row, { opacity: val / art.percentScale }),
        }).rowEl,
        BuildArtNumericSlider({
            label: StudioText(Keys.rotation),
            min: limits.rotationMin,
            max: limits.rotationMax,
            step: limits.rotationStep,
            presets: artStudio.limits.rotation.presets,
            value: Math.round(transform.rotation),
            resetValue: art.defaultTransform.rotation,
            unit: art.degreeUnit,
            onLive: (val) => handlers.transformLive?.(row, { rotation: val }),
            onCommit: (val) => handlers.transform(row, { rotation: val }),
        }).rowEl,
        BuildArtNumericSlider({
            label: StudioText(Keys.scale),
            min: limits.scaleMin,
            max: limits.scaleMax,
            step: limits.scaleStep,
            presets: artStudio.limits.scale.presets,
            value: scalePct,
            resetValue: art.percentScale,
            unit: art.percentUnit,
            onLive: (val) => handlers.transformLive?.(row, { scale: val / art.percentScale }),
            onCommit: (val) => handlers.transform(row, { scale: val / art.percentScale }),
        }).rowEl,
        colorControlNode(row, handlers),
    );
    const actions = El(DomTag.Div, art.tuneActionsClass);
    const resetBtn = El(DomTag.Button, inspector.classes.toolButton, StudioText(Keys.resetLayer));
    resetBtn.type = InputType.button;
    resetBtn.title = StudioText(Keys.resetLayerTip, { name: row.label });
    resetBtn.addEventListener(DomEvent.Click, () => handlers.resetLayer(row));
    const expandBtn = El(
        DomTag.Button,
        inspector.classes.toolButton,
        [art.expandGlyph, StudioText(Keys.customizeButton)].join(art.space),
    );
    expandBtn.type = InputType.button;
    expandBtn.title = StudioText(Keys.customizeTip);
    expandBtn.addEventListener(DomEvent.Click, () => handlers.customize(row.layerId));
    actions.append(resetBtn, expandBtn);
    panel.append(actions);
    return panel;
}

function tuneButton(row, onToggle)
{
    const button = El(DomTag.Button, art.tuneClass);
    button.type = InputType.button;
    button.innerHTML = art.tuneSvg;
    button.title = StudioText(Keys.tuneTip, { name: row.label });
    button.classList.toggle(art.tuneCustomClass, Boolean(row.hasTransform));
    button.classList.toggle(art.tuneActiveClass, state.openTuneLayer === row.layerId);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onToggle();
    });
    return button;
}

function sourceBadgeNode(row)
{
    if (!row.sourceLabel || row.source === artStudio.defaults.defaultSource)
    {
        return null;
    }
    const badgeClass = [
        artStudio.classes.sourceBadge,
        artStudio.canvas.statePrefix + row.source,
    ].join(kit.classSeparator);
    const badge = El(DomTag.Span, badgeClass, row.sourceLabel);
    badge.title = row.sourceTip || '';
    return badge;
}

function layerNode(row, layout, handlers)
{
    const { line, cell } = RowFrame(layout, row.label, row.tip);
    if (!row.fixed)
    {
        line.classList.add(art.rowClass);
    }
    line.dataset[kit.reorder.itemKeyDataKey] = row.layerId;
    const grip = gripNode(row, handlers);
    cell.append(grip, assetButton(row, handlers), shownButton(row, handlers, cell));
    if (row.backgroundTint)
    {
        cell.append(tintButton(row, handlers));
    }
    const badge = sourceBadgeNode(row);
    if (badge)
    {
        cell.append(badge);
    }
    let panel = state.openTuneLayer === row.layerId
        ? tunePanelNode(row, handlers)
        : null;
    const panelSelector = art.selectorDot + art.tunePanelClass;
    const activeSelector = art.selectorDot + art.tuneActiveClass;
    const toggleBtn = tuneButton(row, () =>
    {
        CloseArtColorPopover();
        if (state.openTuneLayer === row.layerId)
        {
            state.openTuneLayer = null;
            panel?.remove();
            panel = null;
            toggleBtn.classList.remove(art.tuneActiveClass);
            return;
        }
        line.parentElement?.querySelectorAll(panelSelector).forEach((node) => node.remove());
        line.parentElement?.querySelectorAll(activeSelector)
            .forEach((node) => node.classList.remove(art.tuneActiveClass));
        state.openTuneLayer = row.layerId;
        panel = tunePanelNode(row, handlers);
        line.after(panel);
        toggleBtn.classList.add(art.tuneActiveClass);
    });
    cell.append(toggleBtn);
    if (state.focusLayer === row.layerId)
    {
        state.focusLayer = null;
        requestAnimationFrame(() => grip.focus());
    }
    return panel
        ? [line, panel]
        : [line];
}

function resetNode(row, layout, handlers)
{
    const { line, cell } = RowFrame(layout, row.label, row.tip);
    const button = ValueButton(row.text, row.tip, () => handlers.reset(row));
    button.classList.add(art.resetClass);
    if (row.disabled)
    {
        ExplainWhenDisabled(button, cell, row.tip);
    }
    cell.append(button);
    return line;
}

/** Header button that opens the expanded Art Customization modal for the current card. */
export function ArtCustomizeHeaderButton(onOpen)
{
    const button = El(
        DomTag.Button,
        art.customizeButtonClass,
        [art.expandGlyph, StudioText(Keys.customizeButton)].join(art.space),
    );
    button.type = InputType.button;
    button.title = StudioText(Keys.customizeTip);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onOpen();
    });
    return button;
}

/**
 * The rows of the section: one per layer (with optional inline tune panel), then the Reset row.
 */
export function ArtLayerNodes(rows, resetRow, layout, handlers)
{
    const layers = rows.flatMap((row) => layerNode(row, layout, handlers));
    return [...layers, resetNode(resetRow, layout, handlers)];
}

function movedKeys(keys, from, to)
{
    const moved = [...keys];
    const [key] = moved.splice(from, 1);
    moved.splice(to, 0, key);
    return moved;
}

/** Lets the layer rows under the container be dragged by their grips; onOrder gets top-first ids. */
export function MakeArtLayersReorderable(container, onOrder)
{
    MakeReorderable(container, {
        itemSelector: art.rowSelector,
        handle: art.gripSelector,
        axis: art.axis,
        onMove: (from, to, keys) => onOrder(movedKeys(keys, from, to)),
    });
}
