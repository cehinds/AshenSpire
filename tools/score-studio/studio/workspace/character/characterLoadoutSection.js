// Section 4 of the Character Inspector: Main Hand & Off Hand (with 1H/2H grip rules), Armor/Outfit,
// Equip Slot, Starting Relics, and Player-only Flasks / Ability Card / Signature Card / Skill Feats.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { FillTemplate } from '../../../../../src/model/textTemplate.js';
import { armamentIconAsset } from '../../../../../src/model/equipmentArt.js';
import { armourMenuAsset } from '../../../../../src/model/paintedOutfitArt.js';
import { relicArtAsset } from '../../../../../src/model/relicArt.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { SelectStudioCard, SelectStudioItem } from '../../cardGallery.js';
import { registries } from '../../studioCore.js';
import { state } from '../../studioState.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { OpenRecordJson } from '../nav/navCode.js';
import {
    IsTwoHandedWeapon,
    LastCharacterSyncInfo,
    PatchCharacter,
} from './characterModel.js';
import { OpenCodeLocation } from './characterCodeNav.js';
import {
    ProjectArmaments,
    ProjectArmour,
    ProjectRelics,
    WithProjectPieces,
} from './projectGearChoices.js';
import {
    ActionButton,
    SearchablePicker,
    SectionCard,
    TextOf,
} from './characterUiHelpers.js';

const {
    numbers: ciNums,
    flags: ciFlags,
    attributes,
    dragMime,
    classes,
    glyphs,
    slots,
    itemKinds,
    codeFiles,
    assetPatterns,
    separators,
    strings,
} = config;
const { loadout: lKeys, sections: secKeys } = textKeys;
const expandedSlots = new Set();
const swapOpenSlots = new Set();

function armamentPieces()
{
    return WithProjectPieces(registries.equipment?.armaments ?? [], ProjectArmaments());
}

function armourPieces()
{
    return WithProjectPieces(registries.equipment?.armour ?? [], ProjectArmour());
}

function findArmament(id)
{
    return armamentPieces().find((piece) => piece.id === id) ?? null;
}

function findArmour(id, classId)
{
    const list = armourPieces();
    return list.find((piece) => piece.id === id && (!classId || piece.classId === classId))
        ?? list.find((piece) => piece.id === id)
        ?? null;
}

function findRelic(id)
{
    if (!id)
    {
        return null;
    }
    if (registries.relics?.has?.(id))
    {
        return registries.relics.get(id);
    }
    return (registries.gameProfile?.content?.enemyRelics ?? []).find((item) => item.id === id)
        ?? ProjectRelics().find((item) => item.id === id)
        ?? null;
}

function itemThumbnailFor(kind, piece, classId)
{
    if (!piece)
    {
        return strings.empty;
    }
    if (kind === itemKinds.armour)
    {
        return armourMenuAsset(piece.classId || classId, piece.id) ?? strings.empty;
    }
    if (kind === itemKinds.relic)
    {
        // Unpainted relics use the existing empty-slot glyph.
        return relicArtAsset(piece) ?? strings.empty;
    }
    return armamentIconAsset(piece)
        || FillTemplate(assetPatterns.weaponIcon, { id: piece.id });
}

function studioItemKeyFor(kind, piece, classId)
{
    if (!piece)
    {
        return strings.empty;
    }
    if (kind === itemKinds.armour)
    {
        const cls = piece.classId || classId;
        const found = state.items.find((item) => item.kind === itemKinds.armour
            && item.pieceId === piece.id
            && (!cls || item.classId === cls));
        const fallbackKey = [
            itemKinds.armour,
            [cls, piece.id].join(separators.dot),
        ].join(separators.colon);
        return found?.key ?? fallbackKey;
    }
    return [kind, piece.id].join(separators.colon);
}

function itemCodePlace(kind, piece)
{
    const file = kind === itemKinds.armour
        ? codeFiles.outfits
        : (kind === itemKinds.relic
            ? codeFiles.relics
            : codeFiles.weapons);
    return {
        file,
        anchor: piece?.id || strings.empty,
    };
}

