// Right-inspector panels for the unified Design Studio:
// 1. Inline Asset Quick-Bar (eliminates Transform <-> Asset Picker tab ping-pong)
// 2. Global Overlay Rule editor with searchable Match Value & PNG Asset dropdowns + live sliders.
import artStudio from '../config/artStudio.json' with { type: 'json' };
import designCfg from '../config/designStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { SafeNum } from '../../studioCore.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { BuildArtNumericSlider } from './artNumericSlider.js';
import {
    FormatMatchCount,
    OverlayAssetChoices,
    OverlayAssetThumbUrl,
    OverlayMatchChoices,
    OverlayMotifChoices,
} from './designOverlayModel.js';

const { tags, studioSections } = inspector;
const { inputTypes, modal: artModal } = studioSections.art;
const {
    blendModes,
    cardMatchKinds,
    cardModes,
    classes,
    defaults,
    glyphs,
    itemKinds,
    itemMatchKinds,
    itemModes,
    presets,
    textKeys: Keys,
    textPrefix,
} = designCfg;
const { units } = artStudio;

function textOf(key, tokens)
{
    return StudioText(`${textPrefix}.${Keys[key]}`, tokens);
}

function choiceLabel(group, value)
{
    return StudioText(`artTab.${group}.${value}`);
}

function buildField(labelText, control, spanTwo = false)
{
    const wrap = El(
        tags.div,
        spanTwo
            ? `${classes.overlayField} ${classes.overlayFieldSpan}`
            : classes.overlayField,
    );
    wrap.append(El(tags.span, classes.overlayFieldLabel, labelText), control);
    return wrap;
}

function buildPickerButton({
    label,
    hint = '',
    thumbUrl = '',
    title = '',
    disabled = false,
    onOpen,
})
{
    const btn = El(tags.button, classes.overlayPickerBtn);
    btn.type = inputTypes.button;
    btn.disabled = disabled;
    if (title)
    {
        btn.title = title;
    }
    if (thumbUrl)
    {
        const img = El(tags.image, classes.inlineAssetThumb);
        img.alt = '';
        img.addEventListener('error', () =>
        {
            img.hidden = true;
        });
        img.src = thumbUrl;
        btn.append(img);
    }
    btn.append(El(tags.span, classes.inlineAssetLabel, label));
    if (hint)
    {
        btn.append(El(tags.span, classes.inlineAssetHint, hint));
    }
    btn.append(El(tags.span, inspector.classes.caret, glyphs.dropdown));
    btn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onOpen(btn);
    });
    return btn;
}

/**
 * Compact inline artwork quick-picker placed above Transform controls on card art layers
 * so users can swap PNG assets in 1 click + type without switching to the Asset Picker tab.
 */
export function BuildInlineAssetBar({
    row,
    onPickAsset,
    onHoverPreview,
    onOpenAssetTab,
})
{
    if (!row || (row.isComponent && !row.supportsArt))
    {
        return null;
    }
    const bar = El(tags.div, classes.inlineAssetBar);
    const currentId = row.asset?.value || row.asset?.effectiveId || '';
    const currentLabel = row.asset?.name || currentId || StudioText('workspaceInspector.studio.art.none');
    const thumbUrl = row.asset?.thumbUrl || OverlayAssetThumbUrl(currentId);
    const pickerBtn = buildPickerButton({
        label: currentLabel,
        hint: currentId && currentId !== currentLabel ? currentId : '',
        thumbUrl,
        title: textOf('inlineAssetSearch'),
        onOpen: (anchor) =>
        {
            const choices = OverlayAssetChoices();
            if (!row.isCustom && !row.isOverlay)
            {
                choices.unshift({
                    value: null,
                    label: StudioText('workspaceInspector.studio.art.studio.useDefault'),
                    hint: '',
                });
            }
            ValuePicker(
                anchor,
                choices,
                row.asset?.value ?? currentId,
                (value) =>
                {
                    const picked = choices.find((entry) => entry.value === value);
                    onPickAsset(value, picked?.label || value || '', picked?.thumbUrl || null);
                },
                {
                    searchable: true,
                    grouped: true,
                    showThumbs: true,
                    placeholder: textOf('inlineAssetSearch'),
                    onHover: (choice) => onHoverPreview?.(choice
                        ? { layerId: row.layerId, assetId: choice.value }
                        : null),
                },
            );
        },
    });
    const browseBtn = El(tags.button, inspector.classes.toolButton, textOf('inlineAssetBrowse'));
    browseBtn.type = inputTypes.button;
    browseBtn.title = textOf('inlineAssetBrowseTip');
    browseBtn.addEventListener(DomEvent.Click, () => onOpenAssetTab?.());
    bar.append(
        El(tags.span, classes.overlayFieldLabel, textOf('inlineAssetHead')),
        pickerBtn,
        browseBtn,
    );
    return bar;
}

