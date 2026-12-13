// The Weights rows as data: every scoring weight, grouped, with its value, repo value and step.
// Each row's setters write state.scoring when they run.
import { state } from './studioState.js';
import {
    Capitalise,
    Clone,
    shippedScoring,
} from './studioCore.js';
import { CARD_KINDS, SCHOOL_CATEGORIES } from './scoreCategories.js';
import { SetKeywordForm, SetWeightForm } from '../weightExamples.js';
import { StepFor, SurchargeSwitch } from './weightRowKit.js';
import {
    GearFieldRows,
    ItemRows,
    TagRows,
    UpgradeTagRows,
} from './tagWeightRows.js';
import {
    BuildUsageIndex,
    IsRemovableGroup,
    WeightUses,
} from './weightUsage.js';
import { TextGroup } from './kit/text.js';
import { StatusLabel } from './statusLabels.js';
import {
    COUNT_RULE_SHIPPED,
    CountRuleFallback,
} from './scoringRules.js';
import rowsConfig from './weightRows.json' with { type: 'json' };

// Shipped fallback weights when a draft has no effectCount or drawbackCount block.
export const COUNT_RULE_FALLBACKS = COUNT_RULE_SHIPPED;
// The weight group keys, which are also the scoring.json sections the rows edit.
export const WeightGroup = Object.freeze(rowsConfig.groups);
// A weight row's key is "<group>:<id>", as the rows' data-weight-key spells it.
export const WEIGHT_KEY_SEPARATOR = rowsConfig.keySeparator;
const PATH_SEPARATOR = rowsConfig.pathSeparator;
const OBJECT_TYPE = rowsConfig.objectType;
const UNSAFE_KEYS = new Set(rowsConfig.unsafeKeys);
const HYBRID_CATEGORY = rowsConfig.hybridCategory;
const CountRule = Object.freeze(rowsConfig.countRules);
const RankField = Object.freeze(rowsConfig.rankFields);
const SCORING_RULE_ROWS = Object.freeze(rowsConfig.scoringRuleRows);
const rowLabelText = TextGroup(rowsConfig.textGroups.rowLabels);
const groupTitleText = TextGroup(rowsConfig.textGroups.groups);
// What a cost row's per reads when Game rules sets none.
const FIXED_COST_PER = rowsConfig.fixedCostPer;
// Score categories (ScoreCard's scoring.categories): Martial, Magic and each Card Type.
export const CATEGORY_KEYS = Object.freeze([
    ...SCHOOL_CATEGORIES,
    ...CARD_KINDS,
]);

// One Weights row for a count rule (effectCount, drawbackCount): weight, multiplier and on/off.
function countRuleRow(
    repo,
    id,
    label,
)
{
    // An old draft without this block shows and edits the shipped rule, not an implicit "on".
    const rule = () => (state.scoring[id] ||= structuredClone(repo[id] || {}));
    const current = () => state.scoring[id] ?? repo[id];
    const fallback = CountRuleFallback(id);
    const isMultiplier = current()?.multiplier === true;
    return {
        id,
        label,
        val: current()?.weight ?? fallback,
        base: repo[id]?.weight ?? fallback,
        step: StepFor(isMultiplier),
        set: (value) =>
        {
            rule().weight = value;
        },
        mult: {
            value: isMultiplier,
            base: repo[id]?.multiplier === true,
            set: (on) =>
            {
                SetWeightForm(
                    rule(),
                    repo[id],
                    on,
                );
            },
        },
        surcharge: SurchargeSwitch(
            current(),
            repo[id],
            rule,
        ),
    };
}

// Costs, effects and statuses switch between flat (weight per unit) and multiplier form.
// Switching resets to the no-change value: weight 0 when on, the repo's flat weight when off.
function weightFormSwitch(
    section,
    key,
    entry,
)
{
    const repo = state.repoScoring?.[section]?.[key];
    return {
        value: entry.multiplier === true,
        base: repo
            ? repo.multiplier === true
            : undefined,
        set: (on) =>
        {
            SetWeightForm(
                state.scoring[section][key],
                repo,
                on,
            );
        },
    };
}

// A cost, effect or status row: its weight, in flat or multiplier form.
function formRow(
    section,
    key,
    entry,
    label,
)
{
    return {
        id: key,
        label,
        enabled: entry.enabled !== false,
        val: entry.weight,
        base: state.repoScoring[section]?.[key]?.weight,
        step: StepFor(entry.multiplier === true),
        set: (value) =>
        {
            state.scoring[section][key].weight = value;
        },
    };
}

function costRows()
{
    return Object.entries(state.scoring.costs || {}).map(([key, entry]) => ({
        ...formRow(
            WeightGroup.costs,
            key,
            entry,
            key.toUpperCase(),
        ),
        perFixed: entry.per ?? FIXED_COST_PER,
        mult: weightFormSwitch(
            WeightGroup.costs,
            key,
            entry,
        ),
    }));
}

