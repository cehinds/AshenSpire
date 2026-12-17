// The effects a trigger can run: every engine-supported combat op (from the actions vocabulary
// and ops.json) plus all statuses, grouped by category and excluding ops hidden from triggers.
import opsCatalog from '../../../../../engine/runtime/ops.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ActionIdsWithFlag } from '../../triggerWords.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import {
    EffectName,
    StatusChoices,
    StatusName,
} from './effectsViewModel.js';
import { DefaultChoiceDeps, FeatureChoices } from './featureChoices.js';
import {
    OffFeatureKinds,
    OpenProjectHidden,
} from '../../features/offFeatureFilter.js';

const { effects, triggersSection } = inspector;
const HIDDEN_FLAG = triggersSection.hiddenFlagPath;
const EFFECT_PREFIX = triggersSection.addPrefixes[0];
const STATUS_PREFIX = triggersSection.addPrefixes[1];
const INTERNAL_HIDDEN = new Set(triggersSection.internalHiddenOps || []);
const PATH_SEP = triggersSection.pathSeparator;
const COMBAT_SCOPE_PATH = triggersSection.combatScopePath;
const COMBAT_SCOPE_VALUE = triggersSection.combatScopeValue;

function hiddenChoiceValues()
{
    const hiddenOps = new Set([
        ...ActionIdsWithFlag(HIDDEN_FLAG, true),
        ...INTERNAL_HIDDEN,
    ]);
    return new Set([...hiddenOps].map((actionId) => `${EFFECT_PREFIX}${actionId}`));
}

function groupLabelOf(groupId)
{
    const key = [
        triggersSection.textPath,
        triggersSection.effectGroupsPath,
        groupId,
    ].join(PATH_SEP);
    return StudioText(key);
}

function groupIdForValue(value)
{
    const groups = triggersSection.effectGroups;
    if (value.startsWith(STATUS_PREFIX))
    {
        return groups.find((group) => group.includeStatuses)?.id
            || groups[0]?.id;
    }
    const op = value.startsWith(EFFECT_PREFIX)
        ? value.slice(EFFECT_PREFIX.length)
        : value;
    const direct = groups.find((group) => (group.ops || []).includes(op));
    if (direct)
    {
        return direct.id;
    }
    return groups.find((group) => group.fallback)?.id
        || groups[groups.length - 1]?.id;
}

function opTip(op)
{
    return opsCatalog.ops?.[op]?.description || '';
}

function decorateChoice(choice, statusHints)
{
    const isStatus = choice.value.startsWith(STATUS_PREFIX);
    const groupId = groupIdForValue(choice.value);
    const group = groupLabelOf(groupId);
    if (isStatus)
    {
        const statusId = choice.value.slice(STATUS_PREFIX.length);
        return {
            ...choice,
            label: StatusName(statusId),
            group,
            groupId,
            tip: choice.tip || choice.label,
            hint: choice.hint || statusHints.get(statusId) || '',
        };
    }
    const op = choice.value.startsWith(EFFECT_PREFIX)
        ? choice.value.slice(EFFECT_PREFIX.length)
        : choice.value;
    return {
        ...choice,
        group,
        groupId,
        tip: choice.tip || opTip(op),
    };
}

function catalogFallbackEntries(knownValues, hidden)
{
    const extras = [];
    const combatOps = ActionIdsWithFlag(COMBAT_SCOPE_PATH, COMBAT_SCOPE_VALUE);
    for (const op of combatOps)
    {
        if (op === effects.statusOp)
        {
            continue;
        }
        const value = `${EFFECT_PREFIX}${op}`;
        if (hidden.has(value) || knownValues.has(value))
        {
            continue;
        }
        knownValues.add(value);
        extras.push({
            value,
            label: EffectName(op),
            hint: '',
            tip: opTip(op),
        });
    }
    for (const status of StatusChoices())
    {
        const value = `${STATUS_PREFIX}${status.value}`;
        if (knownValues.has(value))
        {
            continue;
        }
        knownValues.add(value);
        extras.push({
            value,
            label: status.label,
            hint: status.hint,
            tip: status.value,
        });
    }
    return extras;
}

