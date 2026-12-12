// The inspector's Add Feature list: every effect, status, keyword and tag a card can take.
// The search box narrows it and picks the best match while typing.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import listConfig from './addFeatureList.json' with { type: 'json' };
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
import {
    CountText,
    TextGroup,
} from './kit/text.js';
import {
    APPLY_STATUS_OP,
    FeatureKind,
    FeatureValue,
    StripFeaturePrefix,
} from './kit/features.js';
import { FillGroupedSelect } from './kit/optionList.js';
import {
    BarrierPoisePerStack,
    KeywordDisplayName,
    StatusLabel,
} from './statusLabels.js';
import { ShippedStanceTags, StanceTagEntries } from './stanceTags.js';
import {
    ActiveTagLabel,
    IsCombatOpActiveInStudio,
    IsKeywordActiveInStudio,
    IsStatusActiveInStudio,
    IsTagActiveInStudio,
} from './activeTags.js';

const ADD_FEATURE_SELECT_ID = DomIds.addFeatureSelect;
const ADD_FEATURE_SEARCH_ID = editTable.featureFieldIds.addSearch;
const SEARCH_WORD_BREAK = /\s+/;
const SCORING_NOTE_PREFIX = listConfig.scoringNotePrefix;
const GAIN_BARRIER_OP = listConfig.gainBarrierOp;
const GROUP_OPTION_SELECTOR = listConfig.groupOptionSelector;
const addFeatureText = TextGroup(listConfig.textGroups.addFeature);
const weightsGroupText = TextGroup(listConfig.textGroups.weightsGroups);
const withKeyText = TextGroup(listConfig.textGroups.rowLabels);
// Tags listed even without a weight of their own, by exact key or by prefix.
const AddFeatureTags = editTable.addFeatureTags;
const VALID_COMBAT_OPS = new Set(COMBAT_OPCODES.filter(op => op !== APPLY_STATUS_OP));

function effectLabel(op)
{
    const ownKey = `${listConfig.textGroups.effects}${listConfig.keySeparator}${op}`;
    const tokens = op === GAIN_BARRIER_OP
        ? { poisePerStack: BarrierPoisePerStack() }
        : undefined;
    const ownLabel = StudioText(ownKey, tokens);
    return ownLabel !== ownKey
        ? ownLabel
        : Capitalise(op);
}

function effectOption(op)
{
    return [
        FeatureValue(FeatureKind.effect, op),
        effectLabel(op),
    ];
}

// Effect ids ordered by scoring.effects first, then remaining opcodes (except applyStatus).
export function EffectOptions()
{
    const seen = new Set();
    const ordered = [];
    for (const id of Object.keys(state.scoring?.effects || {}))
    {
        if (
            id[0] !== SCORING_NOTE_PREFIX
            && VALID_COMBAT_OPS.has(id)
            && IsCombatOpActiveInStudio(id)
            && !seen.has(id)
        )
        {
            seen.add(id);
            ordered.push(id);
        }
    }
    for (const op of VALID_COMBAT_OPS)
    {
        if (IsCombatOpActiveInStudio(op) && !seen.has(op))
        {
            seen.add(op);
            ordered.push(op);
        }
    }
    return ordered.map(effectOption);
}

function statusOption(id)
{
    return [
        FeatureValue(FeatureKind.status, id),
        addFeatureText.statusOption({ id: StatusLabel(id) }),
    ];
}

