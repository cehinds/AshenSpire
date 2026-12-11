// Single live tag-state source for Score Studio: resolves active/inactive tags across built-in
// registries, live custom tag overrides, stance toggles, and system modules so every generator,
// dropdown, picker, and Master Tags view stays in sync whenever tags change.
import {
    ActiveCustomTags,
    DisabledTagSet,
    SetActiveCustomTags,
    TagOverrideMap,
} from '../../../src/model/customTags.js';
import {
    CAMPS,
    CARD_TYPES,
    KEYWORDS,
    RANGES,
    RIDER_EFFECTS,
    SCHOOLS,
} from '../../../src/model/cardGenerator.js';
import { balance } from '../../../src/content/balance.js';
import { StudioText } from '../studioText.js';
import {
    AvailableCardKinds,
    CardKindLabel,
    ShippedStanceTags,
    StanceTagEntries,
} from './stanceTags.js';
import {
    KeywordDisplayName,
    StatusDisplayName,
} from './statusLabels.js';
import { Capitalise, studioRegistries } from './studioCore.js';
import { state } from './studioState.js';
import config from './activeTags.json' with { type: 'json' };

const { prefixes, domains } = config;
const CARD_TYPE_ROWS = balance.cardTypes.types;

function readLiveSystemModules()
{
    const content = state.gameContent || {};
    for (const [path, raw] of Object.entries(content))
    {
        if (!path.endsWith(config.gameJsonSuffix) || !raw)
        {
            continue;
        }
        let doc = raw;
        if (typeof raw === 'string')
        {
            try
            {
                doc = JSON.parse(raw);
            }
            catch
            {
                continue;
            }
        }
        const modules = doc?.modules || doc?.systemModules;
        if (modules && typeof modules === 'object')
        {
            return modules;
        }
    }
    return null;
}

function isPoiseModuleEnabled()
{
    const modules = readLiveSystemModules();
    if (!modules)
    {
        return true;
    }
    const [section, field] = config.poiseModulePath;
    return modules?.[section]?.[field] !== false;
}

function stanceTagStateMap()
{
    return new Map(StanceTagEntries().map(row => [row.tag, row]));
}

function domainOfTag(tagId, fallback = domains.other)
{
    if (!tagId)
    {
        return fallback;
    }
    if (tagId.startsWith(prefixes.school))
    {
        return domains.school;
    }
    if (tagId.startsWith(prefixes.camp))
    {
        return domains.camp;
    }
    if (tagId.startsWith(prefixes.maneuver))
    {
        return domains.maneuver;
    }
    if (tagId.startsWith(prefixes.range))
    {
        return domains.range;
    }
    if (tagId.startsWith(prefixes.targeting))
    {
        return domains.targeting;
    }
    if (tagId.startsWith(prefixes.lifecycle))
    {
        return domains.lifecycle;
    }
    if (tagId.startsWith(prefixes.status))
    {
        return domains.status;
    }
    if (tagId.startsWith(prefixes.effect))
    {
        return domains.effect;
    }
    return fallback;
}

function riderEffectLabel(id)
{
    const key = `${config.effectLabelPrefix}${id}`;
    const label = StudioText(key);
    return label !== key
        ? label
        : Capitalise(id);
}

/** True when a tag is active in Score Studio (enabled in Master Tags and not turned off by Stances). */
export function IsTagActiveInStudio(tagId, customConfig = null)
{
    if (!tagId)
    {
        return true;
    }
    const disabled = DisabledTagSet(customConfig);
    if (disabled.has(tagId))
    {
        return false;
    }
    const stances = stanceTagStateMap();
    const stanceRow = stances.get(tagId);
    if (stanceRow)
    {
        return stanceRow.enabled !== false;
    }
    if (ShippedStanceTags().has(tagId))
    {
        return false;
    }
    if (!isPoiseModuleEnabled())
    {
        if (
            tagId === `${prefixes.effect}${config.poiseRiderId}`
            || tagId === `${prefixes.status}${config.poiseStatusId}`
        )
        {
            return false;
        }
    }
    return true;
}

