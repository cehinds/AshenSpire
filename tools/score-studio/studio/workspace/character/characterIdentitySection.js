// Section 2 of the Character Inspector: live portrait preview with drag-and-drop art assignment,
// ID, kind toggle, searchable Class dropdown, description, tags, and visual metadata.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { registries } from '../../studioCore.js';
import { GalleryClasses } from '../../galleryClasses.js';
import { uiIconGlyph, uiIconText } from '../../../engineAdapter.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { PatchCharacter } from './characterModel.js';
import { RenameCharacterId } from './characterRename.js';
import { ShowInspectedRecord } from '../inspector/inspectorState.js';
import { UploadCharacterArt } from './characterArtUpload.js';
import { ResolveCharacterPortrait } from './characterSprites.js';
import { OpenCodeLocation } from './characterCodeNav.js';
import {
    ActionButton,
    BindImageDropzone,
    BuildCharacterEmblemNode,
    OpenSpriteViewerModal,
    SearchablePicker,
    SectionCard,
    TextOf,
    UploadCharacterArtAsset,
} from './characterUiHelpers.js';

const {
    numbers: ciNums,
    flags: ciFlags,
    classes,
    glyphs,
    characterKinds,
    sizes,
    facings,
    codeFiles,
    defaults,
    separators,
    strings,
} = config;
const { identity: idKeys, sections: secKeys } = textKeys;
const HEX_COLOR_RE = new RegExp(strings.hexColorPattern);

function fieldBlock(labelText, control, fullWidth = ciFlags.no)
{
    const wrap = El(
        DomTag.Div,
        fullWidth
            ? classes.fieldFull
            : classes.field,
    );
    wrap.append(El(DomTag.Label, classes.fieldLabel, labelText), control);
    return wrap;
}

function buildPortraitColumn(character)
{
    const portrait = ResolveCharacterPortrait(character);
    const box = El(DomTag.Div, classes.portraitBox);
    box.title = TextOf(idKeys.portraitDrop);
    const emblem = BuildCharacterEmblemNode(character);
    const missingBadge = El(DomTag.Span, classes.portraitMissing, TextOf(idKeys.missingArt));
    box.append(emblem);
    if (!portrait.missing && portrait.src)
    {
        const img = El(DomTag.Image, classes.portraitImg);
        img.src = portrait.src;
        img.alt = character.name;
        img.addEventListener(DomEvent.Load, () =>
        {
            emblem.hidden = ciFlags.yes;
            missingBadge.hidden = ciFlags.yes;
        });
        img.addEventListener(DomEvent.Error, () =>
        {
            img.hidden = ciFlags.yes;
            emblem.hidden = ciFlags.no;
            missingBadge.hidden = ciFlags.no;
        });
        missingBadge.hidden = ciFlags.yes;
        box.append(img);
    }
    box.append(
        missingBadge,
        El(DomTag.Span, classes.portraitHint, TextOf(idKeys.portraitHoverHint)),
    );
    BindImageDropzone(
        box,
        async ({ dataUrl, name }) =>
        {
            const uploaded = await UploadCharacterArt({
                characterId: character.id,
                slot: secKeys.identity,
                fileName: name,
                dataUrl,
            });
            PatchCharacter(character.id, (draft) =>
            {
                draft.presentation.portraitDataUrl = uploaded.dataUrl;
                draft.presentation.art = uploaded.file || draft.presentation.art;
            });
            WorkspaceToast(TextOf(idKeys.portraitUpdated, { name: character.name }), null);
        },
        () => WorkspaceToast(TextOf(idKeys.invalidImage), null),
    );
    const actions = El(DomTag.Div, classes.portraitActions);
    actions.append(
        ActionButton(TextOf(idKeys.openArt), classes.ctlBtn, () => OpenSpriteViewerModal({
            label: character.name,
            src: portrait.src,
            file: portrait.file,
            sourceLabel: character.presentation.art || character.id,
        })),
        ActionButton(TextOf(idKeys.openCode), classes.ctlBtn, () => OpenCodeLocation(
            {
                file: codeFiles.characters,
                anchor: character.id,
            },
            character.id,
        )),
    );
    const hasCustomPortrait = Boolean(
        character.presentation.portraitDataUrl
        || character.presentation.art?.includes(separators.slash),
    );
    if (hasCustomPortrait)
    {
        actions.append(ActionButton(TextOf(idKeys.resetPortrait), classes.ctlBtn, () =>
        {
            PatchCharacter(character.id, (draft) =>
            {
                draft.presentation.portraitDataUrl = strings.empty;
                draft.presentation.art = character.classId || character.id;
            });
            WorkspaceToast(TextOf(idKeys.portraitReset, { name: character.name }), null);
        }));
    }
    const column = El(DomTag.Div, classes.portraitCol);
    column.append(box, actions);
    return column;
}

