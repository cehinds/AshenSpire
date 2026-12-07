// Section 2 of the Character Inspector: live portrait preview with drag-and-drop art assignment,
// ID, kind toggle, searchable Class dropdown, description, tags, and visual metadata.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { DomEvent, KeyName } from '../../kit/dom.js';
import { registries } from '../../studioCore.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { PatchCharacter } from './characterModel.js';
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
} from './characterUiHelpers.js';

const {
    tags,
    inputTypes,
    attributes,
    events,
    classes,
    glyphs,
    characterKinds,
    tiers,
    sizes,
    facings,
    codeFiles,
    strings,
} = config;
const { identity: idKeys, sections: secKeys } = textKeys;

function fieldBlock(labelText, control, fullWidth = false)
{
    const wrap = El(
        tags.div,
        fullWidth
            ? classes.fieldFull
            : classes.field,
    );
    wrap.append(El(tags.label, classes.fieldLabel, labelText), control);
    return wrap;
}

function buildPortraitColumn(character)
{
    const portrait = ResolveCharacterPortrait(character);
    const box = El(tags.div, classes.portraitBox);
    box.title = TextOf(idKeys.portraitDrop);
    const emblem = BuildCharacterEmblemNode(character);
    const missingBadge = El(tags.span, classes.portraitMissing, TextOf(idKeys.missingArt));
    box.append(emblem);
    if (!portrait.missing && portrait.src)
    {
        const img = El(tags.img, classes.portraitImg);
        img.src = portrait.src;
        img.alt = character.name;
        img.addEventListener(events.load, () =>
        {
            emblem.hidden = true;
            missingBadge.hidden = true;
        });
        img.addEventListener(events.error, () =>
        {
            img.hidden = true;
            emblem.hidden = false;
            missingBadge.hidden = false;
        });
        missingBadge.hidden = true;
        box.append(img);
    }
    box.append(
        missingBadge,
        El(tags.span, classes.portraitHint, TextOf(idKeys.portraitHoverHint)),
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
    const actions = El(tags.div, classes.portraitActions);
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
    if (character.presentation.portraitDataUrl || character.presentation.art?.includes(config.separators.slash))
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
    const column = El(tags.div, strings.empty);
    column.append(box, actions);
    return column;
}

function buildKindToggle(character)
{
    const group = El(tags.div, classes.segmented);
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
        btn.setAttribute(attributes.ariaPressed, String(active));
        group.append(btn);
    }
    return group;
}

function buildClassPicker(character)
{
    const classItems = [
        {
            id: strings.empty,
            label: TextOf(idKeys.noClass),
        },
        ...(registries.classes?.all?.() ?? []).map((cls) => ({
            id: cls.id,
            label: cls.name || cls.id,
            badge: cls.glyph || strings.empty,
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
    const select = El(tags.select, classes.select);
    for (const value of values)
    {
        const opt = El(tags.option, strings.empty, value || glyphs.minus);
        opt.value = value;
        opt.selected = value === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    return select;
}

function buildTextField(value, placeholder, onCommit, disabled = false)
{
    const input = El(tags.input, classes.input);
    input.type = inputTypes.text;
    input.value = value ?? strings.empty;
    input.placeholder = placeholder;
    input.disabled = disabled;
    input.addEventListener(DomEvent.Change, () => onCommit(input.value.trim()));
    return input;
}

function buildNumberField(value, step, onCommit)
{
    const input = El(tags.input, classes.input);
    input.type = inputTypes.number;
    input.step = String(step);
    input.value = String(value ?? 0);
    input.addEventListener(DomEvent.Change, () => onCommit(Number(input.value) || 0));
    return input;
}

function buildTagsEditor(character)
{
    const wrap = El(tags.div, strings.empty);
    const list = El(tags.div, classes.chipList);
    for (const tag of character.tags ?? [])
    {
        const chip = El(tags.span, classes.chip, tag);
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
    const addRow = El(tags.div, classes.inlineAdd);
    const input = El(tags.input, classes.input);
    input.type = inputTypes.text;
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

function buildMetadataFields(character)
{
    const grid = El(tags.div, classes.fieldGrid);
    const idInput = buildTextField(
        character.id,
        strings.empty,
        () => undefined,
        true,
    );
    const desc = El(tags.textarea, classes.textarea);
    desc.value = character.description ?? strings.empty;
    desc.placeholder = TextOf(idKeys.descriptionPlaceholder);
    desc.addEventListener(DomEvent.Change, () => PatchCharacter(character.id, (draft) =>
    {
        draft.description = desc.value;
    }));
    const tierSelect = buildSelect(tiers, character.tier ?? strings.empty, (val) =>
    {
        PatchCharacter(character.id, (draft) =>
        {
            draft.tier = val;
            draft.enemyProfile.tier = val;
        });
    });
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
        fieldBlock(
            character.builtin
                ? TextOf(idKeys.builtInLock)
                : TextOf(idKeys.id),
            idInput,
        ),
        fieldBlock(TextOf(idKeys.kind), buildKindToggle(character)),
        fieldBlock(TextOf(idKeys.classLabel), buildClassPicker(character), true),
        fieldBlock(TextOf(idKeys.tier), tierSelect),
        fieldBlock(TextOf(idKeys.size), sizeSelect),
        fieldBlock(TextOf(idKeys.glyph), buildTextField(character.presentation.glyph, strings.empty, (val) =>
        {
            PatchCharacter(character.id, (draft) =>
            {
                draft.presentation.glyph = val;
            });
        })),
        fieldBlock(TextOf(idKeys.tint), buildTextField(character.presentation.tint, strings.empty, (val) =>
        {
            PatchCharacter(character.id, (draft) =>
            {
                draft.presentation.tint = val;
            });
        })),
        fieldBlock(TextOf(idKeys.spriteScale), buildNumberField(
            character.presentation.spriteScale,
            config.defaults.scaleStep,
            (val) => PatchCharacter(character.id, (draft) =>
            {
                draft.presentation.spriteScale = val;
            }),
        )),
        fieldBlock(TextOf(idKeys.footAnchor), buildNumberField(
            character.presentation.footAnchor,
            1,
            (val) => PatchCharacter(character.id, (draft) =>
            {
                draft.presentation.footAnchor = val;
            }),
        )),
        fieldBlock(TextOf(idKeys.artFaces), facingSelect),
        fieldBlock(TextOf(idKeys.description), desc, true),
        fieldBlock(TextOf(idKeys.tags), buildTagsEditor(character), true),
    );
    return grid;
}

/** Builds Section 2 (Identity & Portrait Art) for the Character Inspector. */
export function BuildIdentitySection(character)
{
    const top = El(tags.div, classes.identityGrid);
    top.append(buildPortraitColumn(character), buildMetadataFields(character));
    const meta = character.classId || character.tier || character.kind;
    return SectionCard(secKeys.identity, TextOf(secKeys.identity), meta, [top]);
}