/** Live display name for any tag id: custom override > stance name > registry label > fallback. */
export function ActiveTagLabel(tagId, fallback = '', customConfig = null)
{
    const overrides = TagOverrideMap(customConfig);
    const override = overrides.get(tagId);
    if (override?.name)
    {
        return override.name;
    }
    const stanceRow = stanceTagStateMap().get(tagId);
    if (stanceRow?.label)
    {
        return stanceRow.label;
    }
    const registered = (studioRegistries.tags || []).find(tag => tag.id === tagId);
    if (registered?.label)
    {
        return registered.label;
    }
    return fallback || tagId;
}

function buildRegistryEntry(tag, overrides, stances, disabled)
{
    const override = overrides.get(tag.id) || null;
    const stanceRow = stances.get(tag.id) || null;
    const active = IsTagActiveInStudio(tag.id) && !disabled.has(tag.id);
    return {
        id: tag.id,
        name: override?.name || tag.label || tag.id,
        baseName: tag.label || tag.id,
        domain: tag.domain || domainOfTag(tag.id),
        color: tag.color || '',
        glyph: tag.glyph || '',
        blurb: override?.blurb ?? tag.blurb ?? '',
        icon: override?.icon || '',
        active,
        isCustom: false,
        hasOverride: Boolean(override),
        managedByStance: Boolean(stanceRow),
        members: Array.isArray(override?.members)
            ? override.members
            : [],
        effects: Array.isArray(override?.effects)
            ? override.effects
            : [],
        triggers: Array.isArray(override?.triggers)
            ? override.triggers
            : [],
    };
}

function buildVirtualEntry({
    id,
    name,
    domain,
    overrides,
    disabled,
})
{
    const override = overrides.get(id) || null;
    const active = IsTagActiveInStudio(id) && !disabled.has(id);
    return {
        id,
        name: override?.name || name,
        baseName: name,
        domain,
        color: '',
        glyph: '',
        blurb: override?.blurb || '',
        icon: override?.icon || '',
        active,
        isCustom: false,
        hasOverride: Boolean(override),
        managedByStance: false,
        members: Array.isArray(override?.members)
            ? override.members
            : [],
        effects: Array.isArray(override?.effects)
            ? override.effects
            : [],
        triggers: Array.isArray(override?.triggers)
            ? override.triggers
            : [],
    };
}

function buildCustomEntry(entry, disabled)
{
    const active = entry.enabled !== false && !disabled.has(entry.id);
    return {
        id: entry.id,
        name: entry.name || entry.id,
        baseName: entry.name || entry.id,
        domain: domainOfTag(entry.id, domains.custom),
        color: '',
        glyph: '',
        blurb: entry.blurb || '',
        icon: entry.icon || '',
        active,
        isCustom: true,
        hasOverride: true,
        managedByStance: false,
        members: Array.isArray(entry.members)
            ? entry.members
            : [],
        effects: Array.isArray(entry.effects)
            ? entry.effects
            : [],
        triggers: Array.isArray(entry.triggers)
            ? entry.triggers
            : [],
    };
}

/** Makes a Master tags file value the live custom-tag config, as the Master tags section does. */
export function UseCustomTagsConfig(config)
{
    SetActiveCustomTags(config);
}

/** The parent node and chip the tag tree gives a Studio-made tag: { parentNode, chip }. */
export function CustomTagNodeDefaults()
{
    const { parentNode, chip } = ActiveCustomTags();
    return {
        parentNode,
        chip,
    };
}

