// The pickers for the catalogue's params (triggerConditionCatalogue.json): one opener per kind,
// shared by the + Condition picker (which asks the first values) and the chips (which change
// them later), so a new predicate needs no picker code.
import { ValuePicker } from '../kit/valuePicker.js';
import {
    CatalogueKinds,
    CatalogueRange,
    CatalogueSearchWord,
    CatalogueWord,
    OptionalWord,
    ParamChipText,
    ParamTip,
    ParamChoices,
    ParamNumberChoices,
} from './triggerConditionCatalogue.js';
import { RuleActionOptions, RulePickerIds } from './ruleLinkAction.js';

const NO_VALUE = '';
const LABEL_PART = 'label';
const CHIP_PREFIX_PART = 'chipPrefix';

const RULE_PICKERS = Object.freeze(
    {
        [CatalogueKinds.status]: RulePickerIds.status,
        [CatalogueKinds.stance]: RulePickerIds.stance,
    },
);

function clamped(range, raw)
{
    const typed = Math.round(Number(raw) || range.default);
    return Math.max(range.min, Math.min(range.max, typed));
}

function openNumberPicker(anchor, entry, param, current, onValue)
{
    const range = CatalogueRange(param.range);
    ValuePicker(
        anchor,
        ParamNumberChoices(param),
        current ?? range.default,
        (picked) => onValue(clamped(range, picked)),
        {
            allowNumber: true,
            range,
            placeholder: CatalogueSearchWord(),
        },
    );
}

function pickerOptionsOf(param, current)
{
    const ruleId = RULE_PICKERS[param.kind];
    return ruleId
        ? RuleActionOptions(ruleId, current)
        : { searchable: param.kind !== CatalogueKinds.enum };
}

/**
 * Opens the picker that fits the param's kind on `anchor`; the picked value goes to onValue
 * (an empty string for "any" on an optional param).
 */
export function OpenParamPicker(anchor, entry, param, predicate, onValue)
{
    const current = predicate[param.key];
    if (param.kind === CatalogueKinds.number)
    {
        openNumberPicker(anchor, entry, param, current, onValue);
        return;
    }
    ValuePicker(
        anchor,
        ParamChoices(entry, param, predicate),
        current ?? NO_VALUE,
        onValue,
        {
            placeholder: CatalogueSearchWord(),
            ...pickerOptionsOf(param, current),
        },
    );
}

/**
 * Asks, one picker after another, for each param the entry marks `ask`, then hands the finished
 * predicate to onPredicate.
 */
export function AskEntryParams(anchor, entry, predicate, onPredicate)
{
    const next = entry.params.find((param) => param.ask && predicate[param.key] === undefined);
    if (!next)
    {
        onPredicate(predicate);
        return;
    }
    OpenParamPicker(
        anchor,
        entry,
        next,
        predicate,
        (value) => AskEntryParams(
            anchor,
            entry,
            {
                ...predicate,
                [next.key]: value,
            },
            onPredicate,
        ),
    );
}

function patchFor(param, value)
{
    const isTagFamily = param.kind === CatalogueKinds.tagFamily;
    const isDefault = param.omitDefault
        && Number(value) <= CatalogueRange(param.range).default;
    return {
        [param.key]: isDefault
            ? undefined
            : value,
        ...(isTagFamily
            ? { value: undefined }
            : {}),
    };
}

/**
 * The chip body for a predicate the catalogue authors: its prefix word, then one button per
 * param. `build` supplies the host's parts: label(text), prefix(text), button(text, tip, open),
 * and change(patch), which writes the changed fields back.
 */
export function CatalogueChipNodes(entry, predicate, build)
{
    if (!entry.params.length)
    {
        return [build.label(CatalogueWord(entry.id, LABEL_PART))];
    }
    const prefixText = OptionalWord(entry.id, CHIP_PREFIX_PART);
    const buttons = entry.params.map((param) => build.button(
        ParamChipText(entry, param, predicate),
        ParamTip(entry, param),
        (anchor) => OpenParamPicker(
            anchor,
            entry,
            param,
            predicate,
            (value) => build.change(patchFor(param, value)),
        ),
    ));
    return prefixText
        ? [build.prefix(prefixText), ...buttons]
        : buttons;
}
