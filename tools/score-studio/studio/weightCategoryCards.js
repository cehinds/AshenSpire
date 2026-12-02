// The Weights tab's category cards: which rows the filter and search leave, one card per
// category, and the category filter's options.
import viewConfig from './weightCategoryCards.json' with { type: 'json' };
import { BuildWeightRow } from './weightRow.js';
import { WeightKey } from './weightRows.js';
import { CategoryLabel, CategoryOf } from './weightSettings.js';
import { CurrentWeightSettings } from './weightSettingsState.js';
import { RememberSection } from './sections.js';
import { WireInfoButtons } from './featureText.js';
import { StudioText } from '../studioText.js';

const cardConfig = viewConfig.card;

export const AllWeightsFilter = viewConfig.allFilter;
export const NamingFilter = viewConfig.namingFilter;

function matchesQuery(
    group,
    entry,
    query,
)
{
    const text = [
        group.title,
        entry.id,
        entry.label,
    ].join(viewConfig.searchSeparator);
    return !query || text.toLowerCase().includes(query);
}

function shownByFilter(entry, categoryFilter)
{
    if (categoryFilter === AllWeightsFilter)
    {
        return true;
    }
    return entry.categoryId === categoryFilter;
}

function element(tag, className)
{
    const node = document.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    return node;
}

// The column titles once, on the heading line; CSS hides them while the group is folded.
function columnTitles()
{
    const titles = element(cardConfig.titlesElement, cardConfig.titlesClassName);
    for (const column of cardConfig.columns)
    {
        const cell = element(cardConfig.titleCellElement, column.className);
        cell.textContent = StudioText(column.textKey);
        titles.append(cell);
    }
    return titles;
}

function cardSummary(title)
{
    const summary = element(cardConfig.summaryElement, cardConfig.summaryClassName);
    const heading = element(cardConfig.headingElement);
    heading.textContent = title;
    summary.append(heading, columnTitles());
    return summary;
}

// The row's label keeps its own hover text and adds the category on a line of its own.
function addCategoryTitle(row, categoryLabel)
{
    const label = row.firstElementChild;
    const categoryLine = StudioText(viewConfig.rowTitleKey, { category: categoryLabel });
    label.title = [
        label.title,
        categoryLine,
    ].filter(Boolean).join(viewConfig.titleSeparator);
}

function renderCategoryCard(
    category,
    entries,
    appliedGroups,
)
{
    const card = element(cardConfig.element, cardConfig.className);
    card.dataset.section = cardConfig.sectionPrefix + category.id;
    card.open = true;
    card.append(cardSummary(category.label));
    RememberSection(card);
    WireInfoButtons(card, viewConfig.rowSelector);
    for (const entry of entries)
    {
        const row = BuildWeightRow(
            entry.group,
            entry.row,
            appliedGroups,
        );
        addCategoryTitle(row, category.label);
        card.appendChild(row);
    }
    return card;
}

function categoryOption(category)
{
    const option = element(viewConfig.optionElement);
    option.value = category.id;
    option.textContent = category.label;
    option.dataset[viewConfig.categoryOptionDataset] = category.id;
    return option;
}

/** Every weight row the filter and search leave: { group, row, key, groupKey, categoryId }. */
export function ShownWeightEntries(
    groups,
    query,
    categoryFilter,
)
{
    const settings = CurrentWeightSettings();
    const entries = [];
    for (const group of groups)
    {
        const rows = group.entries.filter((entry) =>
            matchesQuery(
                group,
                entry,
                query,
            )
        );
        for (const row of rows)
        {
            const key = WeightKey(group.key, row.id);
            entries.push({
                group,
                row,
                key,
                groupKey: group.key,
                categoryId: CategoryOf(
                    settings,
                    group.key,
                    key,
                ),
            });
        }
    }
    return entries.filter((entry) => shownByFilter(entry, categoryFilter));
}

/** One card per category, in the categories' order, holding its shown rows. */
export function RenderCategoryCards(
    container,
    entries,
    appliedGroups,
)
{
    for (const category of CurrentWeightSettings().categories)
    {
        const rows = entries.filter((entry) => entry.categoryId === category.id);
        if (rows.length)
        {
            container.appendChild(renderCategoryCard(
                category,
                rows,
                appliedGroups,
            ));
        }
    }
}

/** Rebuilds the filter's category options; a filter on a deleted category goes back to All. */
export function FillCategoryFilter(select)
{
    const chosen = select.value;
    select.querySelectorAll(viewConfig.categoryOptionSelector).forEach((option) => option.remove());
    const namingOption = select.querySelector(viewConfig.namingOptionSelector);
    const settings = CurrentWeightSettings();
    for (const category of settings.categories)
    {
        select.insertBefore(categoryOption(category), namingOption);
    }
    const stillThere = [...select.options].some((option) => option.value === chosen);
    select.value = stillThere
        ? chosen
        : AllWeightsFilter;
}

export function CategoryName(categoryId)
{
    return CategoryLabel(CurrentWeightSettings(), categoryId);
}
