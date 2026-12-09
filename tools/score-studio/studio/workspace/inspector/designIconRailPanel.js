// Unified Design Studio controller and panel for the Card Icon Rail (balanceCardIconRail.json):
// shares live preview with the Design canvas, adds Undo/Redo, and uses searchable dropdowns
// for tag patterns, tag assignments, and PNG icon assets.
import designCfg from '../config/designStudio.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import viewTable from '../../cardIconsView.json' with { type: 'json' };
import {
    AddTagPattern,
    AssignedTags,
    CanDeleteTemplate,
    MoveItem,
    MoveTagPattern,
    RemoveTagPattern,
    SetAssignedTags,
    SetAtPath,
    SetIconHidden,
    SetIconOverride,
} from '../../cardIconsModel.js';
import { RailTagCatalog, TagsByBuiltInIcon } from '../../cardIconsCatalog.js';
import {
    GlyphElement,
    Make,
    MakeDraggable,
    MakeDropTarget,
    SettingRow,
} from '../../cardIconsParts.js';
import { BuiltInIcons, IconIdFor, IconMarkup } from '../../../../../src/ui/components/cardIconGlyphs.js';
import { MatchesTagPattern } from '../../../../../src/model/cardIconRailConfig.js';
import { ConfirmDeckChange } from '../../../deckConfirm.js';
import {
    DialogValues,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNameField,
    ShowDialog,
} from '../../../dialogKit.js';
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { TextGroup } from '../../kit/text.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { OverlayAssetChoices, OverlayAssetThumbUrl } from './designOverlayModel.js';

export { DesignIconRailController, SharedIconRailController } from './designIconRailController.js';

const { studioSections } = inspector;
const { inputTypes } = studioSections.art;
const {
    classes,
    cssValues,
    defaults,
    dragKinds,
    externalTextKeys: ExtKeys,
    glyphs,
    iconFallback,
    iconSubTabs: SUB_TABS,
    punctuation,
    textKeys: Keys,
} = designCfg;
const iconText = TextGroup(defaults.cardIconsGroup);
const iconKeys = viewTable.iconOverrideKeys;

async function promptSaveAsTemplate(controller)
{
    const dialog = RenderDialog([
        RenderHeading(iconText.dialogs.saveAsHeading()),
        RenderNameField({
            name: viewTable.dialogFields.name,
            label: iconText.dialogs.nameLabel(),
            placeholder: iconText.dialogs.namePlaceholder(),
        }),
        RenderActions([
            RenderButton({
                label: iconText.dialogs.cancel(),
                value: DialogValues.cancel,
                validates: false,
            }),
            RenderButton({
                label: iconText.dialogs.saveAsConfirm(),
                value: DialogValues.create,
                primary: true,
            }),
        ]),
    ]);
    const answer = await ShowDialog(dialog);
    const name = String(answer.formData.get(viewTable.dialogFields.name) || '').trim();
    if (answer.value === DialogValues.create && name)
    {
        await controller.AddNamedTemplate(name);
    }
}

async function promptDeleteTemplate(controller)
{
    const id = controller.templateId;
    if (!CanDeleteTemplate(controller.railDocument, id))
    {
        return;
    }
    const name = controller.railDocument.templates[id].name;
    const confirmed = await ConfirmDeckChange(document, {
        heading: iconText.dialogs.deleteHeading(),
        note: iconText.dialogs.deleteNote({ name }),
        confirmText: iconText.dialogs.deleteConfirm(),
        cancelText: iconText.dialogs.cancel(),
    });
    if (confirmed)
    {
        await controller.DeleteActiveTemplateConfirmed();
    }
}

function tagGroupLabel(tagId)
{
    if (!tagId.includes(punctuation.colon))
    {
        return iconFallback.otherGroup;
    }
    return `${punctuation.tagFamilyPrefix}${tagId.split(punctuation.colon)[defaults.zero]}`;
}

function tagPatternChoices()
{
    const tagsList = RailTagCatalog();
    const families = [...new Set(
        tagsList
            .map((tag) => tag.id.split(punctuation.colon)[defaults.zero])
            .filter(Boolean),
    )];
    const familyChoices = families.map((family) => ({
        value: `${family}${punctuation.wildcard}`,
        label: `${family}${punctuation.wildcard}`,
        hint: iconFallback.wildcardHint,
        group: iconFallback.tagFamiliesGroup,
    }));
    const exactChoices = tagsList.map((tag) => ({
        value: tag.id,
        label: tag.label
            ? `${tag.id}${punctuation.openParen}${tag.label}${punctuation.closeParen}`
            : tag.id,
        hint: tag.id,
        group: tagGroupLabel(tag.id),
    }));
    return [...familyChoices, ...exactChoices];
}

