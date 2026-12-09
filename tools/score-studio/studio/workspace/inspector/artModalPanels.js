// Transform, Appearance & Color, and Background Tint sections for the Card Art Studio modal.
// Every slider supports direct typing, live canvas sync, and live hover preview on presets.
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
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { BuildArtColorControl } from './artColorPicker.js';
import { BuildArtNumericSlider } from './artNumericSlider.js';

const { studioSections } = inspector;
const { art } = studioSections;
const { modal: artModal } = art;
const {
    canvas: canvasCfg,
    classes,
    defaults,
    glyphs,
    limits,
    textKeys: Keys,
    types,
    units,
} = artStudio;

function blendLabel(mode)
{
    return StudioText(artStudio.blendTextPrefix + mode);
}

function smallActionButton(glyph, title, onClick, active = false)
{
    const btn = El(DomTag.Button, inspector.classes.toolButton, glyph);
    btn.type = InputType.button;
    btn.title = title;
    btn.classList.toggle(classes.chipActive, active);
    btn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick();
    });
    return btn;
}

function previewTransform(handlers, layerId, buildPatch)
{
    return (value) => handlers.hoverPreview(value === null
        ? null
        : {
            layerId,
            transform: buildPatch(value),
        });
}

/**
 * Builds the Transform section (Opacity, Size/Scale X/Y, Offset X/Y, Rotate, nudges, flips).
 * Returns { node, syncTransform(transform) } so live canvas drags update inputs in real time.
 */
