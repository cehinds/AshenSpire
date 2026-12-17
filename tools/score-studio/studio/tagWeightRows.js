// The Weights rows for weighted tags, upgrade tags, equipment and gear traits.
import tagRowsConfig from './tagWeightRows.json' with { type: 'json' };
import { state } from './studioState.js';
import { SetTagForm, TagMultiplierKey } from '../weightExamples.js';
import {
    FLAT_STEP,
    HALF_STEP,
    IsScoringNote,
    MULTIPLIER_STEP,
    QUARTER_STEP,
    StepFor,
    SurchargeSwitch,
} from './weightRowKit.js';
import { TextGroup } from './kit/text.js';
import {
    ItemBlockDefaults,
    ItemScoringFallback,
    TagDefault,
} from './scoringRules.js';

const itemLabelText = TextGroup(tagRowsConfig.textGroup);
const DEFAULT_TAG_MULTIPLIER_KEY = tagRowsConfig.defaultTagMultiplierField;
const IMPROVED_MULT_ID = tagRowsConfig.improvedMultId;
const ItemField = Object.freeze(tagRowsConfig.itemFields);
const OBJECT_TYPE = tagRowsConfig.objectType;
const MULTIPLICATIVE_MODE = tagRowsConfig.modes.multiplicative;
const FLAT_MODE = tagRowsConfig.modes.flat;
const LINEAR_ESCALATION = tagRowsConfig.modes.linear;
const TagDefaultField = Object.freeze(tagRowsConfig.tagDefaultFields);
const ALWAYS_SHOWN_TAG = tagRowsConfig.alwaysShownTag;
const PATH_SEPARATOR = tagRowsConfig.pathSeparator;
// The values a tag's per can take: score once per action, or once per hit.
export const TAG_PER_OPTIONS = Object.freeze(tagRowsConfig.tagPerOptions);
const StepByName = Object.freeze({
    flat: FLAT_STEP,
    quarter: QUARTER_STEP,
    half: HALF_STEP,
    multiplier: MULTIPLIER_STEP,
});
const ITEM_BLOCK_ROWS = Object.freeze(tagRowsConfig.itemBlockRows);

// A tag, upgrade tag or gear trait row reads "<label> (<key>)".
function withKeyLabel(entry, key)
{
    return itemLabelText.withKey({
        name: entry.label || key,
        key,
    });
}

function hasTagMultiplier(tag)
{
    return tag.multiplier !== undefined || tag.pMultiplier !== undefined;
}

function isWeightedTag(tag)
{
    return tag.weight !== 0 || hasTagMultiplier(tag);
}

// A tag with no shipped entry was added by the owner, so it always lists, even at 0. A shipped
// tag at 0 revealed from the Add weight row stays listed until the page reloads.
const justAddedTags = new Set();

export function KeepTagShown(key)
{
    justAddedTags.add(key);
}

function isShownTag(
    repo,
    key,
    entry,
)
{
    if (IsScoringNote(key) || !entry)
    {
        return false;
    }
    const repoEntry = repo.tags?.[key];
    if (justAddedTags.has(key) || !repoEntry)
    {
        return true;
    }
    return key === ALWAYS_SHOWN_TAG || isWeightedTag(entry)
        || Boolean(repoEntry && isWeightedTag(repoEntry));
}

/** The number a tag's weight row shows: its multiplier, else its weight. */
export function TagValueOf(tag)
{
    return tag.multiplier ?? tag.pMultiplier ?? tag.weight ?? 0;
}

// Damage-type tags score once per action or once per hit (ScoreCard reads per === 'hit').
function tagPerControl(
    key,
    entry,
    repoEntry,
)
{
    if (entry.per === undefined)
    {
        return null;
    }
    return {
        value: entry.per,
        base: repoEntry?.per,
        options: TAG_PER_OPTIONS,
        set: (value) =>
        {
            state.scoring.tags[key].per = value;
        },
    };
}