function effectRows(repo)
{
    return Object.entries(state.scoring.effects || {}).map(([key, entry]) => ({
        ...formRow(
            WeightGroup.effects,
            key,
            entry,
            key,
        ),
        per: {
            value: entry.per,
            base: repo.effects?.[key]?.per,
            set: (value) =>
            {
                state.scoring.effects[key].per = value;
            },
        },
        mult: weightFormSwitch(
            WeightGroup.effects,
            key,
            entry,
        ),
    }));
}

function statusLabel(key, entry)
{
    return rowLabelText.withKey({
        name: StatusLabel(key),
        key: entry.target,
    });
}

function statusRows()
{
    return Object.entries(state.scoring.statuses || {}).map(([key, entry]) => ({
        ...formRow(
            WeightGroup.statuses,
            key,
            entry,
            statusLabel(key, entry),
        ),
        mult: weightFormSwitch(
            WeightGroup.statuses,
            key,
            entry,
        ),
    }));
}

// Reads the stored form, not the drawn one, since the switch may have changed it.
function setKeywordValue(key, value)
{
    const keyword = state.scoring.keywords[key];
    if (keyword.flat !== undefined)
    {
        keyword.flat = value;
        return;
    }
    keyword.multiplier = value;
}

function keywordRow(
    repo,
    key,
    entry,
)
{
    const repoEntry = repo.keywords?.[key];
    return {
        id: key,
        label: key,
        val: entry.flat ?? entry.multiplier,
        base: repoEntry?.flat ?? repoEntry?.multiplier,
        step: StepFor(entry.flat === undefined),
        set: (value) => setKeywordValue(key, value),
        // Flat adds `flat`; multiplier adds the positive score times it. Switching resets to 0.
        mult: {
            value: entry.flat === undefined,
            base: repoEntry
                ? repoEntry.flat === undefined
                : undefined,
            set: (on) =>
            {
                SetKeywordForm(state.scoring.keywords[key], on);
            },
        },
        surcharge: SurchargeSwitch(
            entry,
            repoEntry,
            () => state.scoring.keywords[key],
        ),
    };
}

function keywordRows(repo)
{
    return Object.entries(state.scoring.keywords || {})
        .map(([key, entry]) =>
            keywordRow(
                repo,
                key,
                entry,
            )
        );
}

// Scoring stores the amount to subtract. Controls, resets and staged edits
// use the signed contribution, just like cost rows and Score parts.
function rarityDelta(value)
{
    return value ? -value : value;
}

function rarityRows(repo)
{
    return Object.entries(state.scoring.rarity?.discount || {}).map(([key, value]) => ({
        id: key,
        label: key,
        val: rarityDelta(value),
        base: rarityDelta(repo.rarity?.discount?.[key]),
        set: (next) =>
        {
            state.scoring.rarity.discount[key] = rarityDelta(next);
        },
    }));
}

// One rank band row; `stored` turns a typed value into the one the band keeps.
function rankBandRow(
    repo,
    field,
    labelText,
    stored,
)
{
    return {
        id: field,
        label: labelText(),
        val: state.scoring.rank[field],
        base: repo.rank?.[field],
        set: (value) =>
        {
            state.scoring.rank[field] = stored(value);
        },
    };
}

function rankRows(repo)
{
    return [
        rankBandRow(
            repo,
            RankField.unrankedMax,
            rowLabelText.unrankedMax,
            (value) => value,
        ),
        rankBandRow(
            repo,
            RankField.width,
            rowLabelText.bandWidth,
            (value) => Math.max(1, value),
        ),
        rankBandRow(
            repo,
            RankField.maxRank,
            rowLabelText.maxRank,
            (value) => Math.max(1, Math.round(value)),
        ),
        countRuleRow(
            repo,
            CountRule.effectCount,
            rowLabelText.effectCount(),
        ),
        countRuleRow(
            repo,
            CountRule.drawbackCount,
            rowLabelText.drawbackCount(),
        ),
    ];
}

function isPlainObject(value)
{
    return Boolean(value) && typeof value === OBJECT_TYPE && !Array.isArray(value);
}

function readPath(root, path)
{
    let current = root;
    for (const part of path.split(PATH_SEPARATOR))
    {
        if (!isPlainObject(current) || !Object.hasOwn(current, part))
        {
            return undefined;
        }
        current = current[part];
    }
    return current;
}

function writePath(
    root,
    path,
    value,
)
{
    const parts = path.split(PATH_SEPARATOR);
    if (parts.some((part) => UNSAFE_KEYS.has(part)))
    {
        return;
    }
    const leaf = parts.pop();
    let current = root;
    for (const part of parts)
    {
        if (!isPlainObject(current[part]))
        {
            current[part] = {};
        }
        current = current[part];
    }
    current[leaf] = value;
}