export function BuildTransformsSection(row, modalState, handlers)
{
    const section = El(DomTag.Div, artModal.transformGridClass);
    section.append(El(DomTag.Div, artModal.panelHeadClass, StudioText(Keys.transformsHead)));
    const transform = row.transform;
    const opacityPct = Math.round(transform.opacity * defaults.percentScale);
    const scalePct = Math.round(transform.scale * defaults.percentScale);
    const scaleXPct = Math.round((transform.scaleX ?? transform.scale) * defaults.percentScale);
    const scaleYPct = Math.round((transform.scaleY ?? transform.scale) * defaults.percentScale);
    const splitScale = modalState.splitScale
        || Math.abs(scaleXPct - scaleYPct) > canvasCfg.zero;

    const opacityCtrl = BuildArtNumericSlider({
        label: StudioText(Keys.opacity),
        ...limits.opacity,
        value: opacityPct,
        resetValue: Math.round((row.defaultOpacity ?? defaults.opacity) * defaults.percentScale),
        unit: units.percent,
        onLive: (val) => handlers.live({ opacity: val / defaults.percentScale }),
        onCommit: handlers.commit,
        onHover: previewTransform(handlers, row.layerId, (val) => (
            { opacity: val / defaults.percentScale }
        )),
    });
    const rotCtrl = BuildArtNumericSlider({
        label: StudioText(Keys.rotation),
        ...limits.rotation,
        value: Math.round(transform.rotation),
        resetValue: defaults.rotation,
        unit: units.degree,
        onLive: (val) => handlers.live({ rotation: val }),
        onCommit: handlers.commit,
        onHover: previewTransform(handlers, row.layerId, (val) => ({ rotation: val })),
    });
    const xCtrl = BuildArtNumericSlider({
        label: StudioText(Keys.offsetX),
        ...limits.offset,
        value: Math.round(transform.x),
        resetValue: defaults.x,
        unit: units.percent,
        onLive: (val) => handlers.live({ x: val }),
        onCommit: handlers.commit,
        onHover: previewTransform(handlers, row.layerId, (val) => ({ x: val })),
    });
    const yCtrl = BuildArtNumericSlider({
        label: StudioText(Keys.offsetY),
        ...limits.offset,
        value: Math.round(transform.y),
        resetValue: defaults.y,
        unit: units.percent,
        onLive: (val) => handlers.live({ y: val }),
        onCommit: handlers.commit,
        onHover: previewTransform(handlers, row.layerId, (val) => ({ y: val })),
    });

    const nudges = El(DomTag.Div, artModal.nudgeRowClass);
    for (const angle of limits.rotationNudges)
    {
        const label = angle + units.degree;
        nudges.append(smallActionButton(label, label, () =>
        {
            rotCtrl.setValue(angle);
            handlers.instant({ rotation: angle });
        }));
    }
    const centerText = StudioText(Keys.center);
    const flipHText = StudioText(Keys.flipH);
    const flipVText = StudioText(Keys.flipV);
    const unlinkText = StudioText(Keys.unlinkScale);
    nudges.append(
        smallActionButton(centerText, centerText, () =>
        {
            const baseLeft = row.box?.baseLeftPct ?? artStudio.canvas.centerPct;
            const baseTop = row.box?.baseTopPct ?? artStudio.canvas.centerPct;
            const targetX = row.isComponent
                ? defaults.x
                : Math.max(
                    limits.offset.min,
                    Math.min(limits.offset.max, Math.round(artStudio.canvas.centerPct - baseLeft)),
                );
            const targetY = row.isComponent
                ? defaults.y
                : Math.max(
                    limits.offset.min,
                    Math.min(limits.offset.max, Math.round(artStudio.canvas.centerPct - baseTop)),
                );
            xCtrl.setValue(targetX);
            yCtrl.setValue(targetY);
            handlers.instant({ x: targetX, y: targetY });
        }),
        smallActionButton(
            [glyphs.flipH, flipHText].join(units.space),
            flipHText,
            () => handlers.instant({ flipX: !transform.flipX }),
            Boolean(transform.flipX),
        ),
        smallActionButton(
            [glyphs.flipV, flipVText].join(units.space),
            flipVText,
            () => handlers.instant({ flipY: !transform.flipY }),
            Boolean(transform.flipY),
        ),
        smallActionButton(
            [glyphs.link, unlinkText].join(units.space),
            unlinkText,
            () =>
            {
                modalState.splitScale = !splitScale;
                handlers.redrawEditor();
            },
            splitScale,
        ),
    );

    const pairGrid = El(DomTag.Div, classes.sliderPair);
    let scaleCtrl = null;
    let scaleXCtrl = null;
    let scaleYCtrl = null;
    if (splitScale)
    {
        scaleXCtrl = BuildArtNumericSlider({
            label: StudioText(Keys.scaleX),
            ...limits.scale,
            value: scaleXPct,
            resetValue: defaults.percentScale,
            unit: units.percent,
            onLive: (val) => handlers.live({ scaleX: val / defaults.percentScale }),
            onCommit: handlers.commit,
            onHover: previewTransform(handlers, row.layerId, (val) => (
                { scaleX: val / defaults.percentScale }
            )),
        });
        scaleYCtrl = BuildArtNumericSlider({
            label: StudioText(Keys.scaleY),
            ...limits.scale,
            value: scaleYPct,
            resetValue: defaults.percentScale,
            unit: units.percent,
            onLive: (val) => handlers.live({ scaleY: val / defaults.percentScale }),
            onCommit: handlers.commit,
            onHover: previewTransform(handlers, row.layerId, (val) => (
                { scaleY: val / defaults.percentScale }
            )),
        });
        pairGrid.append(
            opacityCtrl.rowEl,
            scaleXCtrl.rowEl,
            xCtrl.rowEl,
            scaleYCtrl.rowEl,
            yCtrl.rowEl,
        );
    }
    else
    {
        scaleCtrl = BuildArtNumericSlider({
            label: StudioText(Keys.scale),
            ...limits.scale,
            value: scalePct,
            resetValue: defaults.percentScale,
            unit: units.percent,
            onLive: (val) => handlers.live({
                scale: val / defaults.percentScale,
                scaleX: defaults.scale,
                scaleY: defaults.scale,
            }),
            onCommit: handlers.commit,
            onHover: previewTransform(handlers, row.layerId, (val) => (
                {
                    scale: val / defaults.percentScale,
                    scaleX: defaults.scale,
                    scaleY: defaults.scale,
                }
            )),
        });
        pairGrid.append(opacityCtrl.rowEl, scaleCtrl.rowEl, xCtrl.rowEl, yCtrl.rowEl);
    }

    const alignRow = El(DomTag.Div, classes.alignRow);
    const alignLabel = El(DomTag.Span, inspector.classes.muted, StudioText(Keys.alignHead));
    alignRow.append(alignLabel);
    for (const spec of artStudio.canvas.alignButtons)
    {
        const btn = El(DomTag.Button, inspector.classes.toolButton);
        btn.type = InputType.button;
        btn.innerHTML = glyphs[spec.svgKey];
        const tip = StudioText(Keys[spec.textKey]);
        btn.title = tip;
        btn.setAttribute(kit.menu.ariaLabelAttribute, tip);
        btn.addEventListener(DomEvent.Click, () => handlers.align?.(spec.id));
        alignRow.append(btn);
    }
    if (handlers.canGroup)
    {
        const groupBtn = smallActionButton(
            StudioText(Keys.groupBtn),
            StudioText(Keys.groupTip),
            () => handlers.group?.(),
        );
        alignRow.append(groupBtn);
    }
    if (handlers.activeGroup)
    {
        const ungroupBtn = smallActionButton(
            StudioText(Keys.ungroupBtn),
            StudioText(Keys.groupTip),
            () => handlers.ungroup?.(handlers.activeGroup.id),
            true,
        );
        alignRow.append(ungroupBtn);
    }

    section.append(pairGrid, rotCtrl.rowEl, nudges, alignRow);

    function syncTransform(next)
    {
        if (!next)
        {
            return;
        }
        opacityCtrl.setValue(Math.round((next.opacity ?? defaults.opacity) * defaults.percentScale));
        rotCtrl.setValue(Math.round(next.rotation ?? defaults.rotation));
        xCtrl.setValue(Math.round(next.x ?? defaults.x));
        yCtrl.setValue(Math.round(next.y ?? defaults.y));
        const nextScale = next.scale ?? defaults.scale;
        scaleCtrl?.setValue(Math.round(nextScale * defaults.percentScale));
        scaleXCtrl?.setValue(Math.round((next.scaleX ?? nextScale) * defaults.percentScale));
        scaleYCtrl?.setValue(Math.round((next.scaleY ?? nextScale) * defaults.percentScale));
    }

    return {
        node: section,
        syncTransform,
    };
}