/** Complete catalog of every built-in, stance, status, effect, and custom tag with active status. */
export function MasterTagCatalog(customConfig = null)
{
    const activeConfig = ActiveCustomTags(customConfig);
    const overrides = TagOverrideMap(activeConfig);
    const disabled = DisabledTagSet(activeConfig);
    const stances = stanceTagStateMap();
    const byId = new Map();

    for (const tag of studioRegistries.tags || [])
    {
        if (tag?.id && !byId.has(tag.id))
        {
            byId.set(tag.id, buildRegistryEntry(tag, overrides, stances, disabled));
        }
    }
    for (const stanceRow of stances.values())
    {
        if (stanceRow.tag && !byId.has(stanceRow.tag))
        {
            byId.set(stanceRow.tag, {
                ...buildVirtualEntry({
                    id: stanceRow.tag,
                    name: stanceRow.label || stanceRow.tag,
                    domain: domains.maneuver,
                    overrides,
                    disabled,
                }),
                managedByStance: true,
            });
        }
    }
    for (const statusId of Object.keys(state.scoring?.statuses || {}))
    {
        const id = `${prefixes.status}${statusId}`;
        if (!byId.has(id))
        {
            byId.set(id, buildVirtualEntry({
                id,
                name: StatusDisplayName(statusId),
                domain: domains.status,
                overrides,
                disabled,
            }));
        }
    }
    for (const riderId of RIDER_EFFECTS)
    {
        const id = `${prefixes.effect}${riderId}`;
        if (!byId.has(id))
        {
            byId.set(id, buildVirtualEntry({
                id,
                name: riderEffectLabel(riderId),
                domain: domains.effect,
                overrides,
                disabled,
            }));
        }
    }
    for (const entry of activeConfig.tags)
    {
        if (entry?.id && !byId.has(entry.id))
        {
            byId.set(entry.id, buildCustomEntry(entry, disabled));
        }
    }
    return [...byId.values()].sort((first, second) => first.id.localeCompare(second.id));
}

/** Active magic schools from live school:* tags, in standard order plus any custom school:* tags. */
export function ActiveSchoolChoices({ includeNone = true } = {})
{
    const baseSchools = SCHOOLS.filter(school => school !== config.schoolNone);
    const seen = new Set();
    const choices = [];
    const addSchool = (schoolId) =>
    {
        if (!schoolId || seen.has(schoolId))
        {
            return;
        }
        const tagId = `${prefixes.school}${schoolId}`;
        if (!IsTagActiveInStudio(tagId))
        {
            return;
        }
        seen.add(schoolId);
        choices.push({
            id: schoolId,
            tagId,
            label: ActiveTagLabel(tagId, Capitalise(schoolId)),
        });
    };
    for (const schoolId of baseSchools)
    {
        addSchool(schoolId);
    }
    for (const tag of studioRegistries.tags || [])
    {
        if (tag?.id?.startsWith(prefixes.school))
        {
            addSchool(tag.id.slice(prefixes.school.length));
        }
    }
    for (const entry of ActiveCustomTags().tags)
    {
        if (entry?.id?.startsWith(prefixes.school))
        {
            addSchool(entry.id.slice(prefixes.school.length));
        }
    }
    if (includeNone)
    {
        choices.push({
            id: config.schoolNone,
            tagId: null,
            label: StudioText('toolsDialogs.cardPoolForm.noSchool'),
        });
    }
    return choices;
}

/** Active camps (martial, magic, hybrid) derived from active camp:physical / camp:spell tags. */
export function ActiveCampChoices()
{
    const overrides = TagOverrideMap();
    const physicalOn = IsTagActiveInStudio(config.campTags.martial);
    const spellOn = IsTagActiveInStudio(config.campTags.magic);
    const hybridOn = physicalOn && spellOn && IsTagActiveInStudio(config.campTags.hybrid);
    const activeByCamp = {
        martial: physicalOn,
        magic: spellOn,
        hybrid: hybridOn,
    };
    return CAMPS
        .filter(camp => activeByCamp[camp])
        .map(camp =>
        {
            const tagId = config.campTags[camp];
            const customName = overrides.get(tagId)?.name;
            return {
                id: camp,
                tagId,
                label: customName || Capitalise(camp),
            };
        });
}

/** Active Batch Generate camp options (physical / spell) derived from active camp:* tags. */
export function ActiveBatchCampChoices()
{
    return Object.entries(config.batchCampTags)
        .filter(([, tagId]) => IsTagActiveInStudio(tagId))
        .map(([id, tagId]) => ({
            id,
            tagId,
            label: ActiveTagLabel(tagId, Capitalise(id)),
        }));
}

