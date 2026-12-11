// The condition picker the Triggers editor shares: its quick presets and the builders that ask for
// a status, a stance or a number, then hand back one predicate. The trigger's IF and the
// conditions of combining effects (if/else, for each) both open it.
import { StudioText } from '../../../studioText.js';
import { CombatStanceChoices } from '../../dynamicChoices.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { ValuePicker } from '../kit/valuePicker.js';
import { StatusChoices } from './effectsViewModel.js';
import { RuleActionOptions, RulePickerIds } from './ruleLinkAction.js';
import {
    BlankPredicate,
    CatalogueEntries,
    CatalogueWord,
    PickerGroupId,
} from './triggerConditionCatalogue.js';
import { AskEntryParams } from './triggerConditionParams.js';

const { triggersSection } = inspector;
const {
    wordIds,
    pathSeparator,
    subPaths,
    conditionGroupIds,
    conditionPlaceholderIds,
    presetChoices,
    conditionPrefixes,
    conditionBuilders,
    conditionRanges,
    conditionPredicates,
} = triggersSection;

const CATALOGUE_LABEL_PART = 'label';

export function triggerWords(wordId, wordTokens)
{
    return StudioText([triggersSection.textPath, wordId].join(pathSeparator), wordTokens);
}

export function triggerSubWord(subPath, wordId, wordTokens)
{
    const fullKey = [
        triggersSection.textPath,
        subPath,
        wordId,
    ].join(pathSeparator);
    return StudioText(fullKey, wordTokens);
}


export const HP_PCT_CHOICES = Object.freeze(
    presetChoices.hpPct.map((pct) => (
        {
            value: pct,
            label: triggerWords(wordIds.pctLabel, { pct }),
        }
    )),
);
export const EVERY_NTH_CHOICES = Object.freeze(
    presetChoices.everyNth.map((n) => (
        {
            value: n,
            label: triggerWords(wordIds.everyNthLabel, { n }),
        }
    )),
);

export function pick(anchor, choices, current, onPick, placeholderId, extraOptions = {})
{
    ValuePicker(
        anchor,
        choices,
        current,
        onPick,
        {
            placeholder: triggerWords(placeholderId),
            ...extraOptions,
        },
    );
}

export function clampConditionValue(range, raw)
{
    return Math.max(
        range.min,
        Math.min(range.max, Math.round(Number(raw) || range.default)),
    );
}

function conditionPickerChoices()
{
    const quickGroup = triggerSubWord(subPaths.conditionGroups, conditionGroupIds.quick);
    const paramGroup = triggerSubWord(subPaths.conditionGroups, conditionGroupIds.parameterized);
    const presets = (triggersSection.conditionPresets || []).map((preset) => (
        {
            value: `${conditionPrefixes.preset}${preset.id}`,
            label: triggerSubWord(subPaths.conditions, preset.id),
            group: quickGroup,
            predicate: preset.predicate,
        }
    ));
    const builders = conditionBuilders.map((entry) => (
        {
            value: `${conditionPrefixes.builder}${entry.id}`,
            label: triggerSubWord(subPaths.conditionBuilders, entry.id),
            group: paramGroup,
        }
    ));
    const catalogueRows = CatalogueEntries().map((entry) => (
        {
            value: `${conditionPrefixes.catalogue}${entry.id}`,
            label: CatalogueWord(entry.id, CATALOGUE_LABEL_PART),
            group: triggerSubWord(
                subPaths.conditionGroups,
                entry.group || PickerGroupId,
            ),
        }
    ));
    return [...builders, ...catalogueRows, ...presets];
}

function handleCatalogueEntry(anchor, onPredicate, entryId)
{
    const entry = CatalogueEntries().find((candidate) => candidate.id === entryId);
    if (entry)
    {
        AskEntryParams(anchor, entry, BlankPredicate(entry), onPredicate);
    }
}

function handleConditionBuilder(anchor, onPredicate, builderId)
{
    const spec = conditionBuilders.find((entry) => entry.id === builderId);
    if (!spec)
    {
        return;
    }
    if (spec.predicate === conditionPredicates.hasStatus)
    {
        pick(
            anchor,
            StatusChoices(),
            null,
            (status) => onPredicate({
                p: spec.predicate,
                of: spec.of,
                status,
            }),
            wordIds.searchStatus,
            RuleActionOptions(RulePickerIds.status, null),
        );
        return;
    }
    if (spec.predicate === conditionPredicates.inStance)
    {
        pick(
            anchor,
            CombatStanceChoices(),
            null,
            (stance) => onPredicate({
                p: spec.predicate,
                stance,
                of: spec.of,
            }),
            wordIds.searchStance,
            RuleActionOptions(RulePickerIds.stance, null),
        );
        return;
    }
    if (spec.predicate === conditionPredicates.hpBelowPct)
    {
        const range = conditionRanges.hpPct;
        ValuePicker(
            anchor,
            HP_PCT_CHOICES,
            range.default,
            (pct) => onPredicate({
                p: spec.predicate,
                of: spec.of,
                pct: clampConditionValue(range, pct),
            }),
            {
                allowNumber: true,
                range,
                placeholder: triggerSubWord(
                    subPaths.conditionPlaceholders,
                    conditionPlaceholderIds.hpPct,
                    range,
                ),
            },
        );
        return;
    }
    if (spec.predicate === conditionPredicates.everyNthCardThisCombat)
    {
        const range = conditionRanges.everyNth;
        ValuePicker(
            anchor,
            EVERY_NTH_CHOICES,
            range.default,
            (n) => onPredicate({
                p: spec.predicate,
                n: clampConditionValue(range, n),
            }),
            {
                allowNumber: true,
                range,
                placeholder: triggerSubWord(
                    subPaths.conditionPlaceholders,
                    conditionPlaceholderIds.everyNth,
                    range,
                ),
            },
        );
    }
}


/** Opens the condition picker on the anchor; the chosen condition goes to onPredicate. */
export function OpenConditionPicker(anchor, onPredicate)
{
    const choices = conditionPickerChoices();
    pick(
        anchor,
        choices,
        null,
        (pickedValue) =>
        {
            if (pickedValue.startsWith(conditionPrefixes.builder))
            {
                handleConditionBuilder(
                    anchor,
                    onPredicate,
                    pickedValue.slice(conditionPrefixes.builder.length),
                );
                return;
            }
            if (pickedValue.startsWith(conditionPrefixes.catalogue))
            {
                handleCatalogueEntry(
                    anchor,
                    onPredicate,
                    pickedValue.slice(conditionPrefixes.catalogue.length),
                );
                return;
            }
            const preset = choices.find((choice) => choice.value === pickedValue);
            if (preset?.predicate)
            {
                onPredicate(preset.predicate);
            }
        },
        wordIds.searchCondition,
        { grouped: true },
    );
}