function readDroppedItemId(event)
{
    const raw = event.dataTransfer?.getData(dragMime.studioItem)
        || event.dataTransfer?.getData(dragMime.text)
        || strings.empty;
    const trimmed = raw.trim();
    if (!trimmed)
    {
        return strings.empty;
    }
    if (trimmed.includes(separators.colon))
    {
        const after = trimmed.split(separators.colon)[ciNums.one] ?? strings.empty;
        return after.includes(separators.dot)
            ? after.split(separators.dot)[ciNums.one]
            : after;
    }
    return trimmed;
}

function bindSlotDrop(cardNode, slotLabel, onAssign)
{
    cardNode.addEventListener(DomEvent.DragOver, (event) =>
    {
        event.preventDefault();
        if (event.dataTransfer)
        {
            event.dataTransfer.dropEffect = dragMime.copyEffect;
        }
        cardNode.classList.add(classes.dropHover);
    });
    cardNode.addEventListener(
        DomEvent.DragLeave,
        () => cardNode.classList.remove(classes.dropHover),
    );
    cardNode.addEventListener(DomEvent.Drop, (event) =>
    {
        event.preventDefault();
        cardNode.classList.remove(classes.dropHover);
        const droppedId = readDroppedItemId(event);
        if (!droppedId)
        {
            WorkspaceToast(TextOf(lKeys.invalidDrop), null);
            return;
        }
        onAssign(droppedId);
        WorkspaceToast(TextOf(lKeys.droppedItem, {
            item: droppedId,
            slot: slotLabel,
        }), null);
    });
}

function buildThumbNode(src, altText)
{
    if (!src)
    {
        return El(DomTag.Div, classes.slotThumbEmpty, glyphs.missing);
    }
    const wrap = El(DomTag.Div, classes.slotThumb);
    const img = El(DomTag.Image, strings.empty);
    img.src = src;
    img.alt = altText;
    img.addEventListener(DomEvent.Error, () =>
    {
        wrap.className = classes.slotThumbEmpty;
        wrap.replaceChildren(glyphs.missing);
    });
    wrap.append(img);
    return wrap;
}

function summaryLinesFor(kind, piece)
{
    const lines = [];
    if (piece.rarity)
    {
        lines.push(TextOf(lKeys.rarityStat, { value: piece.rarity }));
    }
    if (piece.slot)
    {
        lines.push(TextOf(lKeys.slotStat, { value: piece.slot }));
    }
    if (piece.grip)
    {
        lines.push(TextOf(lKeys.gripStat, { value: piece.grip }));
    }
    const poise = piece.poise ?? piece.poiseThreshold;
    if (poise !== undefined)
    {
        lines.push(TextOf(lKeys.poiseStat, { value: poise }));
    }
    const grants = piece.grantedCards ?? piece.grants ?? [];
    if (grants.length)
    {
        lines.push(TextOf(lKeys.grantsStat, { value: grants.join(separators.comma) }));
    }
    if (kind === itemKinds.armour && piece.classId)
    {
        lines.push(TextOf(lKeys.outfitStat, { value: piece.classId }));
    }
    if (piece.description || piece.effect)
    {
        lines.push(piece.description || piece.effect);
    }
    return lines;
}

function buildSlotDetailNode(kind, piece, expanded)
{
    const detail = El(DomTag.Div, classes.slotDetail);
    detail.hidden = !expanded;
    for (const line of summaryLinesFor(kind, piece))
    {
        detail.append(El(DomTag.Div, classes.muted, line));
    }
    return detail;
}