function keywordOption(id)
{
    return [
        FeatureValue(FeatureKind.keyword, id),
        addFeatureText.keywordOption({ id: KeywordDisplayName(id) }),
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
    for (const stanceRow of StanceTagEntries())
    {
        if (stanceRow.enabled && stanceRow.tag && !byId.has(stanceRow.tag))
        {
            byId.set(stanceRow.tag, stanceRow.tag);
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

// A stance tag shows the stance list's words; a stance the list turns off or deletes is hidden.
function stanceTagOptions(options)
{
    const stances = new Map(StanceTagEntries().map(row => [
        row.tag,
        row,
    ]));
    const shippedStances = ShippedStanceTags();
    return options
        .filter(([value]) =>
        {
            const tag = StripFeaturePrefix(value, FeatureKind.tag);
            const entry = stances.get(tag);
            if (entry)
            {
                return entry.enabled !== false;
            }
            return !shippedStances.has(tag);
        })
        .map(([value, text]) => [
            value,
            stances.get(StripFeaturePrefix(value, FeatureKind.tag))?.label ?? text,
        ]);
}

// The tag options never depend on the card's type: every card may carry any active listed tag.
export function TagOptions()
{
    const scoringTags = state.scoring.tags || {};
    const options = allTagEntries(scoringTags)
        .filter(([key]) => IsTagActiveInStudio(key))
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([key, label]) => [
            FeatureValue(FeatureKind.tag, key),
            withKeyText.withKey({
                name: ActiveTagLabel(key, label),
                key,
            }),
        ]);
    return stanceTagOptions(options);
}

// The values of the tags, keywords and statuses the selected card already has.
function valuesOnCard()
{
    const card = state.cards.find(candidate => candidate.id === state.selectedCardId);
    const statuses = (card?.effects || [])
        .filter(effect => effect.op === APPLY_STATUS_OP)
        .map(effect => FeatureValue(FeatureKind.status, effect.status));
    return new Set([
        ...(card?.tags || []).map(tag => FeatureValue(FeatureKind.tag, tag)),
        ...(card?.keywords || []).map(keyword => FeatureValue(FeatureKind.keyword, keyword)),
        ...statuses,
    ]);
}

function decoratedOptions(options, onCard)
{
    return options.map(([value, text]) => [
        value,
        onCard.has(value)
            ? `${AddFeatureTags.checkedMark}${text}`
            : text,
    ]);
}

function placeholderText(words, matched)
{
    if (!words.length)
    {
        return addFeatureText.prompt();
    }
    if (!matched)
    {
        return addFeatureText.noMatch();
    }
    return CountText(
        {
            one: addFeatureText.matchOne,
            many: addFeatureText.matchMany,
        },
        matched,
    );
}

// Collects matching groups and totals so one FillGroupedSelect call renders the select.
function matchingGroups(words)
{
    const onCard = valuesOnCard();
    const groups = [];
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
        groups.push({
            label,
            options: decoratedOptions(hits, onCard),
        });
    }
    return {
        groups,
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

// The applied keywords plus any staged ones, so a keyword just made is offered before Apply.
function shownKeywordIds()
{
    const applied = Object.keys(state.scoring.keywords || {});
    const staged = Object.keys(state.pendingScoring?.keywords || {});
    return [...new Set([...applied, ...staged])];
}

// The full Add Feature list, kept so the search box can rebuild the select with only the matches.
export function PopulateAddFeatureDropdown()
{
    const statusIds = Object.keys(state.scoring.statuses || {})
        .filter(IsStatusActiveInStudio)
        .sort();
    const keywordIds = shownKeywordIds()
        .filter(IsKeywordActiveInStudio)
        .sort();
    StudioUi.addFeatureGroups = {
        [weightsGroupText.effects()]: EffectOptions(),
        [weightsGroupText.statuses()]: statusIds.map(statusOption),
        [weightsGroupText.keywords()]: keywordIds.map(keywordOption),
        [weightsGroupText.tags()]: TagOptions(),
    };
    RenderAddFeatureOptions();
    StudioUi.rebuildQuickChips?.();
}

// Rebuild the select from the search box: each search word must appear in the option's text.
// A search with matches picks the first, so its description shows and Add (or Enter) adds it.
export function RenderAddFeatureOptions({ pickBest = listConfig.defaultPickBest } = {})
{
    const select = document.getElementById(ADD_FEATURE_SELECT_ID);
    const search = document.getElementById(ADD_FEATURE_SEARCH_ID);
    const words = (search?.value || '').toLowerCase().split(SEARCH_WORD_BREAK).filter(Boolean);
    const previous = select.value;
    const {
        groups,
        total,
        matched,
    } = matchingGroups(words);
    FillGroupedSelect(
        select,
        groups,
        {
            placeholder: [
                '',
                placeholderText(words, matched),
            ],
        },
    );
    if (search)
    {
        search.placeholder = addFeatureText.searchPlaceholder({ total });
    }
    pickSearchOption(
        select,
        words,
        previous,
        pickBest,
    );
}
