// The inspector's Add Feature list: every effect, status, keyword and tag a card can take.
// The search box narrows it and picks the best match while typing.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { COMBAT_OPCODES } from '../../../src/model/schemas.js';
import { ActiveCustomTags } from '../../../src/model/customTags.js';
import { state, StudioUi } from './studioState.js';
import { Capitalise, studioRegistries } from './studioCore.js';
import {
    AddFeatureRank,
    RankAddFeatureOptions,
} from './addFeatureSearch.js';
import { StudioText } from '../studioText.js';
import { DomIds } from './kit/studioConfig.js';
import { StanceTagEntries } from './stanceTags.js';

const ADD_FEATURE_SELECT_ID = DomIds.addFeatureSelect;
const ADD_FEATURE_SEARCH_ID = 'add-feature-search';
const SEARCH_WORD_BREAK = /\s+/;
const SCORING_NOTE_PREFIX = '$';
const EFFECT_VALUE_PREFIX = 'effect:';
const STATUS_VALUE_PREFIX = 'status:';
const KEYWORD_VALUE_PREFIX = 'kw:';
const APPLY_STATUS_OP = 'applyStatus';
const TAG_VALUE_PREFIX = 'tag:';
const GROUP_TAG = 'optgroup';
const OPTION_TAG = 'option';
const GROUP_OPTION_SELECTOR = `${GROUP_TAG} ${OPTION_TAG}`;
const AddFeatureText = Object.freeze({
    prompt: 'editorDock.addFeature.prompt',
    noMatch: 'editorDock.addFeature.noMatch',
    matchOne: 'editorDock.addFeature.matchOne',
    matchMany: 'editorDock.addFeature.matchMany',
    searchPlaceholder: 'editorDock.addFeature.searchPlaceholder',
    statusOption: 'editorDock.addFeature.statusOption',
    keywordOption: 'editorDock.addFeature.keywordOption',
    effectPrefix: 'editorDock.addFeature.effects.',
    statusLabelPrefix: 'editorDock.addFeature.statusLabels.',
    effectsGroup: 'weightsTab.groups.effects',
    statusesGroup: 'weightsTab.groups.statuses',
    keywordsGroup: 'weightsTab.groups.keywords',
    tagsGroup: 'weightsTab.groups.tags',
});
// Tags listed even without a weight of their own, by exact key or by prefix.
const AddFeatureTags = editTable.addFeatureTags;

function effectLabel(op)
{
    const ownKey = `${AddFeatureText.effectPrefix}${op}`;
    const ownLabel = StudioText(ownKey);
    return ownLabel !== ownKey
        ? ownLabel
        : Capitalise(op);
}

function effectOption(op)
{
    return [
        `${EFFECT_VALUE_PREFIX}${op}`,
        effectLabel(op),
    ];
}

// Every engine combat opcode except applyStatus (covered by the Statuses group).
export function EffectOptions()
{
    return COMBAT_OPCODES
        .filter(op => op !== APPLY_STATUS_OP)
        .map(effectOption);
}

// A status with its own words in addFeature.statusLabels shows them; the rest show their id.
function statusLabel(id)
{
    const ownKey = `${AddFeatureText.statusLabelPrefix}${id}`;
    const ownLabel = StudioText(ownKey);
    return ownLabel !== ownKey
        ? ownLabel
        : StudioText(AddFeatureText.statusOption, { id });
}

function statusOption(id)
{
    return [
        `${STATUS_VALUE_PREFIX}${id}`,
        statusLabel(id),
    ];
}

function keywordOption(id)
{
    return [
        `${KEYWORD_VALUE_PREFIX}${id}`,
        StudioText(AddFeatureText.keywordOption, { id }),
    ];
}

// Every scoring tag (including zero-weight tags) and every registered game tag.
function allTagEntries(scoringTags)
{
    const byId = new Map();
    for (const tag of studioRegistries.tags || [])
    {
        byId.set(tag.id, tag.label || tag.id);
    }
    for (const customTag of ActiveCustomTags().tags || [])
    {
        if (customTag && customTag.id)
        {
            byId.set(customTag.id, customTag.name || customTag.id);
        }
    }
    for (const [key, weight] of Object.entries(scoringTags))
    {
        if (key[0] !== SCORING_NOTE_PREFIX && weight)
        {
            byId.set(key, weight.label || byId.get(key) || key);
        }
    }
    return [...byId.entries()];
}

// A stance tag shows the stance list's words; a stance the list turns off is not offered.
function stanceTagOptions(options)
{
    const stances = new Map(StanceTagEntries().map(row => [
        row.tag,
        row,
    ]));
    return options
        .filter(([value]) => stances.get(value.slice(TAG_VALUE_PREFIX.length))?.enabled !== false)
        .map(([value, text]) => [
            value,
            stances.get(value.slice(TAG_VALUE_PREFIX.length))?.label ?? text,
        ]);
}

