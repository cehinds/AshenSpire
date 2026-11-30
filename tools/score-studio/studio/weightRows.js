// The Weights rows as data: every scoring weight, grouped, with its value, repo value and step.
// Each row's setters write state.scoring when they run.
import { state } from './studioState.js';
import { Capitalise, Clone } from './studioCore.js';
import { CARD_KINDS, SCHOOL_CATEGORIES } from './cardModel.js';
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
import { StudioText } from '../studioText.js';

// Fallback weights when scoring.json has no effectCount or drawbackCount block.
export const COUNT_RULE_FALLBACKS = Object.freeze({
    effectCount: 5,
    drawbackCount: -5,
});
// The weight group keys, which are also the scoring.json sections the rows edit.
export const WeightGroup = Object.freeze({
    costs: 'costs',
    effects: 'effects',
    statuses: 'statuses',
    keywords: 'keywords',
    rarity: 'rarity',
    rank: 'rank',
    categories: 'categories',
    tags: 'tags',
    upgradeTags: 'upgradeTags',
    items: 'items',
    gearFields: 'gearFields',
});
// A weight row's key is "<group>:<id>", as the rows' data-weight-key spells it.
export const WEIGHT_KEY_SEPARATOR = ':';
const HYBRID_CATEGORY = 'hybrid';
const CountRule = Object.freeze({
    effectCount: 'effectCount',
    drawbackCount: 'drawbackCount',
});
const RankField = Object.freeze({
    unrankedMax: 'unrankedMax',
    width: 'width',
    maxRank: 'maxRank',
});
const RowLabelText = Object.freeze({
    withKey: 'weightsTab.rowLabels.withKey',
    hybrid: 'weightsTab.rowLabels.hybrid',
    unrankedMax: 'weightsTab.rowLabels.unrankedMax',
    bandWidth: 'weightsTab.rowLabels.bandWidth',
    maxRank: 'weightsTab.rowLabels.maxRank',
    effectCount: 'weightsTab.rowLabels.effectCount',
    drawbackCount: 'weightsTab.rowLabels.drawbackCount',
});
// The fixed status labels' text keys; other statuses read "<id> (<target>)".
const STATUS_LABELS = Object.freeze({
    barrier: 'weightsTab.rowLabels.barrier',
    ward: 'weightsTab.rowLabels.ward',
});
const GROUP_TITLE_TEXT = 'weightsTab.groups';
// What a cost row's per reads when Game rules sets none.
const FIXED_COST_PER = 1;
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
    const fallback = COUNT_RULE_FALLBACKS[id];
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
    const name = Object.hasOwn(STATUS_LABELS, key)
        ? StudioText(STATUS_LABELS[key])
        : key;
    return StudioText(RowLabelText.withKey, {
        name,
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

function rarityRows(repo)
{
    return Object.entries(state.scoring.rarity?.discount || {}).map(([key, value]) => ({
        id: key,
        label: key,
        val: value,
        base: repo.rarity?.discount?.[key],
        set: (next) =>
        {
            state.scoring.rarity.discount[key] = next;
        },
    }));
}

// One rank band row; `stored` turns a typed value into the one the band keeps.
function rankBandRow(
    repo,
    field,
    labelKey,
    stored,
)
{
    return {
        id: field,
        label: StudioText(labelKey),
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
            RowLabelText.unrankedMax,
            (value) => value,
        ),
        rankBandRow(
            repo,
            RankField.width,
            RowLabelText.bandWidth,
            (value) => Math.max(1, value),
        ),
        rankBandRow(
            repo,
            RankField.maxRank,
            RowLabelText.maxRank,
            (value) => Math.max(1, Math.round(value)),
        ),
        countRuleRow(
            repo,
            CountRule.effectCount,
            StudioText(RowLabelText.effectCount),
        ),
        countRuleRow(
            repo,
            CountRule.drawbackCount,
            StudioText(RowLabelText.drawbackCount),
        ),
    ];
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
            ? StudioText(RowLabelText.hybrid)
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
        title: StudioText(`${GROUP_TITLE_TEXT}.${key}`),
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
