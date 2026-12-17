// The stances a card can take as tags, read from the approved stance list the game plays
// (stances.triangle.stances). A disabled entry offers no tag and no Card Type.
import stancesSectionConfig from '../contentEditor/sections/stances.json' with { type: 'json' };
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import stanceConfig from './stanceTags.json' with { type: 'json' };
import {
    Capitalise,
    registries as baseRegistries,
    studioRegistries,
    studioSystemOverrides,
} from './studioCore.js';
import { state } from './studioState.js';
import { balance } from '../../../src/content/balance.js';
import { TextGroup } from './kit/text.js';
import { FillSelect } from './kit/optionList.js';

const CARD_TYPE_ROWS = balance.cardTypes.types;
const BUNDLE_FILE = stancesSectionConfig.file;
const MODULES_FIELD = stanceConfig.modulesField;
const SETTINGS_FIELD = stanceConfig.settingsField;
const STANCES_MODULE = stanceConfig.stancesModule;
const TRIANGLE_FIELD = stanceConfig.triangleField;
const DISABLED = stanceConfig.disabledFlag;
const NO_STANCES = Object.freeze([]);
const LIST_FIELD = stanceConfig.listField;
const STRING_TYPE = stanceConfig.stringType;
const addFeatureText = TextGroup(stanceConfig.textGroup);

const isOff = entry => entry.enabled === DISABLED;

function draftStanceList()
{
    const raw = state.gameContent?.[BUNDLE_FILE];
    if (!raw)
    {
        return null;
    }
    let parsed = raw;
    if (typeof raw === STRING_TYPE)
    {
        try
        {
            parsed = JSON.parse(raw);
        }
        catch
        {
            return null;
        }
    }
    const settings = parsed?.[MODULES_FIELD]?.[STANCES_MODULE]?.[SETTINGS_FIELD];
    const list = settings?.[TRIANGLE_FIELD]?.[LIST_FIELD];
    return Array.isArray(list)
        ? list
        : null;
}

/** The approved stance list the game plays, or [] when the game plays no list. */
export function ApprovedStanceList(registries = studioRegistries)
{
    if (registries === studioRegistries)
    {
        if (Array.isArray(studioSystemOverrides.stances))
        {
            return studioSystemOverrides.stances;
        }
        const drafted = draftStanceList();
        if (drafted)
        {
            return drafted;
        }
    }
    const settings = registries?.gameProfile?.modules?.[STANCES_MODULE];
    const triangle = settings?.[TRIANGLE_FIELD];
    return triangle?.[LIST_FIELD] ?? NO_STANCES;
}

// The card tag an entry gives: its first related tag with the stance tag prefix.
function stanceTagOf(entry)
{
    const prefix = editTable.stanceTags.tagPrefix;
    return (entry.relatedTags || []).find(tag => tag.startsWith(prefix)) || null;
}

/** Each entry that gives a card tag: { tag, label, enabled }, in list order. */
export function StanceTagEntries(list = ApprovedStanceList())
{
    return list
        .map(entry => ({
            tag: stanceTagOf(entry),
            label: addFeatureText.stanceTag({
                name: entry.name || entry.id,
                id: stanceTagOf(entry),
            }),
            enabled: !isOff(entry),
        }))
        .filter(row => row.tag);
}

/** Stance maneuver tags present in the shipped base stance list, so deletions hide them. */
export function ShippedStanceTags()
{
    const settings = baseRegistries?.gameProfile?.modules?.[STANCES_MODULE];
    const list = settings?.[TRIANGLE_FIELD]?.[LIST_FIELD] ?? NO_STANCES;
    return new Set(list.map(stanceTagOf).filter(Boolean));
}

/** Every enabled stance or stance-tag choice for Batch Generate and Rebalance, in list order. */
export function CardStanceChoices(list = ApprovedStanceList())
{
    return list
        .filter(entry => entry && typeof entry.id === STRING_TYPE && !isOff(entry))
        .map(entry => ({
            value: entry.id,
            label: entry.name || Capitalise(entry.id),
            tag: stanceTagOf(entry),
            kind: entry.kind,
        }));
}

/** Map of enabled stance id -> its maneuver tag (or null when the stance carries no tag). */
export function CardStanceTagMap(list = ApprovedStanceList())
{
    return Object.fromEntries(
        CardStanceChoices(list).map(choice => [
            choice.value,
            choice.tag,
        ]),
    );
}

/** Live display label for a Card Type row, following its stance entry's name when linked. */
export function CardKindLabel(row, list = ApprovedStanceList())
{
    if (!row?.stance)
    {
        return row?.name || '';
    }
    const entry = list.find(candidate => candidate && candidate.id === row.stance);
    return entry?.name || row.name;
}

/** The Card Types the picker shows: every kind, minus the stance kinds whose entry is off. */
export function AvailableCardKinds(kinds, list = ApprovedStanceList())
{
    const stanceOfKind = Object.fromEntries(CARD_TYPE_ROWS.map(row => [
        row.id,
        row.stance,
    ]));
    const enabled = new Set(list.filter(entry => !isOff(entry)).map(entry => entry.id));
    return kinds.filter(kind => !stanceOfKind[kind] || enabled.has(stanceOfKind[kind]));
}

// The picker lists every configured Card Type, so a new row is a new choice.
function fillCardKindOptions(select)
{
    if (select.options.length === CARD_TYPE_ROWS.length)
    {
        return;
    }
    FillSelect(
        select,
        CARD_TYPE_ROWS.map(row => [
            row.id,
            row.name,
        ]),
    );
}

/** Hides the Card Type options for stances the list turns off; the card's own type stays. */
export function ApplyCardKindOptions(select, currentKind, list = ApprovedStanceList())
{
    fillCardKindOptions(select);
    const rowsById = new Map(CARD_TYPE_ROWS.map(row => [
        row.id,
        row,
    ]));
    const options = [...select.options];
    const shown = new Set(AvailableCardKinds(options.map(option => option.value), list));
    for (const option of options)
    {
        option.hidden = !shown.has(option.value) && option.value !== currentKind;
        const row = rowsById.get(option.value);
        if (row)
        {
            option.textContent = CardKindLabel(row, list);
        }
    }
}