function buildScopeBanner(row)
{
    const countLabel = FormatMatchCount(row.matchCount, row.isItems);
    const banner = El(
        tags.div,
        row.matchCount
            ? classes.globalBanner
            : `${classes.globalBanner} ${classes.matchZero}`,
    );
    const text = row.matchCount
        ? textOf('globalOverlayBanner', { count: countLabel })
        : textOf('globalOverlayZero');
    banner.append(El(tags.span, '', `${glyphs.global} ${text}`));
    if (row.matchedNames?.length)
    {
        banner.title = textOf('allMatchesTitle', {
            list: row.matchedNames.join(', '),
        });
    }
    return banner;
}

function buildItemKindsRow(rule, onPatch)
{
    const activeKinds = new Set(rule.entityKinds || itemKinds);
    const row = El(tags.div, classes.overlayKindRow);
    for (const kind of itemKinds)
    {
        const label = El('label', 'studio-check');
        const box = El(tags.input);
        box.type = 'checkbox';
        box.checked = activeKinds.has(kind);
        box.addEventListener(DomEvent.Change, () =>
        {
            const next = new Set(rule.entityKinds || itemKinds);
            if (box.checked)
            {
                next.add(kind);
            }
            else
            {
                next.delete(kind);
            }
            onPatch({ entityKinds: [...next] });
        });
        label.append(box, ` ${choiceLabel('itemKinds', kind)}`);
        row.append(label);
    }
    return buildField(textOf('appliesToLabel'), row, true);
}

/**
 * Builds the right-hand inspector panel for a selected Global Overlay Rule (card or item),
 * featuring searchable dropdowns for Match Value & PNG Asset ID plus live transform sliders.
 */
