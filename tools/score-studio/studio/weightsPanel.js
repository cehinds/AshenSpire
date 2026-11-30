// The Weights tab: every weight group's rows, the Naming group, the gaps line and toolbar count.
// Edits are staged until Apply.
import { state, StudioUi } from './studioState.js';
import { EscapeHtml } from './studioCore.js';
import { DescribeFeature, WireInfoButtons } from './featureText.js';
import { ComputeShiftCount } from './cardGallery.js';
import { BuildWeightGroups } from './weightRows.js';
import {
    StagedScoring,
    UpdateWeightsToolbar,
    WithScoring,
} from './weightStaging.js';
import { BuildWeightRow } from './weightRow.js';
import { RenderNamingLimitGroup } from './namingLimitGroup.js';
import { RememberSection } from './sections.js';
import { StudioText } from '../studioText.js';

const SEARCH_ID = 'weights-search';
const GROUP_FILTER_ID = 'weights-group-filter';
const CONTAINER_ID = 'weights-container';
const DESCRIPTION_GAPS_ID = 'weights-desc-gaps';
const ALL_GROUPS = 'all';
const NAMING_GROUP = 'naming';
const WEIGHTS_VIEW = 'weights';
const ROW_SELECTOR = '.weight-row';
const SCORING_NOTE_PREFIX = '$';
const INPUT_EVENT = 'input';
const CHANGE_EVENT = 'change';
const SECTION_PREFIX = 'weights-';
const SECTION_HEAD_CLASS = 'section-head';
const TAG_FEATURE = 'tag';
const GROUP_CARD_ELEMENT = 'details';
const GROUP_CARD_CLASS = 'weight-group-card studio-section';
const GapsText = Object.freeze({
    one: 'weightsTab.descriptionGaps.one',
    many: 'weightsTab.descriptionGaps.many',
    none: 'weightsTab.descriptionGaps.none',
});

// How many scoring tags have no description from the game or the scoring table.
function renderDescriptionGaps()
{
    const gaps = document.getElementById(DESCRIPTION_GAPS_ID);
    if (!gaps)
    {
        return;
    }
    const missing = Object.keys(state.scoring.tags || {})
        .filter((key) =>
            key[0] !== SCORING_NOTE_PREFIX && DescribeFeature(TAG_FEATURE, key).missing
        )
        .length;
    if (!missing)
    {
        gaps.textContent = StudioText(GapsText.none);
        return;
    }
    const key = missing === 1
        ? GapsText.one
        : GapsText.many;
    gaps.textContent = StudioText(key, { count: missing });
}

function renderWeightGroupCard(
    group,
    rows,
    appliedGroups,
)
{
    const card = document.createElement(GROUP_CARD_ELEMENT);
    card.className = GROUP_CARD_CLASS;
    card.dataset.section = `${SECTION_PREFIX}${group.key}`;
    card.open = true;
    const title = EscapeHtml(group.title);
    card.innerHTML = `<summary class="${SECTION_HEAD_CLASS}"><h3>${title}</h3></summary>`;
    RememberSection(card);
    WireInfoButtons(card, ROW_SELECTOR);
    for (const row of rows)
    {
        card.appendChild(BuildWeightRow(
            group,
            row,
            appliedGroups,
        ));
    }
    return card;
}

function matchesQuery(
    group,
    entry,
    query,
)
{
    return !query || `${group.title} ${entry.id} ${entry.label}`.toLowerCase().includes(query);
}

// One card per weight group the filter and search leave any rows in.
function renderGroupCards(
    container,
    query,
    groupFilter,
)
{
    const { appliedGroups, groups } = WeightGroupsShown();
    for (const group of groups)
    {
        if (groupFilter !== ALL_GROUPS && group.key !== groupFilter)
        {
            continue;
        }
        const rows = group.entries.filter((entry) =>
            matchesQuery(
                group,
                entry,
                query,
            )
        );
        if (rows.length)
        {
            container.appendChild(renderWeightGroupCard(
                group,
                rows,
                appliedGroups,
            ));
        }
    }
}

// The groups as applied (to mark pending rows) and as Apply would make them (what rows show).
export function WeightGroupsShown()
{
    const appliedGroups = BuildWeightGroups();
    const staged = StagedScoring();
    const groups = staged
        ? WithScoring(staged, BuildWeightGroups)
        : appliedGroups;
    return {
        appliedGroups,
        groups,
    };
}

// Rows show the staged weights; a row unlike the applied config is marked pending.
// `shifts: false` skips rescoring every card for the summary.
export function RenderWeights({ shifts = true } = {})
{
    const query = document.getElementById(SEARCH_ID).value.trim().toLowerCase();
    const groupFilter = document.getElementById(GROUP_FILTER_ID).value;
    const container = document.getElementById(CONTAINER_ID);
    container.innerHTML = '';
    renderGroupCards(
        container,
        query,
        groupFilter,
    );
    if (groupFilter === ALL_GROUPS || groupFilter === NAMING_GROUP)
    {
        RenderNamingLimitGroup(container, query);
    }
    renderDescriptionGaps();
    UpdateWeightsToolbar();
    if (shifts)
    {
        ComputeShiftCount();
    }
    // The rows beside the card show the same staged values as this list.
    if (StudioUi.cardEditorDockUi?.getView?.() === WEIGHTS_VIEW)
    {
        StudioUi.cardEditorDockUi.refreshContextFields?.();
    }
}

// The Weights search box and group filter re-render the rows.
export function Wire()
{
    document.getElementById(SEARCH_ID).addEventListener(INPUT_EVENT, RenderWeights);
    document.getElementById(GROUP_FILTER_ID).addEventListener(CHANGE_EVENT, RenderWeights);
}