function buildSlotActions({
    slotKey,
    kind,
    piece,
    classId,
    onClear,
    detailNode,
    pickerRow,
})
{
    const actions = El(DomTag.Div, classes.slotActions);
    const expandBtn = ActionButton(
        expandedSlots.has(slotKey)
            ? glyphs.open
            : glyphs.closed,
        classes.ctlBtn,
        () =>
        {
            const next = !expandedSlots.has(slotKey);
            if (next)
            {
                expandedSlots.add(slotKey);
            }
            else
            {
                expandedSlots.delete(slotKey);
            }
            detailNode.hidden = !next;
            expandBtn.textContent = next
                ? glyphs.open
                : glyphs.closed;
        },
        TextOf(lKeys.expand),
    );
    const swapBtn = ActionButton(
        TextOf(lKeys.swap),
        classes.ctlBtn,
        () =>
        {
            const next = !swapOpenSlots.has(slotKey);
            if (next)
            {
                swapOpenSlots.add(slotKey);
            }
            else
            {
                swapOpenSlots.delete(slotKey);
            }
            if (pickerRow)
            {
                pickerRow.hidden = !next;
            }
            swapBtn.classList.toggle(classes.segActive, next);
        },
        TextOf(lKeys.swapTip),
    );
    swapBtn.classList.toggle(classes.segActive, swapOpenSlots.has(slotKey));
    const inspectBtn = ActionButton(
        TextOf(lKeys.inspectItem),
        classes.ctlBtn,
        () => SelectStudioItem(studioItemKeyFor(kind, piece, classId)),
    );
    const codeBtn = ActionButton(
        TextOf(lKeys.openCode),
        classes.ctlBtn,
        () => OpenCodeLocation(itemCodePlace(kind, piece)),
    );
    const clearBtn = ActionButton(
        glyphs.remove,
        classes.ctlBtn,
        onClear,
        TextOf(lKeys.clear),
    );
    actions.append(
        expandBtn,
        swapBtn,
        inspectBtn,
        codeBtn,
        clearBtn,
    );
    return actions;
}

function buildEquipmentSlotCard({
    slotKey,
    slotLabel,
    kind,
    piece,
    classId,
    choices,
    disabled,
    disabledNote,
    onAssign,
    onClear,
})
{
    const card = El(DomTag.Div, classes.slotCard);
    card.dataset[attributes.slotData] = slotKey;
    card.classList.toggle(classes.slotDisabled, Boolean(disabled));
    card.classList.toggle(classes.slotEmpty, !piece);
    const head = El(DomTag.Div, classes.slotHeader);
    const thumb = buildThumbNode(itemThumbnailFor(kind, piece, classId), piece?.name || slotLabel);
    const info = El(DomTag.Div, classes.slotInfo);
    info.append(
        El(DomTag.Span, classes.slotBadge, slotLabel),
        El(DomTag.Span, classes.slotName, piece?.name || piece?.id || TextOf(lKeys.emptySlot)),
    );
    head.append(thumb, info);
    const detail = piece
        ? buildSlotDetailNode(kind, piece, expandedSlots.has(slotKey))
        : null;
    let pickerRow = null;
    if (!(disabled && disabledNote))
    {
        pickerRow = El(DomTag.Div, classes.slotPickerRow);
        pickerRow.append(SearchablePicker({
            placeholder: TextOf(lKeys.pickPlaceholder),
            ariaLabel: slotLabel,
            items: choices,
            value: piece?.id || strings.empty,
            onPick: (pickedId) =>
            {
                swapOpenSlots.delete(slotKey);
                onAssign(pickedId);
            },
        }));
        if (piece && !swapOpenSlots.has(slotKey))
        {
            pickerRow.hidden = ciFlags.yes;
        }
        bindSlotDrop(card, slotLabel, onAssign);
    }
    if (piece && detail)
    {
        head.append(buildSlotActions({
            slotKey,
            kind,
            piece,
            classId,
            onClear,
            detailNode: detail,
            pickerRow,
        }));
    }
    card.append(head);
    if (disabled && disabledNote)
    {
        card.append(El(DomTag.Div, classes.noteBanner, disabledNote));
    }
    else if (pickerRow)
    {
        card.append(pickerRow);
    }
    if (detail)
    {
        card.append(detail);
    }
    return card;
}