export function BuildOverlayRulePanel(row, handlers)
{
    const panel = El(tags.div, classes.overlayPanel);
    const { rule, isItems } = row;
    panel.append(buildScopeBanner(row));

    const grid = El(tags.div, classes.overlayFormGrid);

    // 1. Name input
    const nameInput = El(tags.input, inspector.classes.ctl);
    nameInput.type = 'text';
    nameInput.value = rule.name || '';
    nameInput.addEventListener(DomEvent.Input, () =>
    {
        handlers.live({ name: nameInput.value });
    });
    nameInput.addEventListener(DomEvent.Change, () => handlers.commit());
    grid.append(buildField(textOf('nameLabel'), nameInput));

    // 2. Match Rule dropdown (searchable ValuePicker)
    const matchKindList = isItems
        ? itemMatchKinds
        : cardMatchKinds;
    const matchKindChoices = matchKindList.map((kind) => ({
        value: kind,
        label: choiceLabel('matchRules', kind),
    }));
    const currentKindLabel = choiceLabel('matchRules', rule.matchKind || matchKindList[defaults.zero]);
    const matchKindBtn = buildPickerButton({
        label: currentKindLabel,
        onOpen: (anchor) => ValuePicker(
            anchor,
            matchKindChoices,
            rule.matchKind,
            (nextKind) =>
            {
                const nextValue = nextKind === 'default' ? '' : rule.matchValue;
                handlers.instant({ matchKind: nextKind, matchValue: nextValue });
            },
            { searchable: false },
        ),
    });
    grid.append(buildField(textOf('matchRuleLabel'), matchKindBtn));

    // 3. Match Value — Searchable dropdown with live card/item counts!
    const isDefaultMatch = rule.matchKind === 'default';
    const matchValueDisplay = isDefaultMatch
        ? textOf('matchValueAll')
        : (rule.matchValue || textOf('matchValuePick'));
    const matchValueBtn = buildPickerButton({
        label: matchValueDisplay,
        hint: !isDefaultMatch && rule.matchValue
            ? FormatMatchCount(row.matchCount, isItems)
            : '',
        disabled: isDefaultMatch,
        title: textOf('matchValueSearch'),
        onOpen: (anchor) =>
        {
            const choices = OverlayMatchChoices(rule.matchKind, isItems);
            ValuePicker(
                anchor,
                choices,
                rule.matchValue || '',
                (nextValue) => handlers.instant({ matchValue: nextValue }),
                {
                    searchable: true,
                    grouped: rule.matchKind === 'tag',
                    allowCustom: true,
                    placeholder: textOf('matchValueSearch'),
                },
            );
        },
    });
    matchValueBtn.dataset.designField = 'matchValue';
    grid.append(buildField(textOf('matchValueLabel'), matchValueBtn));

    // 4. PNG Asset ID — Searchable thumbnail dropdown + hover preview + Browse link!
    const assetThumb = OverlayAssetThumbUrl(rule.assetId);
    const assetDisplay = row.asset?.name || rule.assetId || textOf('assetIdPick');
    const assetBtn = buildPickerButton({
        label: assetDisplay,
        hint: rule.assetId && rule.assetId !== assetDisplay ? rule.assetId : '',
        thumbUrl: assetThumb,
        title: textOf('assetIdSearch'),
        onOpen: (anchor) =>
        {
            const choices = OverlayAssetChoices();
            ValuePicker(
                anchor,
                choices,
                rule.assetId || '',
                (nextAsset) => handlers.instant({ assetId: nextAsset }),
                {
                    searchable: true,
                    grouped: true,
                    showThumbs: true,
                    allowCustom: true,
                    placeholder: textOf('assetIdSearch'),
                    onHover: (choice) => handlers.hoverPreview?.(choice
                        ? { layerId: row.layerId, assetId: choice.value }
                        : null),
                },
            );
        },
    });
    assetBtn.dataset.designField = 'assetId';
    grid.append(buildField(textOf('assetIdLabel'), assetBtn));

    // 5. Mode & Blend Mode
    const modeList = isItems ? itemModes : cardModes;
    const modeGroup = isItems ? 'itemModes' : 'cardModes';
    const modeChoices = modeList.map((mode) => ({
        value: mode,
        label: choiceLabel(modeGroup, mode),
    }));
    const modeBtn = buildPickerButton({
        label: choiceLabel(modeGroup, rule.mode || modeList[defaults.zero]),
        onOpen: (anchor) => ValuePicker(
            anchor,
            modeChoices,
            rule.mode,
            (nextMode) => handlers.instant({ mode: nextMode }),
            { searchable: false },
        ),
    });
    grid.append(buildField(textOf('modeLabel'), modeBtn));

    const blendChoices = blendModes.map((mode) => ({
        value: mode,
        label: choiceLabel('blendModes', mode),
    }));
    const blendBtn = buildPickerButton({
        label: choiceLabel('blendModes', rule.blendMode || defaults.defaultBlendMode),
        onOpen: (anchor) => ValuePicker(
            anchor,
            blendChoices,
            rule.blendMode || defaults.defaultBlendMode,
            (nextBlend) => handlers.instant({ blendMode: nextBlend }),
            {
                searchable: false,
                onHover: (choice) => handlers.hoverPreview?.(choice
                    ? { layerId: row.layerId, blendMode: choice.value }
                    : null),
            },
        ),
    });
    grid.append(buildField(textOf('blendLabel'), blendBtn));

    // 6. Item-only fields (Applies To, Motif searchable picker, Tint, Glow)
    if (isItems)
    {
        grid.append(buildItemKindsRow(rule, (patch) => handlers.instant(patch)));
        const motifChoices = OverlayMotifChoices();
        const motifBtn = buildPickerButton({
            label: rule.motif || StudioText('artTab.layerCard.noMotif'),
            onOpen: (anchor) => ValuePicker(
                anchor,
                motifChoices,
                rule.motif || '',
                (nextMotif) => handlers.instant({ motif: nextMotif }),
                {
                    searchable: true,
                    placeholder: textOf('motifSearch'),
                },
            ),
        });
        grid.append(buildField(textOf('motifLabel'), motifBtn));

        const tintInput = El(tags.input, inspector.classes.ctl);
        tintInput.type = 'color';
        tintInput.value = rule.color || defaults.defaultTint;
        tintInput.addEventListener(DomEvent.Input, () => handlers.live({ color: tintInput.value }));
        tintInput.addEventListener(DomEvent.Change, () => handlers.commit());
        grid.append(buildField(textOf('tintLabel'), tintInput));

        const glowInput = El(tags.input, inspector.classes.ctl);
        glowInput.type = 'text';
        glowInput.value = rule.glow || '';
        glowInput.placeholder = StudioText('artTab.layerCard.glowPlaceholder');
        glowInput.addEventListener(DomEvent.Input, () => handlers.live({ glow: glowInput.value }));
        glowInput.addEventListener(DomEvent.Change, () => handlers.commit());
        grid.append(buildField(textOf('glowLabel'), glowInput));
    }

    panel.append(grid);

    // 7. Live Transform sliders synced with direct canvas drag/resize
    const transformSection = El(tags.div, artModal.transformGridClass);
    transformSection.append(El(
        tags.div,
        artModal.panelHeadClass,
        StudioText('workspaceInspector.studio.art.modal.transformsHead'),
    ));
    const opacityCtrl = BuildArtNumericSlider({
        label: textOf('opacityLabel'),
        min: defaults.minOpacity,
        max: defaults.maxOpacity,
        step: defaults.one,
        presets: presets.overlayOpacity,
        value: SafeNum(rule.opacity, defaults.overlayOpacity),
        resetValue: defaults.overlayOpacity,
        unit: units.percent,
        onLive: (val) => handlers.live({ opacity: val }),
        onCommit: handlers.commit,
        onHover: (val) => handlers.hoverPreview?.(val === null
            ? null
            : { layerId: row.layerId, transform: { opacity: val / defaults.maxOpacity } }),
    });
    const scaleCtrl = BuildArtNumericSlider({
        label: textOf('scaleLabel'),
        min: defaults.minScale,
        max: defaults.maxScale,
        step: defaults.one,
        presets: presets.overlayScale,
        value: SafeNum(rule.scale, defaults.overlayScale),
        resetValue: defaults.overlayScale,
        unit: units.percent,
        onLive: (val) => handlers.live({ scale: val }),
        onCommit: handlers.commit,
        onHover: (val) => handlers.hoverPreview?.(val === null
            ? null
            : { layerId: row.layerId, transform: { scale: val / defaults.maxOpacity } }),
    });
    const xCtrl = BuildArtNumericSlider({
        label: textOf('xLabel'),
        min: defaults.minX,
        max: defaults.maxX,
        step: defaults.one,
        presets: presets.overlayX,
        value: SafeNum(rule.x, defaults.overlayX),
        resetValue: defaults.overlayX,
        unit: units.percent,
        onLive: (val) => handlers.live({ x: val }),
        onCommit: handlers.commit,
        onHover: (val) => handlers.hoverPreview?.(val === null
            ? null
            : { layerId: row.layerId, transform: { x: val - defaults.overlayX } }),
    });
    const yCtrl = BuildArtNumericSlider({
        label: textOf('yLabel'),
        min: defaults.minY,
        max: defaults.maxY,
        step: defaults.one,
        presets: presets.overlayY,
        value: SafeNum(rule.y, defaults.overlayY),
        resetValue: defaults.overlayY,
        unit: units.percent,
        onLive: (val) => handlers.live({ y: val }),
        onCommit: handlers.commit,
        onHover: (val) => handlers.hoverPreview?.(val === null
            ? null
            : { layerId: row.layerId, transform: { y: val - defaults.overlayY } }),
    });
    const zCtrl = BuildArtNumericSlider({
        label: textOf('zIndexLabel'),
        min: defaults.minZIndex,
        max: defaults.maxZIndex,
        step: defaults.one,
        presets: presets.overlayZIndex,
        value: SafeNum(rule.zIndex, defaults.overlayZIndex),
        resetValue: defaults.overlayZIndex,
        unit: '',
        onLive: (val) => handlers.live({ zIndex: val }),
        onCommit: handlers.commit,
    });
    const pairGrid = El(tags.div, artStudio.classes.sliderPair);
    pairGrid.append(opacityCtrl.rowEl, scaleCtrl.rowEl, xCtrl.rowEl, yCtrl.rowEl);
    transformSection.append(pairGrid, zCtrl.rowEl);
    panel.append(transformSection);

    return {
        node: panel,
        syncOverlayRule: (nextRule) =>
        {
            opacityCtrl.setValue(SafeNum(nextRule.opacity, defaults.overlayOpacity));
            scaleCtrl.setValue(SafeNum(nextRule.scale, defaults.overlayScale));
            xCtrl.setValue(SafeNum(nextRule.x, defaults.overlayX));
            yCtrl.setValue(SafeNum(nextRule.y, defaults.overlayY));
            zCtrl.setValue(SafeNum(nextRule.zIndex, defaults.overlayZIndex));
        },
    };
}
