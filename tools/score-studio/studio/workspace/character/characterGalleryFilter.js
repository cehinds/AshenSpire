// Character Gallery filter bar (All / Player / Enemy pills, Class filter, Tier filter, and
// Create Character button) integrated directly with galleryGrid.js.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import { registries } from '../../studioCore.js';
import { El } from '../kit/el.js';
import { NotifyGalleryFilter } from '../gallery/galleryFilterState.js';
import { CreateRecord } from '../kinds/kindActions.js';
import { ShowInspectedRecord } from '../inspector/inspectorState.js';
import { RevealPane } from '../hosted/revealPane.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { ActionButton, TextOf } from './characterUiHelpers.js';

const {
    tags,
    attributes,
    classes,
    characterKinds,
    tiers,
    kindId,
    strings,
} = config;
const { gallery: gKeys } = textKeys;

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
    const wrap = El(tags.div, classes.galleryPills);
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
        btn.setAttribute(attributes.ariaPressed, String(active));
        wrap.append(btn);
    }
    return wrap;
}

function buildFilterSelect(labelText, allLabel, options, current, onChange)
{
    const select = El(tags.select, classes.gallerySelect);
    select.setAttribute(attributes.ariaLabel, labelText);
    const allOpt = El(tags.option, strings.empty, allLabel);
    allOpt.value = strings.empty;
    allOpt.selected = !current;
    select.append(allOpt);
    for (const optItem of options)
    {
        const opt = El(tags.option, strings.empty, optItem.label);
        opt.value = optItem.value;
        opt.selected = optItem.value === current;
        select.append(opt);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    return select;
}

/** Builds the Character Gallery filter bar (All/Player/Enemy, Class, Tier, + Character). */
export function CharacterGalleryFilterBar()
{
    const bar = El(tags.div, classes.galleryBar);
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
        () =>
        {
            const created = CreateRecord(kindId, {});
            ShowInspectedRecord(kindId, created.id);
            RevealPane(inspector.ids.properties);
        },
        TextOf(gKeys.newCharacterTip),
    );
    bar.append(buildKindPills(), classSelect, tierSelect, createBtn);
    return bar;
}