function buildKindToggle(character)
{
    const group = El(DomTag.Div, classes.segmented);
    const options = [
        {
            value: characterKinds.player,
            label: TextOf(idKeys.player),
        },
        {
            value: characterKinds.enemy,
            label: TextOf(idKeys.enemy),
        },
    ];
    for (const option of options)
    {
        const active = character.kind === option.value;
        const btn = ActionButton(option.label, classes.segBtn, () =>
        {
            PatchCharacter(character.id, (draft) =>
            {
                draft.kind = option.value;
                draft.enemy = option.value === characterKinds.enemy;
            });
        });
        btn.classList.toggle(classes.segActive, active);
        btn.setAttribute(DomAttr.ariaPressed, String(active));
        group.append(btn);
    }
    return group;
}

// The class's icon id never shows as text: its glyph, else its short label, else nothing.
function classBadgeText(iconId)
{
    return uiIconGlyph(iconId) ?? uiIconText(iconId);
}

function buildClassPicker(character)
{
    const classItems = [
        {
            id: strings.empty,
            label: TextOf(idKeys.noClass),
        },
        ...GalleryClasses().map((cls) => ({
            id: cls.id,
            label: cls.name,
            badge: classBadgeText(cls.glyph),
        })),
    ];
    return SearchablePicker({
        placeholder: TextOf(idKeys.classPlaceholder),
        ariaLabel: TextOf(idKeys.classLabel),
        items: classItems,
        value: character.classId,
        onPick: (pickedId) => PatchCharacter(character.id, (draft) =>
        {
            draft.classId = pickedId;
        }),
    });
}

function buildSelect(values, current, onChange)
{
    const select = El(DomTag.Select, classes.select);
    for (const value of values)
    {
        const opt = El(DomTag.Option, strings.empty, value || glyphs.minus);
        opt.value = value;
        opt.selected = value === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    return select;
}

function buildTextField(
    value,
    placeholder,
    onCommit,
    disabled = ciFlags.no,
)
{
    const input = El(DomTag.Input, classes.input);
    input.type = InputType.text;
    input.value = value ?? strings.empty;
    input.placeholder = placeholder;
    input.disabled = disabled;
    input.addEventListener(DomEvent.Change, () => onCommit(input.value.trim()));
    return input;
}

function buildGlyphPicker(character)
{
    const glyphSet = new Set();
    for (const cls of registries.classes?.all?.() ?? [])
    {
        if (cls?.glyph)
        {
            glyphSet.add(cls.glyph);
        }
    }
    for (const status of registries.statuses?.all?.() ?? [])
    {
        if (status?.icon)
        {
            glyphSet.add(status.icon);
        }
    }
    for (const relic of registries.relics?.all?.() ?? [])
    {
        if (relic?.icon)
        {
            glyphSet.add(relic.icon);
        }
    }
    if (character.presentation.glyph)
    {
        glyphSet.add(character.presentation.glyph);
    }
    const items = [
        { id: strings.empty, label: TextOf(idKeys.noneOption) },
        ...[...glyphSet].sort().map((id) => ({
            id,
            label: id.replaceAll(separators.dash, separators.space),
            badge: id,
        })),
    ];
    return SearchablePicker({
        placeholder: TextOf(idKeys.glyphPlaceholder),
        ariaLabel: TextOf(idKeys.glyph),
        items,
        value: character.presentation.glyph || strings.empty,
        onPick: (picked) => PatchCharacter(character.id, (draft) =>
        {
            draft.presentation.glyph = picked;
        }),
    });
}

function buildTintPicker(character)
{
    const row = El(DomTag.Div, classes.colorRow);
    const current = character.presentation.tint || strings.empty;
    const swatch = El(DomTag.Input, classes.colorSwatch);
    swatch.type = InputType.color;
    swatch.value = HEX_COLOR_RE.test(current) ? current : strings.defaultSwatchHex;
    swatch.setAttribute(DomAttr.ariaLabel, TextOf(idKeys.tint));
    const text = buildTextField(current, strings.defaultTintPlaceholder, (val) =>
    {
        if (HEX_COLOR_RE.test(val))
        {
            swatch.value = val;
        }
        PatchCharacter(character.id, (draft) =>
        {
            draft.presentation.tint = val;
        });
    });
    swatch.addEventListener(DomEvent.Change, () =>
    {
        text.value = swatch.value;
        PatchCharacter(character.id, (draft) =>
        {
            draft.presentation.tint = swatch.value;
        });
    });
    row.append(swatch, text);
    return row;
}

function buildNumberField(value, step, onCommit)
{
    const input = El(DomTag.Input, classes.input);
    input.type = InputType.number;
    input.step = String(step);
    input.value = String(value ?? ciNums.zero);
    input.addEventListener(DomEvent.Change, () => onCommit(Number(input.value) || ciNums.zero));
    return input;
}

function buildTagsEditor(character)
{
    const wrap = El(DomTag.Div, strings.empty);
    const list = El(DomTag.Div, classes.chipList);
    for (const tag of character.tags ?? [])
    {
        const chip = El(DomTag.Span, classes.chip, tag);
        const rm = ActionButton(glyphs.remove, classes.chipRemove, () =>
        {
            PatchCharacter(character.id, (draft) =>
            {
                draft.tags = (draft.tags ?? []).filter((entry) => entry !== tag);
            });
        });
        chip.append(rm);
        list.append(chip);
    }
    const addRow = El(DomTag.Div, classes.inlineAdd);
    const input = El(DomTag.Input, classes.input);
    input.type = InputType.text;
    input.placeholder = TextOf(idKeys.addTagPlaceholder);
    const commitTag = () =>
    {
        const next = input.value.trim();
        if (!next)
        {
            return;
        }
        PatchCharacter(character.id, (draft) =>
        {
            if (!(draft.tags ?? []).includes(next))
            {
                draft.tags = [...(draft.tags ?? []), next];
            }
        });
    };
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            commitTag();
        }
    });
    addRow.append(input, ActionButton(TextOf(idKeys.addTag), classes.ctlBtn, commitTag));
    wrap.append(list, addRow);
    return wrap;
}