function railTagChoices()
{
    return RailTagCatalog().map((tag) => ({
        value: tag.id,
        label: tag.label
            ? `${tag.id}${punctuation.spaceEmDash}${tag.label}`
            : tag.id,
        hint: tag.id,
        group: tagGroupLabel(tag.id),
    }));
}

function buildTemplateBar(controller)
{
    const bar = El(DomTag.Div, classes.iconTemplateBar);
    const templates = Object.entries(controller.railDocument.templates || {});
    const templateChoices = templates.map(([id, tpl]) => ({
        value: id,
        label: id === viewTable.baseTemplateId
            ? iconText.template.baseTag({ name: tpl.name })
            : tpl.name,
    }));
    const editBtn = El(DomTag.Button, classes.overlayPickerBtn);
    editBtn.type = InputType.button;
    editBtn.title = StudioText(ExtKeys.iconTemplateSelectLabel);
    editBtn.append(
        El(
            DomTag.Span,
            classes.inlineAssetLabel,
            [iconText.template.label(), controller.TemplateName()].join(punctuation.colonSpace),
        ),
        El(DomTag.Span, inspector.classes.caret, glyphs.dropdown),
    );
    editBtn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ValuePicker(
            editBtn,
            templateChoices,
            controller.templateId,
            (nextId) => controller.SelectTemplate(nextId),
            { searchable: false },
        );
    });

    const activeName = controller.railDocument.templates?.[controller.activeDraft]?.name
        || controller.activeDraft;
    const gameBtn = El(DomTag.Button, classes.overlayPickerBtn);
    gameBtn.type = InputType.button;
    gameBtn.title = StudioText(ExtKeys.iconTemplateGameUsesTip);
    gameBtn.append(
        El(
            DomTag.Span,
            classes.inlineAssetLabel,
            [iconText.template.gameUses(), activeName].join(punctuation.colonSpace),
        ),
        El(DomTag.Span, inspector.classes.caret, glyphs.dropdown),
    );
    gameBtn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ValuePicker(
            gameBtn,
            templateChoices,
            controller.activeDraft,
            (nextId) => controller.SetGameUsesTemplate(nextId),
            { searchable: false },
        );
    });

    const saveAsBtn = El(
        DomTag.Button,
        inspector.classes.toolButton,
        StudioText(ExtKeys.iconTemplateSaveAs),
    );
    saveAsBtn.type = InputType.button;
    saveAsBtn.title = StudioText(ExtKeys.iconTemplateSaveAsTip);
    saveAsBtn.addEventListener(DomEvent.Click, () => promptSaveAsTemplate(controller));

    bar.append(editBtn, gameBtn, saveAsBtn);
    if (CanDeleteTemplate(controller.railDocument, controller.templateId))
    {
        const delBtn = El(
            DomTag.Button,
            inspector.classes.toolButton,
            StudioText(ExtKeys.iconTemplateDelete),
        );
        delBtn.type = InputType.button;
        delBtn.title = StudioText(ExtKeys.iconTemplateDeleteTip);
        delBtn.addEventListener(DomEvent.Click, () => promptDeleteTemplate(controller));
        bar.append(delBtn);
    }
    return bar;
}

function buildLayoutTab(controller)
{
    const grid = Make(DomTag.Div, viewTable.classes.settings);
    for (const spec of viewTable.settings)
    {
        const value = spec.path
            .split(punctuation.dot)
            .reduce((node, key) => node?.[key], controller.working);
        grid.append(SettingRow(spec, value, (next) =>
        {
            controller.Edit((settings) => SetAtPath(settings, spec.path, next));
        }));
    }
    return grid;
}