function armamentChoices()
{
    return armamentPieces().map((piece) => ({
        id: piece.id,
        label: piece.name || piece.id,
        badge: piece.grip || piece.slot || strings.empty,
    }));
}

function armourChoices(classId)
{
    const list = armourPieces();
    const filtered = classId
        ? list.filter((piece) => !piece.classId || piece.classId === classId)
        : list;
    const seen = new Set();
    return (filtered.length ? filtered : list)
        .filter((piece) =>
        {
            if (seen.has(piece.id))
            {
                return ciFlags.no;
            }
            seen.add(piece.id);
            return ciFlags.yes;
        })
        .map((piece) => ({
            id: piece.id,
            label: piece.name || piece.id,
            badge: piece.classId || strings.empty,
        }));
}

function relicChoices()
{
    const builtRelics = registries.relics?.all?.() ?? [];
    const playerRelics = WithProjectPieces(builtRelics, ProjectRelics()).map((item) => ({
        id: item.id,
        label: item.name || item.id,
        badge: item.rarity || strings.empty,
    }));
    const enemyRelics = (registries.gameProfile?.content?.enemyRelics ?? []).map((item) => ({
        id: item.id,
        label: item.name || item.id,
        badge: config.characterKinds.enemy,
    }));
    return [...playerRelics, ...enemyRelics];
}

function buildRelicsBlock(character, choices)
{
    const wrap = El(DomTag.Div, classes.statGroup);
    wrap.append(El(DomTag.Div, classes.fieldLabel, TextOf(lKeys.relicsTitle)));
    const fixed = [
        {
            key: lKeys.startingRelic,
            field: slots.startingRelic,
            id: character.loadout.startingRelic,
            assign: (val) => PatchCharacter(character.id, (d) =>
            {
                d.loadout.startingRelic = val;
            }),
        },
        {
            key: lKeys.kitRelic,
            field: slots.kitRelic,
            id: character.loadout.kitRelic,
            assign: (val) => PatchCharacter(character.id, (d) =>
            {
                d.loadout.kitRelic = val;
            }),
        },
    ];
    for (const row of fixed)
    {
        wrap.append(buildEquipmentSlotCard({
            slotKey: row.key,
            slotLabel: TextOf(row.key),
            kind: itemKinds.relic,
            piece: findRelic(row.id),
            classId: character.classId,
            choices,
            onAssign: row.assign,
            onClear: () => row.assign(strings.empty),
        }));
    }
    for (const relicId of character.loadout.relics ?? [])
    {
        wrap.append(buildEquipmentSlotCard({
            slotKey: [lKeys.extraRelics, relicId].join(separators.colon),
            slotLabel: TextOf(lKeys.extraRelics),
            kind: itemKinds.relic,
            piece: findRelic(relicId),
            classId: character.classId,
            choices,
            onAssign: (nextId) => PatchCharacter(character.id, (d) =>
            {
                d.loadout.relics = (d.loadout.relics ?? []).map((id) => (
                    id === relicId
                        ? nextId
                        : id
                ));
            }),
            onClear: () => PatchCharacter(character.id, (d) =>
            {
                d.loadout.relics = (d.loadout.relics ?? []).filter((id) => id !== relicId);
            }),
        }));
    }
    wrap.append(SearchablePicker({
        placeholder: TextOf(lKeys.pickRelicPlaceholder),
        ariaLabel: TextOf(lKeys.extraRelics),
        items: choices,
        value: strings.empty,
        onPick: (pickedId) =>
        {
            if (!pickedId)
            {
                return;
            }
            PatchCharacter(character.id, (draft) =>
            {
                if (!(draft.loadout.relics ?? []).includes(pickedId))
                {
                    draft.loadout.relics = [...(draft.loadout.relics ?? []), pickedId];
                }
            });
        },
    }));
    return wrap;
}