/** Active Card Type choices (attack, skill, smash, sweep, counter, defend) from stances & tags. */
export function ActiveCardTypeChoices()
{
    const enabled = AvailableCardKinds(CARD_TYPES).filter(kind =>
    {
        if (kind === 'skill')
        {
            return IsTagActiveInStudio(`${prefixes.classification}${kind}`);
        }
        return IsTagActiveInStudio(`${prefixes.maneuver}${kind}`);
    });
    const byId = new Map(CARD_TYPE_ROWS.map(row => [row.id, row]));
    return enabled.map(id => ({
        id,
        label: byId.has(id)
            ? CardKindLabel(byId.get(id))
            : Capitalise(id),
    }));
}

/** Active Range choices (melee, reach, ...) derived from active range:* tags. */
export function ActiveRangeChoices()
{
    return RANGES
        .filter(range => IsTagActiveInStudio(`${prefixes.range}${range}`))
        .map(range => ({
            id: range,
            tagId: `${prefixes.range}${range}`,
            label: ActiveTagLabel(`${prefixes.range}${range}`, Capitalise(range)),
        }));
}

/** True when a keyword (exhaust, ethereal, retain, innate) is active via its lifecycle tag. */
export function IsKeywordActiveInStudio(keywordId)
{
    if (!keywordId)
    {
        return false;
    }
    return IsTagActiveInStudio(keywordId)
        && IsTagActiveInStudio(`${prefixes.lifecycle}${keywordId}`);
}

/** Active generator Keywords derived from active lifecycle.* tags. */
export function ActiveKeywordChoices(sourceKeywords = KEYWORDS)
{
    return sourceKeywords
        .filter(IsKeywordActiveInStudio)
        .map(id => ({
            id,
            tagId: `${prefixes.lifecycle}${id}`,
            label: ActiveTagLabel(`${prefixes.lifecycle}${id}`, KeywordDisplayName(id)),
        }));
}

/** True when a status id is active in Master Tags (and Poise module if staggered). */
export function IsStatusActiveInStudio(statusId)
{
    if (!statusId)
    {
        return false;
    }
    return IsTagActiveInStudio(statusId)
        && IsTagActiveInStudio(`${prefixes.status}${statusId}`);
}

/** Active statuses from state.scoring.statuses filtered by Master Tags. */
export function ActiveStatusChoices(statusesObj = state.scoring?.statuses)
{
    return Object.keys(statusesObj || {})
        .filter(IsStatusActiveInStudio)
        .map(id => ({
            id,
            tagId: `${prefixes.status}${id}`,
            label: ActiveTagLabel(`${prefixes.status}${id}`, StatusDisplayName(id)),
        }));
}

/** True when a rider effect (poise, block, damage, draw, heal, cleanse, ...) is active. */
export function IsRiderEffectActiveInStudio(riderId)
{
    if (!riderId)
    {
        return false;
    }
    return IsTagActiveInStudio(`${prefixes.effect}${riderId}`);
}

/** Active rider effects from RIDER_EFFECTS filtered by Master Tags and system modules. */
export function ActiveRiderEffectChoices()
{
    return RIDER_EFFECTS
        .filter(IsRiderEffectActiveInStudio)
        .map(id => ({
            id,
            tagId: `${prefixes.effect}${id}`,
            label: ActiveTagLabel(`${prefixes.effect}${id}`, riderEffectLabel(id)),
        }));
}

/** True when a combat effect op (e.g. poiseDamage, moveEngagement) is active. */
export function IsCombatOpActiveInStudio(op)
{
    for (const [riderId, riderOp] of Object.entries(config.effectOpByRider))
    {
        if (riderOp === op && !IsRiderEffectActiveInStudio(riderId))
        {
            return false;
        }
    }
    return true;
}

/** Active targeting choices (single, area) derived from active targeting:* tags. */
export function ActiveTargetingChoices()
{
    const list = [];
    if (IsTagActiveInStudio(config.singleTag))
    {
        list.push({
            id: 'single',
            tagId: config.singleTag,
            label: ActiveTagLabel(config.singleTag, 'Single'),
        });
    }
    if (IsTagActiveInStudio(config.areaTag))
    {
        list.push({
            id: 'area',
            tagId: config.areaTag,
            label: ActiveTagLabel(config.areaTag, 'Area'),
        });
    }
    return list;
}

/** True when area targeting (`targeting:area`) is active. */
export function IsAreaTargetingActive()
{
    return IsTagActiveInStudio(config.areaTag);
}