function buildGroupsTab(controller)
{
    const wrap = El(DomTag.Div, '');
    const groups = controller.working.groups || [];
    groups.forEach((group, groupIndex) =>
    {
        const card = El(DomTag.Div, classes.iconGroupCard);
        const head = El(DomTag.Div, classes.iconCardHead);
        const handle = El(DomTag.Span, viewTable.classes.handle, punctuation.handle);
        handle.title = StudioText(ExtKeys.iconGroupsHandleTip);
        const label = El(DomTag.Span, '', group.label || group.id);
        const maxInput = Make(DomTag.Input, viewTable.classes.maxInput, {
            type: InputType.number,
            min: defaults.zero,
            max: defaults.maxGroupCount,
            value: group.max,
            title: StudioText(ExtKeys.iconGroupsMaxTip),
        });
        maxInput.addEventListener(DomEvent.Input, () =>
        {
            if (maxInput.value !== '' && Number.isFinite(maxInput.valueAsNumber))
            {
                controller.Edit((settings) =>
                {
                    settings.groups[groupIndex].max = maxInput.valueAsNumber;
                });
            }
        });
        const addBtn = El(
            DomTag.Button,
            inspector.classes.toolButton,
            StudioText(Keys.iconRailAddPattern),
        );
        addBtn.type = InputType.button;
        addBtn.addEventListener(DomEvent.Click, (event) =>
        {
            event.stopPropagation();
            ValuePicker(
                addBtn,
                tagPatternChoices(),
                '',
                (pattern) =>
                {
                    if (pattern)
                    {
                        controller.Edit((settings) => AddTagPattern(settings, groupIndex, pattern));
                    }
                },
                {
                    searchable: true,
                    grouped: true,
                    allowCustom: true,
                    placeholder: StudioText(Keys.iconRailAddPatternSearch),
                },
            );
        });
        head.append(handle, label, maxInput, addBtn);

        const chips = El(DomTag.Div, classes.iconTagChips);
        (group.tags || []).forEach((pattern, patternIndex) =>
        {
            const chip = El(DomTag.Span, classes.iconTagChip);
            const sample = RailTagCatalog().find((tag) => MatchesTagPattern(pattern, tag.id));
            if (sample)
            {
                chip.append(GlyphElement(IconMarkup(IconIdFor(sample))));
            }
            chip.append(El(DomTag.Span, '', pattern));
            const removeBtn = El(DomTag.Button, viewTable.classes.chipRemove, glyphs.close);
            removeBtn.type = InputType.button;
            removeBtn.title = StudioText(ExtKeys.iconGroupsRemoveTip, { pattern });
            removeBtn.addEventListener(DomEvent.Click, () =>
            {
                controller.Edit((settings) => RemoveTagPattern(settings, groupIndex, patternIndex));
            });
            chip.append(removeBtn);
            MakeDraggable(chip, { kind: dragKinds.iconChip, groupIndex, patternIndex });
            MakeDropTarget(chip, dragKinds.iconChip, (payload) =>
            {
                const same = payload.groupIndex === groupIndex;
                const down = same && payload.patternIndex < patternIndex;
                controller.Edit((settings) => MoveTagPattern(settings, {
                    fromGroup: payload.groupIndex,
                    fromIndex: payload.patternIndex,
                    toGroup: groupIndex,
                    toIndex: down ? patternIndex - 1 : patternIndex,
                }));
            });
            chips.append(chip);
        });
        MakeDropTarget(chips, dragKinds.iconChip, (payload) =>
        {
            const same = payload.groupIndex === groupIndex;
            controller.Edit((settings) => MoveTagPattern(settings, {
                fromGroup: payload.groupIndex,
                fromIndex: payload.patternIndex,
                toGroup: groupIndex,
                toIndex: same ? group.tags.length - 1 : group.tags.length,
            }));
        });
        MakeDraggable(card, { kind: dragKinds.iconGroup, index: groupIndex });
        MakeDropTarget(card, dragKinds.iconGroup, (payload) =>
        {
            controller.Edit((settings) =>
            {
                settings.groups = MoveItem(settings.groups, payload.index, groupIndex);
            });
        });

        card.append(head, chips);
        wrap.append(card);
    });
    return wrap;
}

function allIconIds(working)
{
    const builtIn = [...TagsByBuiltInIcon().keys()];
    const custom = [
        ...Object.keys(working.icons || {}),
        ...(working.assign || []).map((entry) => entry.icon),
    ].filter((id) => !builtIn.includes(id));
    return [...new Set([...builtIn, ...custom])];
}