function buildFlaskInput(
    character,
    labelText,
    fieldKey,
    current,
)
{
    const wrap = El(DomTag.Div, classes.field);
    const input = El(DomTag.Input, classes.input);
    input.type = InputType.number;
    input.min = strings.zeroText;
    input.value = String(current ?? ciNums.zero);
    input.setAttribute(DomAttr.ariaLabel, labelText);
    input.addEventListener(DomEvent.Change, () => PatchCharacter(character.id, (draft) =>
    {
        const rawVal = Math.round(Number(input.value) || ciNums.zero);
        draft.loadout.flasks[fieldKey] = Math.max(ciNums.zero, rawVal);
    }));
    wrap.append(El(DomTag.Label, classes.fieldLabel, labelText), input);
    return wrap;
}

function buildCardSlotRow(
    labelText,
    cardId,
    cardItems,
    onPick,
)
{
    const wrap = El(DomTag.Div, classes.fieldFull);
    wrap.append(El(DomTag.Label, classes.fieldLabel, labelText));
    const row = El(DomTag.Div, classes.inlineAdd);
    row.append(SearchablePicker({
        placeholder: TextOf(lKeys.pickCardPlaceholder),
        ariaLabel: labelText,
        items: cardItems,
        value: cardId,
        onPick,
    }));
    if (cardId)
    {
        row.append(
            ActionButton(glyphs.inspect, classes.ctlBtn, () => SelectStudioCard(cardId)),
            ActionButton(
                glyphs.code,
                classes.ctlBtn,
                () => OpenRecordJson(config.cardKindId, cardId),
            ),
        );
    }
    wrap.append(row);
    return wrap;
}

function buildPlayerExtrasBlock(character)
{
    const wrap = El(DomTag.Div, classes.statGroup);
    wrap.append(El(DomTag.Div, classes.fieldLabel, TextOf(lKeys.playerExtras)));
    const grid = El(DomTag.Div, classes.fieldGrid);
    const cardItems = state.cards.map((card) => ({
        id: card.id,
        label: card.name || card.id,
        badge: card.type || strings.empty,
    }));
    grid.append(
        buildFlaskInput(
            character,
            TextOf(lKeys.hpFlasks),
            config.statIds.hp,
            character.loadout.flasks?.hp,
        ),
        buildFlaskInput(
            character,
            TextOf(lKeys.manaFlasks),
            config.derivedRuleIds.mp,
            character.loadout.flasks?.mana,
        ),
        buildCardSlotRow(
            TextOf(lKeys.abilityCard),
            character.loadout.abilityCard,
            cardItems,
            (val) =>
            {
                PatchCharacter(character.id, (draft) =>
                {
                    draft.loadout.abilityCard = val;
                });
            },
        ),
        buildCardSlotRow(
            TextOf(lKeys.signatureCard),
            character.loadout.signatureCard,
            cardItems,
            (val) =>
            {
                PatchCharacter(character.id, (draft) =>
                {
                    draft.loadout.signatureCard = val;
                });
            },
        ),
    );
    const featWrap = El(DomTag.Div, classes.fieldFull);
    featWrap.append(El(DomTag.Label, classes.fieldLabel, TextOf(lKeys.skillFeats)));
    const chips = El(DomTag.Div, classes.chipList);
    for (const featId of character.loadout.skillFeats ?? [])
    {
        const chip = El(DomTag.Span, classes.chip, featId);
        const rmFeat = ActionButton(
            glyphs.remove,
            classes.chipRemove,
            () => PatchCharacter(character.id, (d) =>
            {
                d.loadout.skillFeats = (d.loadout.skillFeats ?? []).filter((id) => id !== featId);
            }),
        );
        chip.append(rmFeat);
        chips.append(chip);
    }
    const featItems = (registries.classSkillFeats ?? []).map((feat) => ({
        id: feat.id,
        label: feat.name || feat.id,
        badge: feat.classId || strings.empty,
    }));
    featWrap.append(chips, SearchablePicker({
        placeholder: TextOf(lKeys.addFeatPlaceholder),
        ariaLabel: TextOf(lKeys.skillFeats),
        items: featItems,
        value: strings.empty,
        onPick: (featId) =>
        {
            if (!featId)
            {
                return;
            }
            PatchCharacter(character.id, (draft) =>
            {
                if (!(draft.loadout.skillFeats ?? []).includes(featId))
                {
                    draft.loadout.skillFeats = [...(draft.loadout.skillFeats ?? []), featId];
                }
            });
        },
    }));
    grid.append(featWrap);
    wrap.append(grid);
    return wrap;
}

