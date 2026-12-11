// A lazy, cached index of every Game rules section's text, so one search finds a rule by any word.
import searchConfig from './rulesSearchIndex.json' with { type: 'json' };
import wordingConfig from './wording.json' with { type: 'json' };
import boxConfig from './sectionSearchBox.json' with { type: 'json' };
import { LoadEntries } from './contentEntries.js';
import { WordingTable } from './wordingModel.js';
import {
    Normalized,
    ScoreMatch,
    TextPreview,
    StringLeavesText,
    WordingRowText,
} from './searchScoring.js';

const { scores, numbers } = boxConfig;
const { skipKinds, wordingKind, maxResults, minQueryLength, text: words } = searchConfig;

function sectionRow(section, fields)
{
    return {
        sectionId: section.id,
        sectionLabel: section.label || section.id,
        ...fields,
    };
}

async function wordingRows(section, store)
{
    const table = new WordingTable(await store.Load(section.file), wordingConfig);
    return table.Ids().map((id) => sectionRow(section, {
        key: id,
        label: id,
        text: WordingRowText(table, id),
    }));
}

async function entryRows(
    section,
    fieldSets,
    store,
)
{
    const entries = await LoadEntries(section, fieldSets, store);
    return entries.map((entry) => sectionRow(section, {
        key: entry.key,
        label: entry.Label?.() || entry.key,
        text: StringLeavesText(entry.Read()),
    }));
}

function rowMeta(row, query)
{
    const fallbackKey = row.key !== row.label ? row.key : '';
    const detail = TextPreview(row.text, query) || fallbackKey;
    return [row.sectionLabel, detail]
        .filter(Boolean)
        .join(words.metaSeparator);
}

/**
 * Ranks index rows for a query, skipping one section and capping the count.
 * Pure, so tests can run it on plain arrays.
 */
export function RankRows(
    rows,
    rawQuery,
    { excludeSectionId = '' } = {},
)
{
    const query = Normalized(rawQuery);
    if (query.length < minQueryLength)
    {
        return [];
    }
    return rows
        .filter((row) => row.sectionId !== excludeSectionId)
        .map((row, index) => ({
            row,
            index,
            score: ScoreMatch(row.label, row.key, query, row.text),
        }))
        .filter((ranked) => ranked.score !== scores.none)
        .sort((first, second) => (first.score - second.score) || (first.index - second.index))
        .slice(numbers.zero, maxResults)
        .map(({ row }) => ({
            sectionId: row.sectionId,
            sectionLabel: row.sectionLabel,
            key: row.key,
            label: row.label,
            meta: rowMeta(row, query),
        }));
}

export class RulesSearchIndex
{
    constructor({
        sections,
        fieldSets,
        store,
    })
    {
        this.sections = sections;
        this.fieldSets = fieldSets;
        this.store = store;
        this.rows = [];
        this.building = null;
        this.hiddenIds = new Set();
    }

    /** Leaves these section ids out of the search (a switched-off feature owns them). */
    SetHidden(sectionIds)
    {
        this.hiddenIds = new Set(sectionIds);
        this.Invalidate();
    }

    /** Loads every section once; later calls share the same promise until Invalidate. */
    Build()
    {
        if (!this.building)
        {
            const building = this.Collect().then((rows) =>
            {
                if (this.building === building)
                {
                    this.rows = rows;
                }
            });
            this.building = building;
        }
        return this.building;
    }

    async Collect()
    {
        const searchable = this.sections.filter((section) =>
        {
            return section.id
                && !skipKinds.includes(section.kind)
                && !this.hiddenIds.has(section.id);
        });
        const perSection = await Promise.all(searchable.map((section) => this.SafeRows(section)));
        return perSection.flat();
    }

    async SafeRows(section)
    {
        try
        {
            return section.kind === wordingKind
                ? await wordingRows(section, this.store)
                : await entryRows(section, this.fieldSets, this.store);
        }
        catch
        {
            return [];
        }
    }

    Search(query, options)
    {
        return RankRows(this.rows, query, options);
    }

    /** Drops the cache so the next search sees the latest edits. */
    Invalidate()
    {
        this.rows = [];
        this.building = null;
    }
}