function buildIconsTab(controller, uiState)
{
    const wrap = El(DomTag.Div, '');
    const search = El(DomTag.Input, classes.iconSearchInput);
    search.type = inputTypes.search;
    search.placeholder = StudioText(Keys.iconRailSearchIcons);
    search.value = uiState.iconQuery || '';
    const listHost = El(DomTag.Div, '');

    function drawIconsList()
    {
        listHost.replaceChildren();
        const query = (uiState.iconQuery || '').trim().toLowerCase();
        const working = controller.working;
        const builtInTags = TagsByBuiltInIcon();
        const glyphChoices = BuiltInIcons().map((id) => ({ value: id, label: id }));
        const ids = allIconIds(working);

        for (const iconId of ids)
        {
            const assigned = AssignedTags(working, iconId, builtInTags);
            const override = working.icons?.[iconId] || {};
            const haystack = [
                iconId,
                override.label || '',
                override.asset || '',
                ...assigned,
            ].join(punctuation.space).toLowerCase();
            if (query && !haystack.includes(query))
            {
                continue;
            }
            const card = El(DomTag.Div, classes.iconCard);
            card.dataset.iconCardId = iconId;
            if (uiState.focusedIconId === iconId)
            {
                card.classList.add(classes.iconCardActive);
            }
            const head = El(DomTag.Div, classes.iconCardHead);
            const glyphMarkup = IconMarkup(override.glyph || iconId);
            const glyphNode = override.asset
                ? Object.assign(El(DomTag.Image, classes.inlineAssetThumb), {
                    src: OverlayAssetThumbUrl(override.asset),
                    alt: '',
                })
                : GlyphElement(glyphMarkup);
            const titleText = override.label
                ? `${iconId}${punctuation.openParen}${override.label}${punctuation.closeParen}`
                : iconId;
            const title = El(DomTag.Span, '', titleText);
            const hideLabel = El(DomTag.Label, classes.studioCheck);
            const hideBox = El(DomTag.Input);
            hideBox.type = InputType.checkbox;
            hideBox.checked = (working.hide?.icons || []).includes(iconId);
            hideBox.addEventListener(DomEvent.Change, () =>
            {
                controller.Edit((settings) => SetIconHidden(settings, iconId, hideBox.checked));
            });
            hideLabel.append(hideBox, `${punctuation.space}${StudioText(ExtKeys.iconHide)}`);
            head.append(glyphNode, title, hideLabel);

            // Assigned tags with searchable + Tag picker
            const tagRow = El(DomTag.Div, classes.iconTagChips);
            for (const tagId of assigned)
            {
                const chip = El(DomTag.Span, classes.iconTagChip, tagId);
                const rem = El(DomTag.Button, viewTable.classes.chipRemove, glyphs.close);
                rem.type = InputType.button;
                rem.addEventListener(DomEvent.Click, () =>
                {
                    controller.Edit((settings) => SetAssignedTags(
                        settings,
                        iconId,
                        assigned.filter((entry) => entry !== tagId),
                        builtInTags,
                    ));
                });
                chip.append(rem);
                tagRow.append(chip);
            }
            const addTagBtn = El(
                DomTag.Button,
                inspector.classes.toolButton,
                StudioText(Keys.iconRailAddTag),
            );
            addTagBtn.type = InputType.button;
            addTagBtn.addEventListener(DomEvent.Click, (event) =>
            {
                event.stopPropagation();
                ValuePicker(
                    addTagBtn,
                    railTagChoices(),
                    '',
                    (nextTag) =>
                    {
                        if (nextTag && !assigned.includes(nextTag))
                        {
                            controller.Edit((settings) => SetAssignedTags(
                                settings,
                                iconId,
                                [...assigned, nextTag],
                                builtInTags,
                            ));
                        }
                    },
                    {
                        searchable: true,
                        grouped: true,
                        allowCustom: true,
                        placeholder: StudioText(Keys.iconRailAddTagSearch),
                    },
                );
            });
            tagRow.append(addTagBtn);

            // Compact override controls: Glyph picker, Searchable PNG Asset picker, Color, Label
            const body = El(DomTag.Div, classes.iconCardBody);
            const glyphBtn = El(DomTag.Button, classes.overlayPickerBtn);
            glyphBtn.type = InputType.button;
            glyphBtn.append(
                El(
                    DomTag.Span,
                    classes.inlineAssetLabel,
                    override.glyph || `${punctuation.glyphPrefix}${iconId}`,
                ),
                El(DomTag.Span, inspector.classes.caret, glyphs.dropdown),
            );
            glyphBtn.addEventListener(DomEvent.Click, (event) =>
            {
                event.stopPropagation();
                ValuePicker(
                    glyphBtn,
                    [{ value: '', label: StudioText(ExtKeys.iconGlyphSame) }, ...glyphChoices],
                    override.glyph || '',
                    (val) => controller.Edit((settings) => SetIconOverride(settings, iconId, iconKeys.glyph, val)),
                    { searchable: true, placeholder: StudioText(ExtKeys.iconGlyph) },
                );
            });

            const assetBtn = El(DomTag.Button, classes.overlayPickerBtn);
            assetBtn.type = InputType.button;
            if (override.asset)
            {
                const img = El(DomTag.Image, classes.inlineAssetThumb);
                img.alt = '';
                img.addEventListener(DomEvent.Error, () =>
                {
                    img.hidden = true;
                });
                img.src = OverlayAssetThumbUrl(override.asset);
                assetBtn.append(img);
            }
            assetBtn.append(
                El(
                    DomTag.Span,
                    classes.inlineAssetLabel,
                    override.asset || StudioText(Keys.iconRailPickAsset),
                ),
                El(DomTag.Span, inspector.classes.caret, glyphs.dropdown),
            );
            assetBtn.addEventListener(DomEvent.Click, (event) =>
            {
                event.stopPropagation();
                const choices = [
                    { value: '', label: StudioText(Keys.iconRailClearAsset), hint: '' },
                    ...OverlayAssetChoices(),
                ];
                ValuePicker(
                    assetBtn,
                    choices,
                    override.asset || '',
                    (val) => controller.Edit((settings) => SetIconOverride(settings, iconId, iconKeys.asset, val)),
                    {
                        searchable: true,
                        grouped: true,
                        showThumbs: true,
                        allowCustom: true,
                        placeholder: StudioText(Keys.iconRailPickAssetSearch),
                    },
                );
            });

            const colorInput = El(DomTag.Input, inspector.classes.ctl);
            colorInput.type = InputType.color;
            colorInput.value = override.color || working.baseColor || defaults.defaultWhite;
            colorInput.title = StudioText(ExtKeys.iconColorTip);
            colorInput.addEventListener(DomEvent.Input, () =>
            {
                controller.Edit((settings) => SetIconOverride(settings, iconId, iconKeys.color, colorInput.value));
            });

            const labelInput = El(DomTag.Input, inspector.classes.ctl);
            labelInput.type = InputType.text;
            labelInput.value = override.label || '';
            labelInput.placeholder = StudioText(ExtKeys.iconLabel);
            labelInput.addEventListener(DomEvent.Change, () =>
            {
                controller.Edit((settings) => SetIconOverride(settings, iconId, iconKeys.label, labelInput.value));
            });

            body.append(glyphBtn, assetBtn, colorInput, labelInput);
            card.append(head, tagRow, body);
            listHost.append(card);
        }
        if (uiState.focusedIconId)
        {
            const selector = [
                punctuation.attrSelectorOpen,
                uiState.focusedIconId,
                punctuation.attrSelectorClose,
            ].join('');
            const focused = listHost.querySelector(selector);
            focused?.scrollIntoView?.({ block: cssValues.scrollNearest });
        }
    }

    search.addEventListener(DomEvent.Input, () =>
    {
        uiState.iconQuery = search.value;
        drawIconsList();
    });
    drawIconsList();
    wrap.append(search, listHost);
    return wrap;
}