function layerColorSwatches()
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

/** Builds the Appearance & Color section (Color swatch/wheel, Blend, Glow, Hue, Saturate, Bright, Contrast). */
export function BuildAppearanceSection(row, handlers)
{
    const section = El(DomTag.Div, artModal.transformGridClass);
    const headRow = El(DomTag.Div, classes.layersHead);
    const resetText = StudioText(Keys.resetAppearance);
    headRow.append(
        El(DomTag.Div, artModal.panelHeadClass, StudioText(Keys.appearanceHead)),
        smallActionButton(resetText, resetText, () =>
        {
            handlers.instant({
                tintColor: null,
                blendMode: defaults.blendMode,
                hue: defaults.hue,
                saturate: defaults.saturate,
                brightness: defaults.brightness,
                contrast: defaults.contrast,
                glowRadius: defaults.glowRadius,
            });
        }),
    );
    section.append(headRow);

    // Live edits keep this panel, so track them here: later controls must not
    // send stale values (e.g. the glow slider resetting a just-picked glow color).
    const transform = { ...row.transform };
    const liveEdit = (patch) =>
    {
        Object.assign(transform, patch);
        handlers.live(patch);
    };
    if (!row.isBackground && !row.isComponent)
    {
        section.append(BuildArtColorControl({
            label: StudioText(Keys.color),
            value: transform.tintColor ?? null,
            defaultLabel: StudioText(Keys.colorDefault),
            resetValue: null,
            swatches: layerColorSwatches(),
            onLive: (val) => liveEdit({ tintColor: val }),
            onCommit: (val) =>
            {
                liveEdit({ tintColor: val });
                handlers.commit();
            },
            onHover: previewTransform(handlers, row.layerId, (val) => ({ tintColor: val })),
        }).rowEl);
    }
    const topBar = El(DomTag.Div, classes.blendRow);
    if (!row.isBackground)
    {
        const currentMode = transform.blendMode || defaults.blendMode;
        const blendWrap = El(DomTag.Div, classes.inlineRow);
        blendWrap.append(El(DomTag.Span, art.tuneSliderLabelClass, StudioText(Keys.blendMode)));
        const blendBtn = El(
            DomTag.Button,
            classes.blendSelect,
            [blendLabel(currentMode), glyphs.dropdown].join(units.space),
        );
        blendBtn.type = InputType.button;
        const blendChoices = artStudio.blendModes.map((mode) => (
            {
                value: mode,
                label: blendLabel(mode),
            }
        ));
        blendBtn.addEventListener(DomEvent.Click, (event) =>
        {
            event.stopPropagation();
            ValuePicker(
                blendBtn,
                blendChoices,
                currentMode,
                (value) => handlers.instant({ blendMode: value }),
                {
                    searchable: false,
                    onHover: (choice) => handlers.hoverPreview(choice
                        ? { layerId: row.layerId, blendMode: choice.value }
                        : null),
                },
            );
        });
        blendWrap.append(blendBtn);
        topBar.append(blendWrap);
    }

    const glowRow = BuildArtNumericSlider({
        label: StudioText(Keys.glow),
        ...limits.glowRadius,
        value: Math.round(transform.glowRadius ?? defaults.glowRadius),
        resetValue: defaults.glowRadius,
        unit: units.pixel,
        onLive: (val) => liveEdit({
            glowRadius: val,
            glowColor: transform.glowColor || defaults.glowColor,
        }),
        onCommit: handlers.commit,
        onHover: previewTransform(handlers, row.layerId, (val) => (
            {
                glowRadius: val,
                glowColor: transform.glowColor || defaults.glowColor,
            }
        )),
    }).rowEl;
    const glowColor = El(DomTag.Input, artModal.swatchBtnClass);
    glowColor.type = InputType.color;
    glowColor.title = StudioText(Keys.glowColor);
    glowColor.value = transform.glowColor || defaults.glowColor;
    glowColor.addEventListener(DomEvent.Input, () =>
    {
        const radius = transform.glowRadius || defaults.glowClickRadius;
        liveEdit({ glowColor: glowColor.value, glowRadius: radius });
    });
    glowColor.addEventListener(DomEvent.Change, handlers.commit);
    const glowWrap = El(DomTag.Div, classes.inlineRow);
    glowWrap.append(glowRow, glowColor);
    topBar.append(glowWrap);
    section.append(topBar);

    const colorGrid = El(DomTag.Div, classes.sliderPair);
    colorGrid.append(
        BuildArtNumericSlider({
            label: StudioText(Keys.hue),
            ...limits.hue,
            value: Math.round(transform.hue ?? defaults.hue),
            resetValue: defaults.hue,
            unit: units.degree,
            onLive: (val) => liveEdit({ hue: val }),
            onCommit: handlers.commit,
            onHover: previewTransform(handlers, row.layerId, (val) => ({ hue: val })),
        }).rowEl,
        BuildArtNumericSlider({
            label: StudioText(Keys.saturate),
            ...limits.saturate,
            value: Math.round(transform.saturate ?? defaults.saturate),
            resetValue: defaults.saturate,
            unit: units.percent,
            onLive: (val) => liveEdit({ saturate: val }),
            onCommit: handlers.commit,
            onHover: previewTransform(handlers, row.layerId, (val) => ({ saturate: val })),
        }).rowEl,
        BuildArtNumericSlider({
            label: StudioText(Keys.brightness),
            ...limits.brightness,
            value: Math.round(transform.brightness ?? defaults.brightness),
            resetValue: defaults.brightness,
            unit: units.percent,
            onLive: (val) => liveEdit({ brightness: val }),
            onCommit: handlers.commit,
            onHover: previewTransform(handlers, row.layerId, (val) => ({ brightness: val })),
        }).rowEl,
        BuildArtNumericSlider({
            label: StudioText(Keys.contrast),
            ...limits.contrast,
            value: Math.round(transform.contrast ?? defaults.contrast),
            resetValue: defaults.contrast,
            unit: units.percent,
            onLive: (val) => liveEdit({ contrast: val }),
            onCommit: handlers.commit,
            onHover: previewTransform(handlers, row.layerId, (val) => ({ contrast: val })),
        }).rowEl,
    );
    section.append(colorGrid);
    return section;
}

