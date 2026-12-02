// The Weights rows for weighted tags, upgrade tags, equipment and gear traits.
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
import { StudioText } from '../studioText.js';

const WITH_KEY_TEXT = 'weightsTab.rowLabels.withKey';
const ItemLabelText = Object.freeze({
    improvedMult: 'weightsTab.rowLabels.improvedMult',
    weaponPoisePerPoint: 'weightsTab.rowLabels.weaponPoisePerPoint',
    weaponPoiseBaseline: 'weightsTab.rowLabels.weaponPoiseBaseline',
    armourPoisePerPoint: 'weightsTab.rowLabels.armourPoisePerPoint',
    armourPoiseBaseline: 'weightsTab.rowLabels.armourPoiseBaseline',
    weaponArtShare: 'weightsTab.rowLabels.weaponArtShare',
    reachBonus: 'weightsTab.rowLabels.reachBonus',
    rangedBonus: 'weightsTab.rowLabels.rangedBonus',
    conditionFactor: 'weightsTab.rowLabels.conditionFactor',
    attributeBudgetCost: 'weightsTab.rowLabels.attributeBudgetCost',
});
const DEFAULT_TAG_MULTIPLIER_KEY = 'pMultiplier';
const IMPROVED_MULT_ID = 'improved.effectMultPerStack';
const ItemField = Object.freeze({
    conditionFactor: 'conditionFactor',
    attributeBudgetCost: 'attributeBudgetCost',
});
const OBJECT_TYPE = 'object';
const MULTIPLICATIVE_MODE = 'multiplicative';
const FLAT_MODE = 'flat';
const LINEAR_ESCALATION = 'linear';
const DEFAULT_UPGRADE_MULTIPLIER = 0.1;
const DEFAULT_MAX_STACKS = 3;
const STACK_GROWTH_BASE = 2;
const EMPTY_STACKS = Object.freeze([
    0,
    0,
    0,
]);
const DEFAULT_IMPROVED_MULT = 1.1;
const ALWAYS_SHOWN_TAG = 'bonusPoise';
// The values a tag's per can take: score once per action, or once per hit.
export const TAG_PER_OPTIONS = Object.freeze([
    'action',
    'hit',
]);
const WEAPON_POISE_DEFAULTS = Object.freeze({
    baseline: 1,
    perPoint: 1,
});
const ARMOUR_POISE_DEFAULTS = Object.freeze({
    baseline: 0,
    perPoint: 0.5,
});
const PLAYS_DEFAULTS = Object.freeze({
    strike: 3,
    defend: 2,
    weaponArt: 0.25,
});
const RANGE_DEFAULTS = Object.freeze({
    melee: 0,
    reach: 2,
    ranged: 3,
});
// Equipment rows that edit one field of a scoring.items block, made if missing from its defaults.
const ITEM_BLOCK_ROWS = Object.freeze([
    Object.freeze({
        block: 'weaponPoiseDamage',
        field: 'perPoint',
        labelKey: ItemLabelText.weaponPoisePerPoint,
        fallback: 1,
        step: QUARTER_STEP,
        defaults: WEAPON_POISE_DEFAULTS,
    }),
    Object.freeze({
        block: 'weaponPoiseDamage',
        field: 'baseline',
        labelKey: ItemLabelText.weaponPoiseBaseline,
        fallback: 1,
        step: FLAT_STEP,
        defaults: WEAPON_POISE_DEFAULTS,
    }),
    Object.freeze({
        block: 'poiseThreshold',
        field: 'perPoint',
        labelKey: ItemLabelText.armourPoisePerPoint,
        fallback: 0.5,
        step: QUARTER_STEP,
        defaults: ARMOUR_POISE_DEFAULTS,
    }),
    Object.freeze({
        block: 'poiseThreshold',
        field: 'baseline',
        labelKey: ItemLabelText.armourPoiseBaseline,
        fallback: 0,
        step: FLAT_STEP,
        defaults: ARMOUR_POISE_DEFAULTS,
    }),
    Object.freeze({
        block: 'plays',
        field: 'weaponArt',
        labelKey: ItemLabelText.weaponArtShare,
        fallback: 0.25,
        step: MULTIPLIER_STEP,
        defaults: PLAYS_DEFAULTS,
    }),
    Object.freeze({
        block: 'range',
        field: 'reach',
        labelKey: ItemLabelText.reachBonus,
        fallback: 2,
        step: HALF_STEP,
        defaults: RANGE_DEFAULTS,
    }),
    Object.freeze({
        block: 'range',
        field: 'ranged',
        labelKey: ItemLabelText.rangedBonus,
        fallback: 3,
        step: HALF_STEP,
        defaults: RANGE_DEFAULTS,
    }),
]);
const CONDITION_FACTOR_FALLBACK = 0.65;
const ATTRIBUTE_BUDGET_FALLBACK = 3;

// A tag, upgrade tag or gear trait row reads "<label> (<key>)".
function withKeyLabel(entry, key)
{
    return StudioText(WITH_KEY_TEXT, {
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

function upgradeValue(rule)
{
    return isMultiplicative(rule)
        ? (rule.pMultiplier ?? DEFAULT_UPGRADE_MULTIPLIER)
        : (rule.base ?? firstStack(rule));
}

function stackValue(
    rule,
    value,
    index,
)
{
    return rule.escalate === LINEAR_ESCALATION
        ? value * (index + 1)
        : value * Math.pow(STACK_GROWTH_BASE, index);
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
    const maxStacks = Math.max(1, Number(rule.maxStacks) || DEFAULT_MAX_STACKS);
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
        rule.pMultiplier = DEFAULT_UPGRADE_MULTIPLIER;
    }
    if (!on && !Number.isFinite(rule.base))
    {
        rule.base = 0;
        rule.stacks = [...EMPTY_STACKS];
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
            ? upgradeValue(repoEntry)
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
    return {
        id: IMPROVED_MULT_ID,
        label: StudioText(ItemLabelText.improvedMult),
        val: state.scoring.upgradeTags?.improved?.effectMultPerStack ?? DEFAULT_IMPROVED_MULT,
        base: repo.upgradeTags?.improved?.effectMultPerStack ?? DEFAULT_IMPROVED_MULT,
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
    labelKey,
    fallback,
    step,
    defaults,
})
{
    return {
        id: `${block}.${field}`,
        label: StudioText(labelKey),
        val: state.scoring.items?.[block]?.[field] ?? fallback,
        base: repo.items?.[block]?.[field] ?? fallback,
        step,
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
    return [
        ...ITEM_BLOCK_ROWS.map((row) => itemBlockRow(repo, row)),
        {
            id: ItemField.conditionFactor,
            label: StudioText(ItemLabelText.conditionFactor),
            val: state.scoring.items?.conditionFactor ?? CONDITION_FACTOR_FALLBACK,
            base: repo.items?.conditionFactor ?? CONDITION_FACTOR_FALLBACK,
            step: MULTIPLIER_STEP,
            set: (value) =>
            {
                (state.scoring.items ||= {}).conditionFactor = value;
            },
        },
        {
            id: ItemField.attributeBudgetCost,
            label: StudioText(ItemLabelText.attributeBudgetCost),
            val: state.scoring.items?.attributeBudgetCost ?? ATTRIBUTE_BUDGET_FALLBACK,
            base: repo.items?.attributeBudgetCost ?? ATTRIBUTE_BUDGET_FALLBACK,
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