/** Builds the Card Icon Rail editor inside the unified Design Studio right inspector. */
export function BuildIconRailPanel(controller, uiState, onRedraw)
{
    const panel = El(DomTag.Div, classes.iconPanel);
    const banner = El(DomTag.Div, classes.globalBanner);
    banner.append(
        El(
            DomTag.Span,
            '',
            [glyphs.global, StudioText(Keys.globalIconRailBanner)].join(punctuation.space),
        ),
    );
    panel.append(banner);

    if (!controller.railDocument || !controller.working)
    {
        panel.append(El(DomTag.Div, inspector.classes.muted, iconText.status.loading()));
        controller.EnsureLoaded().then(() => onRedraw?.());
        return panel;
    }

    panel.append(buildTemplateBar(controller));

    const activeSubTab = uiState.iconSubTab || SUB_TABS.icons;
    const subTabs = El(DomTag.Div, classes.iconSubTabs);
    const tabSpecs = [
        [SUB_TABS.layout, StudioText(Keys.iconRailTabLayout)],
        [SUB_TABS.groups, StudioText(Keys.iconRailTabGroups)],
        [SUB_TABS.icons, StudioText(Keys.iconRailTabIcons)],
    ];
    for (const [id, label] of tabSpecs)
    {
        const btn = El(DomTag.Button, classes.iconSubTab, label);
        btn.type = InputType.button;
        btn.classList.toggle(classes.isActive, activeSubTab === id);
        btn.addEventListener(DomEvent.Click, () =>
        {
            uiState.iconSubTab = id;
            onRedraw?.();
        });
        subTabs.append(btn);
    }
    panel.append(subTabs);

    if (activeSubTab === SUB_TABS.layout)
    {
        panel.append(buildLayoutTab(controller));
    }
    else if (activeSubTab === SUB_TABS.groups)
    {
        panel.append(buildGroupsTab(controller));
    }
    else
    {
        panel.append(buildIconsTab(controller, uiState));
    }
    return panel;
}

export const IconRailSubTabs = SUB_TABS;
