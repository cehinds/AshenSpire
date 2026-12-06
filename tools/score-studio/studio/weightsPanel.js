// The Weights tab: one card per category of weight rows, the Naming group, the gaps line and
// toolbar count.
// Edits are staged until Apply.
import { state, StudioUi } from './studioState.js';
import { DescribeFeature } from './featureText.js';
import { ComputeShiftCount } from './cardGallery.js';
import { BuildWeightGroups } from './weightRows.js';
import {
    StagedScoring,
    UpdateWeightsToolbar,
    WithScoring,
} from './weightStaging.js';
import { RenderNamingLimitGroup } from './namingLimitGroup.js';
import { RenderNamingPoolsGroup } from './namingPoolsGroup.js';
import {
    AllWeightsFilter,
    FillCategoryFilter,
    NamingFilter,
    RenderCategoryCards,
    ShownWeightEntries,
} from './weightCategoryCards.js';
import { RefreshWeightBulkMenu } from './weightBulkMenu.js';
import { RenderAddWeightRow } from './weightUsageUi.js';
import { RenderTurnedOffWeights } from './turnedOffWeights.js';
import { StudioText } from '../studioText.js';
import { BindControls } from './kit/controlBinder.js';
import panelTable from './weightsPanel.json' with { type: 'json' };

const panelIds = panelTable.ids;
const WEIGHTS_VIEW = 'weights';
const SCORING_NOTE_PREFIX = '$';
const TAG_FEATURE = 'tag';
const GapsText = Object.freeze({
    one: 'weightsTab.descriptionGaps.one',
    many: 'weightsTab.descriptionGaps.many',
    none: 'weightsTab.descriptionGaps.none',
});

// How many scoring tags have no description from the game or the scoring table.
function renderDescriptionGaps()
{
    const gaps = document.getElementById(panelIds.descriptionGaps);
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

// One card per category the filter and search leave any rows in.
function renderCategoryCards(
    container,
    query,
    categoryFilter,
)
{
    const { appliedGroups, groups } = WeightGroupsShown();
    const entries = ShownWeightEntries(
        groups,
        query,
        categoryFilter,
    );
    RenderCategoryCards(
        container,
        entries,
        appliedGroups,
    );
    return {
        shownCount: entries.length,
        groups,
    };
}

function weightsFilterState()
{
    return {
        query: document.getElementById(panelIds.search).value.trim().toLowerCase(),
        categoryFilter: document.getElementById(panelIds.groupFilter).value,
    };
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

/** The weight rows the Weights tab shows now (category filter and search), for the bulk menu. */
export function CurrentShownWeightEntries()
{
    const { query, categoryFilter } = weightsFilterState();
    return ShownWeightEntries(
        WeightGroupsShown().groups,
        query,
        categoryFilter,
    );
}

// Rows show the staged weights; a row unlike the applied config is marked pending.
// `shifts: false` skips rescoring every card for the summary.
export function RenderWeights({ shifts = true } = {})
{
    FillCategoryFilter(document.getElementById(panelIds.groupFilter));
    const { query, categoryFilter } = weightsFilterState();
    const container = document.getElementById(panelIds.container);
    container.innerHTML = '';
    const { shownCount, groups } = renderCategoryCards(
        container,
        query,
        categoryFilter,
    );
    RefreshWeightBulkMenu(shownCount);
    if (categoryFilter === AllWeightsFilter || categoryFilter === NamingFilter)
    {
        RenderNamingLimitGroup(container, query);
        RenderNamingPoolsGroup(container, query);
    }
    if (categoryFilter === AllWeightsFilter)
    {
        RenderTurnedOffWeights(container, groups);
        RenderAddWeightRow(container);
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

// The Weights search box and category filter re-render the rows.
export function Wire()
{
    BindControls(
        panelTable.bindings,
        { render: RenderWeights },
        { ids: panelIds },
    );
}