function commitId(character, value, input)
{
    const problem = RenameCharacterId(character.id, value);
    if (problem)
    {
        input.value = character.id;
        WorkspaceToast(TextOf(idKeys[problem]), null);
        return;
    }
    if (value === character.id)
    {
        return;
    }
    ShowInspectedRecord(config.kindId, value);
    WorkspaceToast(TextOf(idKeys.idRenamed, { from: character.id, to: value }), null);
}

function buildHeroFields(character)
{
    const stack = El(DomTag.Div, classes.identityHeroFields);
    const idInput = buildTextField(
        character.id,
        strings.empty,
        (value) => commitId(character, value, idInput),
        character.builtin,
    );
    idInput.title = character.builtin
        ? TextOf(idKeys.idLocked)
        : strings.empty;
    stack.append(
        fieldBlock(
            character.builtin
                ? TextOf(idKeys.builtInLock)
                : TextOf(idKeys.id),
            idInput,
        ),
        fieldBlock(TextOf(idKeys.kind), buildKindToggle(character)),
        fieldBlock(TextOf(idKeys.classLabel), buildClassPicker(character)),
    );
    return stack;
}

function buildMetadataFields(character)
{
    const grid = El(DomTag.Div, classes.fieldGrid);
    const desc = El(DomTag.TextArea, classes.textarea);
    desc.value = character.description ?? strings.empty;
    desc.placeholder = TextOf(idKeys.descriptionPlaceholder);
    desc.addEventListener(DomEvent.Change, () => PatchCharacter(character.id, (draft) =>
    {
        draft.description = desc.value;
    }));
    const sizeSelect = buildSelect(sizes, character.presentation.size, (val) =>
    {
        PatchCharacter(character.id, (draft) =>
        {
            draft.presentation.size = val;
            draft.enemyProfile.size = val;
        });
    });
    const facingSelect = buildSelect(facings, character.presentation.artFaces, (val) =>
    {
        PatchCharacter(character.id, (draft) =>
        {
            draft.presentation.artFaces = val;
        });
    });
    grid.append(
        fieldBlock(TextOf(idKeys.size), sizeSelect),
        fieldBlock(TextOf(idKeys.artFaces), facingSelect),
        fieldBlock(TextOf(idKeys.spriteScale), buildNumberField(
            character.presentation.spriteScale,
            defaults.scaleStep,
            (val) => PatchCharacter(character.id, (draft) =>
            {
                draft.presentation.spriteScale = val;
            }),
        )),
        fieldBlock(TextOf(idKeys.footAnchor), buildNumberField(
            character.presentation.footAnchor,
            defaults.footAnchorStep,
            (val) => PatchCharacter(character.id, (draft) =>
            {
                draft.presentation.footAnchor = val;
            }),
        )),
        fieldBlock(TextOf(idKeys.glyph), buildGlyphPicker(character), ciFlags.yes),
        fieldBlock(TextOf(idKeys.tint), buildTintPicker(character), ciFlags.yes),
        fieldBlock(TextOf(idKeys.description), desc, ciFlags.yes),
        fieldBlock(TextOf(idKeys.tags), buildTagsEditor(character), ciFlags.yes),
    );
    return grid;
}

/** Builds Section 2 (Identity & Portrait Art) for the Character Inspector. */
export function BuildIdentitySection(character)
{
    const hero = El(DomTag.Div, classes.identityHero);
    hero.append(buildPortraitColumn(character), buildHeroFields(character));
    const meta = character.classId || character.tier || character.kind;
    return SectionCard(
        secKeys.identity,
        TextOf(secKeys.identity),
        meta,
        [
            hero,
            buildMetadataFields(character),
        ],
    );
}