/** Writes a tag's weight (or multiplier) the way the Weights row does. */
export function SetTagValue(key, value)
{
    const tag = state.scoring.tags[key];
    if (tag.multiplier !== undefined)
    {
        tag.multiplier = value;
    }
    else if (tag.pMultiplier !== undefined)
    {
        tag.pMultiplier = value;
    }
    else
    {
        tag.weight = value;
    }
}

// A multiplier tag may be set flat (adds its weight); switching resets to the no-change value.
// A tag with no multiplier of its own or in the repo multiplies through pMultiplier (P x n).
function tagMultSwitch(
    repo,
    key,
    entry,
)
{
    const repoEntry = repo.tags?.[key];
    const multKey = TagMultiplierKey(entry, repoEntry) || DEFAULT_TAG_MULTIPLIER_KEY;
    return {
        value: hasTagMultiplier(entry),
        base: repoEntry
            ? hasTagMultiplier(repoEntry)
            : undefined,
        set: (on) =>
        {
            SetTagForm(
                state.scoring.tags[key],
                multKey,
                on,
                repo.tags?.[key],
            );
        },
    };
}

function tagRow(
    repo,
    key,
    entry,
)
{
    const repoEntry = repo.tags?.[key];
    const isMult = hasTagMultiplier(entry);
    return {
        id: key,
        label: withKeyLabel(entry, key),
        val: TagValueOf(entry),
        base: repoEntry
            ? TagValueOf(repoEntry)
            : undefined,
        step: StepFor(isMult),
        set: (value) => SetTagValue(key, value),
        per: tagPerControl(
            key,
            entry,
            repoEntry,
        ),
        mult: tagMultSwitch(
            repo,
            key,
            entry,
        ),
        surcharge: SurchargeSwitch(
            entry,
            repoEntry,
            () => state.scoring.tags[key],
        ),
    };
}

function isMultiplicative(rule)
{
    return rule.mode === MULTIPLICATIVE_MODE;
}

function firstStack(rule)
{
    return Array.isArray(rule.stacks)
        ? rule.stacks[0]
        : 0;
}

function upgradeValue(rule, scoringRef)
{
    return isMultiplicative(rule)
        ? (rule.pMultiplier ?? TagDefault(TagDefaultField.upgradeMultiplier, scoringRef))
        : (rule.base ?? firstStack(rule));
}

function stackValue(
    rule,
    value,
    index,
)
{
    const base = TagDefault(TagDefaultField.stackGrowthBase);
    return rule.escalate === LINEAR_ESCALATION
        ? value * (index + 1)
        : value * Math.pow(base, index);
}

function setUpgradeValue(key, value)
{
    const rule = state.scoring.upgradeTags[key];
    if (isMultiplicative(rule))
    {
        rule.pMultiplier = value;
        return;
    }
    rule.base = value;
    const defaultMax = TagDefault(TagDefaultField.maxStacks);
    const maxStacks = Math.max(1, Number(rule.maxStacks) || defaultMax);
    rule.stacks = Array.from(
        { length: maxStacks },
        (_slot, index) =>
            stackValue(
                rule,
                value,
                index,
            ),
    );
}

function setUpgradeForm(key, on)
{
    const rule = state.scoring.upgradeTags[key];
    rule.mode = on
        ? MULTIPLICATIVE_MODE
        : FLAT_MODE;
    if (on && !Number.isFinite(rule.pMultiplier))
    {
        rule.pMultiplier = TagDefault(TagDefaultField.upgradeMultiplier);
    }
    if (!on && !Number.isFinite(rule.base))
    {
        rule.base = 0;
        const defaultMax = Math.max(1, TagDefault(TagDefaultField.maxStacks));
        rule.stacks = Array.from({ length: defaultMax }, () => 0);
    }
}