// The tag options never depend on the card's type: every card may carry any listed tag.
export function TagOptions()
{
    const scoringTags = state.scoring.tags || {};
    const options = allTagEntries(scoringTags)
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([key, label]) => [
            `${TAG_VALUE_PREFIX}${key}`,
            `${label} (${key})`,
        ]);
    return stanceTagOptions(options);
}

// The values of the tags, keywords and statuses the selected card already has.
function valuesOnCard()
{
    const card = state.cards.find(candidate => candidate.id === state.selectedCardId);
    const statuses = (card?.effects || [])
        .filter(effect => effect.op === APPLY_STATUS_OP)
        .map(effect => `${STATUS_VALUE_PREFIX}${effect.status}`);
    return new Set([
        ...(card?.tags || []).map(tag => `${TAG_VALUE_PREFIX}${tag}`),
        ...(card?.keywords || []).map(keyword => `${KEYWORD_VALUE_PREFIX}${keyword}`),
        ...statuses,
    ]);
}

function optionGroup(label, options)
{
    const onCard = valuesOnCard();
    const group = document.createElement(GROUP_TAG);
    group.label = label;
    for (const [value, text] of options)
    {
        const option = document.createElement(OPTION_TAG);
        option.value = value;
        option.textContent = onCard.has(value)
            ? `${AddFeatureTags.checkedMark}${text}`
            : text;
        group.appendChild(option);
    }
    return group;
}

function placeholderText(words, matched)
{
    if (!words.length)
    {
        return StudioText(AddFeatureText.prompt);
    }
    if (!matched)
    {
        return StudioText(AddFeatureText.noMatch);
    }
    const countKey = matched === 1
        ? AddFeatureText.matchOne
        : AddFeatureText.matchMany;
    return StudioText(countKey, { count: matched });
}

// Appends each group's matches; returns how many options exist and how many matched.
function appendMatchingGroups(select, words)
{
    let total = 0;
    let matched = 0;
    for (const [label, options] of Object.entries(StudioUi.addFeatureGroups || {}))
    {
        total += options.length;
        const hits = RankAddFeatureOptions(options, words);
        if (!hits.length)
        {
            continue;
        }
        matched += hits.length;
        select.appendChild(optionGroup(label, hits));
    }
    return {
        total,
        matched,
    };
}

// The option with the best rank (the first of equals), across every group.
function bestRankedOption(options, words)
{
    if (!options.length)
    {
        return null;
    }
    const ranked = options.map(option => ({
        option,
        rank: AddFeatureRank(
            option.value,
            option.textContent,
            words,
        ),
    }));
    const best = ranked.reduce((leader, entry) =>
        entry.rank < leader.rank
            ? entry
            : leader
    );
    return best.option;
}

// A new search picks its best match: the best-ranked option in any group.
function pickSearchOption(
    select,
    words,
    previous,
    pickBest,
)
{
    const options = [...select.querySelectorAll(GROUP_OPTION_SELECTOR)];
    // A rebuild that is not a new search (a rescore, undo, import) keeps the pick while listed.
    if (!pickBest || !words.length)
    {
        select.value = options.some(option => option.value === previous)
            ? previous
            : '';
        return;
    }
    const best = bestRankedOption(options, words);
    select.value = best
        ? best.value
        : '';
}

// The full Add Feature list, kept so the search box can rebuild the select with only the matches.
export function PopulateAddFeatureDropdown()
{
    const statusIds = Object.keys(state.scoring.statuses || {}).sort();
    const keywordIds = Object.keys(state.scoring.keywords || {}).sort();
    StudioUi.addFeatureGroups = {
        [StudioText(AddFeatureText.effectsGroup)]: EffectOptions(),
        [StudioText(AddFeatureText.statusesGroup)]: statusIds.map(statusOption),
        [StudioText(AddFeatureText.keywordsGroup)]: keywordIds.map(keywordOption),
        [StudioText(AddFeatureText.tagsGroup)]: TagOptions(),
    };
    RenderAddFeatureOptions();
    StudioUi.rebuildQuickChips?.();
}

// Rebuild the select from the search box: each search word must appear in the option's text.
// A search with matches picks the first, so its description shows and Add (or Enter) adds it.
export function RenderAddFeatureOptions({ pickBest = false } = {})
{
    const select = document.getElementById(ADD_FEATURE_SELECT_ID);
    const search = document.getElementById(ADD_FEATURE_SEARCH_ID);
    const words = (search?.value || '').toLowerCase().split(SEARCH_WORD_BREAK).filter(Boolean);
    const previous = select.value;
    select.innerHTML = '';
    const placeholder = document.createElement(OPTION_TAG);
    placeholder.value = '';
    select.appendChild(placeholder);
    const { total, matched } = appendMatchingGroups(select, words);
    placeholder.textContent = placeholderText(words, matched);
    if (search)
    {
        search.placeholder = StudioText(AddFeatureText.searchPlaceholder, { total });
    }
    pickSearchOption(
        select,
        words,
        previous,
        pickBest,
    );
}
