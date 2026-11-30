// The inspector's Add Feature list: every effect, status, keyword and tag a card can take,
// narrowed by the search box, with the best match picked while typing.
import { state, StudioUi } from './studioState.js';
import { OwnLabel } from './studioCore.js';
import {
    FeatureTitleText,
    FeatureValueInfo,
} from './featureText.js';
import { DomIds } from './kit/studioConfig.js';

const ADD_FEATURE_SELECT_ID = DomIds.addFeatureSelect;
const ADD_FEATURE_SEARCH_ID = 'add-feature-search';
const ADD_FEATURE_PROMPT = '+ Add Feature...';
const NO_MATCH_TEXT = 'No match';
const SEARCH_WORD_BREAK = /\s+/;
const SCORING_NOTE_PREFIX = '$';
// The effects Add Feature offers, as [value, label] options.
const ADD_FEATURE_EFFECTS = Object.freeze([
    ['effect:damage', 'Damage'],
    ['effect:block', 'Block'],
    ['effect:gainBarrier', 'Gain Bonus Poise (+5 Poise/stack)'],
    ['effect:restorePoise', 'Restore Poise'],
    ['effect:poiseDamage', 'Poise Damage'],
    ['effect:draw', 'Draw Cards'],
    ['effect:heal', 'Heal HP'],
    ['effect:restoreStamina', 'Restore SP'],
    ['effect:restoreMana', 'Restore MP'],
    ['effect:applyReflect', 'Reflect'],
    ['effect:removeStatus', 'Cleanse Debuff'],
    ['effect:moveEngagement', 'Move Engagement'],
    ['effect:pullEnemy', 'Pull Enemy'],
]);
const AddFeatureStatusLabel = Object.freeze({
    barrier: 'Status: Bonus Poise (barrier)',
    ward: 'Status: Ward — Temp HP (ward)',
});
// Tags listed even without a weight of their own, by exact key or by prefix.
const ALWAYS_LISTED_TAG = 'bonusPoise';
const ALWAYS_LISTED_TAG_PREFIXES = Object.freeze([
    'school:',
    'maneuver:',
]);

function statusOption(id)
{
    return [
        `status:${id}`,
        OwnLabel(AddFeatureStatusLabel, id, `Status: ${id}`),
    ];
}

function listsTag([key, weight])
{
    if (key[0] === SCORING_NOTE_PREFIX || !weight)
    {
        return false;
    }
    const weighted = weight.weight || weight.multiplier || weight.pMultiplier;
    const alwaysListed = key === ALWAYS_LISTED_TAG
        || ALWAYS_LISTED_TAG_PREFIXES.some(prefix => key.startsWith(prefix));
    return Boolean(weighted || alwaysListed);
}

function weightedTagOptions()
{
    return Object.entries(state.scoring.tags || {})
        .filter(listsTag)
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([key, weight]) => [`tag:${key}`, `${weight.label || key} (${key})`]);
}

// The full Add Feature list, kept so the search box can rebuild the select with only the matches.
export function PopulateAddFeatureDropdown()
{
    const statusIds = Object.keys(state.scoring.statuses || {}).sort();
    const keywordIds = Object.keys(state.scoring.keywords || {}).sort();
    StudioUi.addFeatureGroups = {
        'Effects': ADD_FEATURE_EFFECTS.map(option => [...option]),
        'Statuses': statusIds.map(statusOption),
        'Keywords': keywordIds.map(id => [`kw:${id}`, `Keyword: ${id}`]),
        'Weighted Tags': weightedTagOptions(),
    };
    RenderAddFeatureOptions();
}

// Every word a search can match: the label, the id, and the feature's description and score text.
function addFeatureSearchText(value, label)
{
    return `${label} ${value} ${FeatureTitleText(FeatureValueInfo(value))}`.toLowerCase();
}

function namesEveryWord(words, value, text)
{
    const named = `${text} ${value}`.toLowerCase();
    return words.every(word => named.includes(word));
}

// Name or id matches list first, then matches found only in the description.
function matchingOptions(options, words)
{
    if (!words.length)
    {
        return options;
    }
    const named = ([value, text]) => namesEveryWord(words, value, text);
    return options
        .filter(([value, text]) =>
        {
            const haystack = addFeatureSearchText(value, text);
            return words.every(word => haystack.includes(word));
        })
        .sort((first, second) => Number(named(second)) - Number(named(first)));
}

function optionGroup(label, options)
{
    const group = document.createElement('optgroup');
    group.label = label;
    for (const [value, text] of options)
    {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = text;
        group.appendChild(option);
    }
    return group;
}

function placeholderText(words, matched)
{
    if (!words.length)
    {
        return ADD_FEATURE_PROMPT;
    }
    if (!matched)
    {
        return NO_MATCH_TEXT;
    }
    const plural = matched === 1
        ? ''
        : 'es';
    return `${matched} match${plural}`;
}

// Appends each group's matches; returns how many options exist and how many matched.
function appendMatchingGroups(select, words)
{
    let total = 0;
    let matched = 0;
    for (const [label, options] of Object.entries(StudioUi.addFeatureGroups))
    {
        total += options.length;
        const hits = matchingOptions(options, words);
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

// A new search picks its best match: the first name match in any group, else the first match.
function pickSearchOption(select, words, previous, pickBest)
{
    const options = [...select.querySelectorAll('optgroup option')];
    // A rebuild that is not a new search (a rescore, undo, import) keeps the pick while listed.
    if (!pickBest || !words.length)
    {
        select.value = options.some(option => option.value === previous)
            ? previous
            : '';
        return;
    }
    const best = options.find(option => namesEveryWord(words, option.value, option.textContent))
        || options[0];
    select.value = best
        ? best.value
        : '';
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
    const placeholder = document.createElement('option');
    placeholder.value = '';
    select.appendChild(placeholder);
    const { total, matched } = appendMatchingGroups(select, words);
    placeholder.textContent = placeholderText(words, matched);
    if (search)
    {
        search.placeholder = `Search ${total} features`;
    }
    pickSearchOption(select, words, previous, pickBest);
}