function upgradeTagRow(
    repo,
    key,
    entry,
)
{
    const repoEntry = repo.upgradeTags?.[key];
    const isMult = isMultiplicative(entry);
    return {
        id: key,
        label: withKeyLabel(entry, key),
        val: upgradeValue(entry),
        base: repoEntry
            ? upgradeValue(repoEntry, repo)
            : undefined,
        step: StepFor(isMult),
        set: (value) => setUpgradeValue(key, value),
        mult: {
            value: isMult,
            base: repoEntry
                ? isMultiplicative(repoEntry)
                : false,
            set: (on) => setUpgradeForm(key, on),
        },
        surcharge: SurchargeSwitch(
            entry,
            repoEntry,
            () => state.scoring.upgradeTags[key],
        ),
    };
}

function improvedMultRow(repo)
{
    const liveFallback = TagDefault(TagDefaultField.improvedMult);
    const repoFallback = TagDefault(TagDefaultField.improvedMult, repo);
    return {
        id: IMPROVED_MULT_ID,
        label: itemLabelText.improvedMult(),
        val: state.scoring.upgradeTags?.improved?.effectMultPerStack ?? liveFallback,
        base: repo.upgradeTags?.improved?.effectMultPerStack ?? repoFallback,
        step: MULTIPLIER_STEP,
        set: (value) =>
        {
            const upgradeTags = state.scoring.upgradeTags ||= {};
            (upgradeTags.improved ||= {}).effectMultPerStack = Math.max(1, value);
        },
    };
}

function itemBlockRow(repo, {
    block,
    field,
    label,
    step,
})
{
    const defaults = ItemBlockDefaults(block);
    const fallback = defaults[field];
    return {
        id: `${block}${PATH_SEPARATOR}${field}`,
        label: itemLabelText(label),
        val: state.scoring.items?.[block]?.[field] ?? fallback,
        base: repo.items?.[block]?.[field] ?? fallback,
        step: StepByName[step],
        set: (value) =>
        {
            const items = state.scoring.items ||= {};
            (items[block] ||= { ...defaults })[field] = value;
        },
    };
}

export function TagRows(repo)
{
    return Object.entries(state.scoring.tags || {})
        .filter(([key, entry]) =>
            isShownTag(
                repo,
                key,
                entry,
            )
        )
        .map(([key, entry]) =>
            tagRow(
                repo,
                key,
                entry,
            )
        );
}

export function UpgradeTagRows(repo)
{
    const rules = Object.entries(state.scoring.upgradeTags || {})
        .filter(([key, entry]) => !IsScoringNote(key) && entry && typeof entry === OBJECT_TYPE)
        .map(([key, entry]) =>
            upgradeTagRow(
                repo,
                key,
                entry,
            )
        );
    return [
        ...rules,
        improvedMultRow(repo),
    ];
}

export function ItemRows(repo)
{
    const conditionFallback = ItemScoringFallback(ItemField.conditionFactor);
    const budgetFallback = ItemScoringFallback(ItemField.attributeBudgetCost);
    return [
        ...ITEM_BLOCK_ROWS.map((row) => itemBlockRow(repo, row)),
        {
            id: ItemField.conditionFactor,
            label: itemLabelText.conditionFactor(),
            val: state.scoring.items?.conditionFactor ?? conditionFallback,
            base: repo.items?.conditionFactor ?? conditionFallback,
            step: MULTIPLIER_STEP,
            set: (value) =>
            {
                (state.scoring.items ||= {}).conditionFactor = value;
            },
        },
        {
            id: ItemField.attributeBudgetCost,
            label: itemLabelText.attributeBudgetCost(),
            val: state.scoring.items?.attributeBudgetCost ?? budgetFallback,
            base: repo.items?.attributeBudgetCost ?? budgetFallback,
            step: FLAT_STEP,
            set: (value) =>
            {
                (state.scoring.items ||= {}).attributeBudgetCost = Math.max(0, Math.round(value));
            },
        },
    ];
}

export function GearFieldRows(repo)
{
    return Object.entries(state.scoring.items?.gearFields || {}).map(([key, entry]) => ({
        id: key,
        label: withKeyLabel(entry, key),
        val: entry.weight ?? 0,
        base: repo.items?.gearFields?.[key]?.weight,
        step: HALF_STEP,
        set: (value) =>
        {
            state.scoring.items.gearFields[key].weight = value;
        },
    }));
}
