// Character Gallery filter bar (All / Player / Enemy pills, Class filter, Tier filter, and
// Create Character button) integrated directly with galleryGrid.js.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { registries } from '../../studioCore.js';
import { state } from '../../studioState.js';
import { El } from '../kit/el.js';
import { CustomModal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { NotifyGalleryFilter } from '../gallery/galleryFilterState.js';
import { BuiltinRecordsOf } from '../kinds/kindRecords.js';
import { ShowInspectedRecord } from '../inspector/inspectorState.js';
import { RevealPane } from '../hosted/revealPane.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { CreateCharacterFromTemplate } from './characterModel.js';
import { ActionButton, TextOf } from './characterUiHelpers.js';

const {
    attributes,
    classes,
    characterKinds,
    tiers,
    kindId,
    strings,
} = config;
const { gallery: gKeys, header: hKeys } = textKeys;

const filterState = {
    kind: characterKinds.all,
    classId: strings.empty,
    tier: strings.empty,
};

/** Resets Character Gallery filters to defaults (for tests and clear actions). */
export function ResetCharacterGalleryFilter()
{
    filterState.kind = characterKinds.all;
    filterState.classId = strings.empty;
    filterState.tier = strings.empty;
}

/** Updates one or more Character Gallery filter values and triggers a gallery redraw. */
export function SetCharacterGalleryFilter(patch)
{
    Object.assign(filterState, patch);
    NotifyGalleryFilter();
}

/** Reads the current Character Gallery filter state. */
export function CharacterGalleryFilterState()
{
    return {
        ...filterState,
    };
}

/** True when a gallery entry passes the Character Gallery kind, class, and tier filters. */
export function MatchesCharacterGalleryFilter(entry)
{
    if (!entry || entry.kind !== kindId)
    {
        return true;
    }
    const isEnemy = Boolean(entry.def?.enemy);
    if (filterState.kind === characterKinds.player && isEnemy)
    {
        return false;
    }
    if (filterState.kind === characterKinds.enemy && !isEnemy)
    {
        return false;
    }
    if (filterState.classId && entry.classId !== filterState.classId)
    {
        return false;
    }
    if (filterState.tier && (entry.def?.tier || strings.empty) !== filterState.tier)
    {
        return false;
    }
    return true;
}

function buildKindPills()
{
    const wrap = El(DomTag.Div, classes.galleryPills);
    const items = [
        {
            value: characterKinds.all,
            label: TextOf(gKeys.all),
        },
        {
            value: characterKinds.player,
            label: TextOf(gKeys.player),
        },
        {
            value: characterKinds.enemy,
            label: TextOf(gKeys.enemy),
        },
    ];
    for (const item of items)
    {
        const active = filterState.kind === item.value;
        const btn = ActionButton(item.label, classes.segBtn, () =>
        {
            SetCharacterGalleryFilter({ kind: item.value });
        });
        btn.dataset[attributes.kindFilterData] = item.value;
        btn.classList.toggle(classes.segActive, active);
        btn.setAttribute(DomAttr.ariaPressed, String(active));
        wrap.append(btn);
    }
    return wrap;
}

function buildFilterSelect(labelText, allLabel, options, current, onChange)
{
    const select = El(DomTag.Select, classes.gallerySelect);
    select.setAttribute(DomAttr.ariaLabel, labelText);
    const allOpt = El(DomTag.Option, strings.empty, allLabel);
    allOpt.value = strings.empty;
    allOpt.selected = !current;
    select.append(allOpt);
    for (const optItem of options)
    {
        const opt = El(DomTag.Option, strings.empty, optItem.label);
        opt.value = optItem.value;
        opt.selected = optItem.value === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    return select;
}

function templateOptions()
{
    const seen = new Set();
    const out = [];
    for (const row of [...BuiltinRecordsOf(kindId), ...(state.characterOverrides ?? [])])
    {
        if (!row?.id || seen.has(row.id))
        {
            continue;
        }
        seen.add(row.id);
        out.push({
            value: row.id,
            label: row.name || row.id,
        });
    }
    return out;
}

async function openCreateCharacterModal()
{
    let selectedEnemy = filterState.kind === characterKinds.enemy;
    const result = await CustomModal({
        title: TextOf(gKeys.createTitle),
        confirm: TextOf(gKeys.createConfirm),
        cancel: TextOf(hKeys.cancel),
        fill: (box) =>
        {
            const form = El(DomTag.Div, classes.modalForm);
            const nameInput = El(DomTag.Input, classes.input);
            nameInput.type = InputType.text;
            nameInput.placeholder = TextOf(gKeys.createNamePlaceholder);
            const kindSeg = El(DomTag.Div, classes.segmented);
            const playerBtn = ActionButton(TextOf(gKeys.player), classes.segBtn, () =>
            {
                selectedEnemy = false;
                playerBtn.classList.add(classes.segActive);
                enemyBtn.classList.remove(classes.segActive);
            });
            const enemyBtn = ActionButton(TextOf(gKeys.enemy), classes.segBtn, () =>
            {
                selectedEnemy = true;
                enemyBtn.classList.add(classes.segActive);
                playerBtn.classList.remove(classes.segActive);
            });
            playerBtn.classList.toggle(classes.segActive, !selectedEnemy);
            enemyBtn.classList.toggle(classes.segActive, selectedEnemy);
            kindSeg.append(playerBtn, enemyBtn);
            const templateSelect = buildFilterSelect(
                TextOf(gKeys.createTemplateLabel),
                TextOf(gKeys.createBlankTemplate),
                templateOptions(),
                strings.empty,
                () => {},
            );
            const nameWrap = El(DomTag.Div, classes.field);
            const nameLabel = El(DomTag.Label, classes.fieldLabel, TextOf(gKeys.createNameLabel));
            nameWrap.append(nameLabel, nameInput);
            const kindWrap = El(DomTag.Div, classes.field);
            const kindLabel = El(DomTag.Label, classes.fieldLabel, TextOf(gKeys.createKindLabel));
            kindWrap.append(kindLabel, kindSeg);
            const tplWrap = El(DomTag.Div, classes.field);
            const templateLabel = El(
                DomTag.Label,
                classes.fieldLabel,
                TextOf(gKeys.createTemplateLabel),
            );
            tplWrap.append(templateLabel, templateSelect);
            form.append(nameWrap, kindWrap, tplWrap);
            box.append(form);
            return {
                read: () => ({
                    name: nameInput.value.trim(),
                    enemy: selectedEnemy,
                    templateId: templateSelect.value,
                }),
                focus: () => nameInput.focus(),
                enterConfirms: true,
            };
        },
    });
    if (!result)
    {
        return;
    }
    const created = CreateCharacterFromTemplate(result);
    ShowInspectedRecord(kindId, created.id);
    RevealPane(inspector.ids.properties);
    WorkspaceToast(TextOf(gKeys.createdToast, { name: created.name }), null);
}

/** Builds the Character Gallery filter bar (All/Player/Enemy, Class, Tier, + Character). */
export function CharacterGalleryFilterBar()
{
    const bar = El(DomTag.Div, classes.galleryBar);
    const classOpts = (registries.classes?.all?.() ?? []).map((cls) => ({
        value: cls.id,
        label: cls.name || cls.id,
    }));
    const tierOpts = tiers.filter(Boolean).map((tier) => ({
        value: tier,
        label: tier,
    }));
    const classSelect = buildFilterSelect(
        TextOf(gKeys.classLabel),
        TextOf(gKeys.allClasses),
        classOpts,
        filterState.classId,
        (classId) => SetCharacterGalleryFilter({ classId }),
    );
    const tierSelect = buildFilterSelect(
        TextOf(gKeys.tierLabel),
        TextOf(gKeys.allTiers),
        tierOpts,
        filterState.tier,
        (tier) => SetCharacterGalleryFilter({ tier }),
    );
    const createBtn = ActionButton(
        TextOf(gKeys.newCharacter),
        classes.primaryBtn,
        () => openCreateCharacterModal(),
        TextOf(gKeys.newCharacterTip),
    );
    bar.append(buildKindPills(), classSelect, tierSelect, createBtn);
    return bar;
}