function orderByCategory(choices)
{
    const groupOrder = new Map(
        triggersSection.effectGroups.map((group, index) => [group.id, index]),
    );
    const ordered = [];
    for (const group of triggersSection.effectGroups)
    {
        const bucket = choices.filter((choice) => choice.groupId === group.id);
        if (group.ops?.length)
        {
            const opRank = new Map(group.ops.map((op, index) => [`${EFFECT_PREFIX}${op}`, index]));
            bucket.sort((first, second) =>
            {
                const firstRank = opRank.has(first.value)
                    ? opRank.get(first.value)
                    : Number.MAX_SAFE_INTEGER;
                const secondRank = opRank.has(second.value)
                    ? opRank.get(second.value)
                    : Number.MAX_SAFE_INTEGER;
                if (firstRank !== secondRank)
                {
                    return firstRank - secondRank;
                }
                return String(first.label).localeCompare(String(second.label));
            });
        }
        ordered.push(...bucket);
    }
    const leftovers = choices.filter((choice) => !groupOrder.has(choice.groupId));
    return [...ordered, ...leftovers];
}

function presetEffectEntries(knownValues, hidden)
{
    const extras = [];
    for (const preset of triggersSection.presetEffects || [])
    {
        if (hidden.has(preset.value) || knownValues.has(preset.value))
        {
            continue;
        }
        knownValues.add(preset.value);
        extras.push({
            value: preset.value,
            label: StudioText(preset.labelKey),
            hint: '',
            tip: StudioText(preset.tipKey),
        });
    }
    return extras;
}

function prefixedIdIsHidden(value, prefix, hiddenIds)
{
    return value.startsWith(prefix) && hiddenIds.has(value.slice(prefix.length));
}

// An effect or status owned by a feature that is off in the open project is not offered.
function withoutOffFeatureChoices(choices)
{
    const hiddenOps = OpenProjectHidden(OffFeatureKinds.ops);
    const hiddenStatuses = OpenProjectHidden(OffFeatureKinds.statuses);

    return choices.filter((choice) =>
    {
        return !prefixedIdIsHidden(choice.value, EFFECT_PREFIX, hiddenOps)
            && !prefixedIdIsHidden(choice.value, STATUS_PREFIX, hiddenStatuses);
    });
}

function buildGroupedCatalog(deps, hidden)
{
    const statusHints = new Map(StatusChoices().map((status) => [status.value, status.hint]));
    const base = FeatureChoices(triggersSection.addPrefixes, deps)
        .filter((choice) => !hidden.has(choice.value));
    if (deps !== DefaultChoiceDeps)
    {
        return base.map((choice) => decorateChoice(choice, statusHints));
    }
    const knownValues = new Set(base.map((choice) => choice.value));
    const merged = [
        ...base,
        ...presetEffectEntries(knownValues, hidden),
        ...catalogFallbackEntries(knownValues, hidden),
    ].map((choice) => decorateChoice(choice, statusHints));
    return orderByCategory(merged);
}

/**
 * Grouped, searchable { value, label, hint, tip, group } entries for a trigger's effect picker.
 * With default deps, merges Studio's Add feature list with the full COMBAT_OPCODES / ops.json catalog.
 */
export function TriggerEffectChoices(deps = DefaultChoiceDeps)
{
    return withoutOffFeatureChoices(buildGroupedCatalog(deps, hiddenChoiceValues()));
}

/**
 * Grouped, searchable { value, label, hint, tip, group } entries for a card's main Effects editor
 * (all combat ops including card-zone ops, excluding only engine-internal ops).
 */
export function CardEffectChoices(deps = DefaultChoiceDeps)
{
    const internalOnly = new Set([...INTERNAL_HIDDEN].map((op) => `${EFFECT_PREFIX}${op}`));
    return withoutOffFeatureChoices(buildGroupedCatalog(deps, internalOnly));
}