/** Builds Section 4 (Starting Loadout: Weapons, Armor/Outfit, Relics & Player Extras). */
export function BuildLoadoutSection(character)
{
    const weapons = armamentChoices();
    const armors = armourChoices(character.classId);
    const relics = relicChoices();
    const mainPiece = findArmament(character.loadout.mainHand);
    const twoHanded = IsTwoHandedWeapon(character.loadout.mainHand);
    const nodes = [
        buildEquipmentSlotCard({
            slotKey: slots.mainHand,
            slotLabel: TextOf(lKeys.mainHand),
            kind: itemKinds.weapon,
            piece: mainPiece,
            classId: character.classId,
            choices: weapons,
            onAssign: (id) => PatchCharacter(character.id, (draft) =>
            {
                draft.loadout.mainHand = id;
                if (IsTwoHandedWeapon(id))
                {
                    draft.loadout.offHand = strings.empty;
                }
            }),
            onClear: () => PatchCharacter(character.id, (draft) =>
            {
                draft.loadout.mainHand = strings.empty;
            }),
        }),
        buildEquipmentSlotCard({
            slotKey: slots.offHand,
            slotLabel: TextOf(lKeys.offHand),
            kind: itemKinds.weapon,
            piece: findArmament(character.loadout.offHand),
            classId: character.classId,
            choices: weapons,
            disabled: twoHanded,
            disabledNote: TextOf(lKeys.twoHandNote),
            onAssign: (id) => PatchCharacter(character.id, (draft) =>
            {
                draft.loadout.offHand = id;
            }),
            onClear: () => PatchCharacter(character.id, (draft) =>
            {
                draft.loadout.offHand = strings.empty;
            }),
        }),
        buildEquipmentSlotCard({
            slotKey: slots.armor,
            slotLabel: TextOf(lKeys.armor),
            kind: itemKinds.armour,
            piece: findArmour(character.loadout.armor, character.classId),
            classId: character.classId,
            choices: armors,
            onAssign: (id) => PatchCharacter(character.id, (draft) =>
            {
                draft.loadout.armor = id;
            }),
            onClear: () => PatchCharacter(character.id, (draft) =>
            {
                draft.loadout.armor = strings.empty;
            }),
        }),
        buildEquipmentSlotCard({
            slotKey: slots.equipSlot,
            slotLabel: TextOf(lKeys.equipSlot),
            kind: itemKinds.weapon,
            piece: findArmament(character.loadout.equipSlot),
            classId: character.classId,
            choices: weapons,
            onAssign: (id) => PatchCharacter(character.id, (draft) =>
            {
                draft.loadout.equipSlot = id;
            }),
            onClear: () => PatchCharacter(character.id, (draft) =>
            {
                draft.loadout.equipSlot = strings.empty;
            }),
        }),
        buildRelicsBlock(character, relics),
    ];
    if (!character.enemy)
    {
        nodes.push(buildPlayerExtrasBlock(character));
    }
    const syncInfo = LastCharacterSyncInfo(character.id);
    if (syncInfo)
    {
        nodes.unshift(El(DomTag.Div, classes.syncBadge, TextOf(lKeys.syncUpdated, {
            cards: syncInfo.cards,
        })));
    }
    const meta = [
        character.loadout.mainHand,
        character.loadout.armor,
    ]
        .filter(Boolean)
        .join(separators.comma);
    return SectionCard(
        secKeys.loadout,
        TextOf(secKeys.loadout),
        meta,
        nodes,
    );
}