/** Builds the Background Color Tint swatch strip + color wheel picker. */
export function BuildTintSection(tint, onTint, onLiveTint = null)
{
    const section = El(DomTag.Div, artModal.tintSectionClass);
    section.append(El(DomTag.Div, artModal.panelHeadClass, StudioText(Keys.tintHead)));
    const hexSwatches = tint.choices
        .filter((choice) => typeof choice.value === types.string && choice.value !== art.tintNoneValue)
        .map((choice) => (
            {
                value: choice.value,
                label: choice.label,
            }
        ));
    section.append(BuildArtColorControl({
        label: StudioText(Keys.color),
        value: tint.value,
        displayColor: tint.effectiveColor || tint.defaultColor || art.defaultCustomHex,
        defaultLabel: StudioText(Keys.tintAuto),
        resetValue: undefined,
        extraOptions: [
            {
                value: undefined,
                label: StudioText(Keys.tintAuto),
                tip: StudioText(art.textKeys.tintAutoFull),
                swatch: tint.defaultColor || art.tintAutoFallbackColor,
            },
            {
                value: art.tintNoneValue,
                label: StudioText(Keys.tintNone),
                tip: StudioText(art.textKeys.tintNoneFull),
                isNone: true,
            },
        ],
        swatches: hexSwatches,
        onLive: (value) => (onLiveTint
            ? onLiveTint(value)
            : onTint(value)),
        onCommit: (value) => onTint(value),
    }).rowEl);
    return section;
}