function clampRuleValue(spec, value)
{
    let next = spec.round
        ? Math.round(value)
        : value;
    if (spec.min !== undefined)
    {
        next = Math.max(spec.min, next);
    }
    if (spec.max !== undefined)
    {
        next = Math.min(spec.max, next);
    }
    return next;
}

function scoringRuleRow(repo, spec)
{
    const fallback = readPath(shippedScoring, spec.path);
    return {
        id: spec.path,
        label: rowLabelText(spec.label),
        val: readPath(state.scoring, spec.path) ?? fallback,
        base: readPath(repo, spec.path) ?? fallback,
        step: spec.step,
        set: (value) =>
        {
            writePath(
                state.scoring,
                spec.path,
                clampRuleValue(spec, value),
            );
        },
    };
}

function scoringRuleRows(repo)
{
    return SCORING_RULE_ROWS.map((spec) => scoringRuleRow(repo, spec));
}

function categoryWeight(scoring, key)
{
    scoring.categories ||= {};
    // A category the table lacks starts at the repo's weight (Hybrid +10), not at 0.
    scoring.categories[key] ||= Clone(
        state.repoScoring?.categories?.[key] || {
            weight: 0,
            multiplier: false,
        },
    );
    return scoring.categories[key];
}

function categoryRow(repo, key)
{
    const entry = categoryWeight(state.scoring, key);
    const repoEntry = repo.categories?.[key];
    const liveCategory = () => categoryWeight(state.scoring, key);
    return {
        id: key,
        label: key === HYBRID_CATEGORY
            ? rowLabelText.hybrid()
            : Capitalise(key),
        val: entry.weight,
        base: repoEntry?.weight,
        step: StepFor(Boolean(entry.multiplier)),
        set: (value) =>
        {
            liveCategory().weight = value;
        },
        // Flat adds the weight; multiplier scales the positive score by it. Switching resets it.
        mult: {
            value: Boolean(entry.multiplier),
            base: repoEntry
                ? Boolean(repoEntry.multiplier)
                : undefined,
            set: (on) =>
            {
                Object.assign(liveCategory(), {
                    multiplier: on,
                    weight: on
                        ? 1
                        : 0,
                });
            },
        },
        surcharge: SurchargeSwitch(
            entry,
            repoEntry,
            liveCategory,
        ),
    };
}

function categoryRows(repo)
{
    return CATEGORY_KEYS.map((key) => categoryRow(repo, key));
}

// A row switched off in Game rules leaves the list; the group names it so the tab can say why.
function weightGroup(key, entries)
{
    const isOn = (entry) => entry.enabled !== false;
    return {
        key,
        title: groupTitleText(key),
        entries: entries.filter(isOn),
        turnedOff: entries.filter((entry) => !isOn(entry)).map((entry) => entry.label),
    };
}

// Removable groups' rows learn whether any card or item uses them.
function withUsage(groups)
{
    const index = BuildUsageIndex([
        ...state.cards,
        ...(state.items || []),
    ]);
    for (const group of groups)
    {
        if (!IsRemovableGroup(group.key))
        {
            continue;
        }
        for (const entry of group.entries)
        {
            entry.usage = WeightUses(
                index,
                group.key,
                entry.id,
                state.scoring,
            );
        }
    }
    return groups;
}

// Every weight row, grouped, as state.scoring stands now (swap it with WithScoring).
export function BuildWeightGroups()
{
    const repo = state.repoScoring;
    return withUsage([
        weightGroup(WeightGroup.costs, costRows()),
        weightGroup(WeightGroup.effects, effectRows(repo)),
        weightGroup(WeightGroup.statuses, statusRows()),
        weightGroup(WeightGroup.keywords, keywordRows(repo)),
        weightGroup(WeightGroup.rarity, rarityRows(repo)),
        weightGroup(WeightGroup.rank, rankRows(repo)),
        weightGroup(WeightGroup.scoringRules, scoringRuleRows(repo)),
        weightGroup(WeightGroup.categories, categoryRows(repo)),
        weightGroup(WeightGroup.tags, TagRows(repo)),
        weightGroup(WeightGroup.upgradeTags, UpgradeTagRows(repo)),
        weightGroup(WeightGroup.items, ItemRows(repo)),
        weightGroup(WeightGroup.gearFields, GearFieldRows(repo)),
    ]);
}

export function WeightKey(group, id)
{
    return `${group}${WEIGHT_KEY_SEPARATOR}${id}`;
}

export function WeightEntryIn(
    groupList,
    groupKey,
    id,
)
{
    const group = groupList.find((entryGroup) => entryGroup.key === groupKey);
    return group?.entries.find((entry) => entry.id === id);
}
