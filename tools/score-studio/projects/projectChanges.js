// Builds a ChangeList-compatible diff comparing the open project workspace against game files.
import config from './projectChanges.json' with { type: 'json' };
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { StudioCardChanges } from '../packCardChanges.js';
import { StableJson } from '../studioSaveFiles.js';

const {
    ellipsis,
    fields,
    markers,
    maxValueLength,
    paths,
    states,
    text,
} = config;

function shortValue(value)
{
    if (value === undefined)
    {
        return markers.empty;
    }
    const raw = typeof value === 'string'
        ? value
        : JSON.stringify(value);
    if (raw.length <= maxValueLength)
    {
        return raw;
    }
    return `${raw.slice(0, maxValueLength - 1)}${ellipsis}`;
}

function makeRow(
    entry,
    field,
    before,
    after,
)
{
    const beforeText = shortValue(before);
    const afterText = shortValue(after);
    return {
        entry,
        field,
        before: beforeText,
        after: afterText,
        line: FillTemplate(text.lineTemplate, {
            entry,
            field,
            before: beforeText,
            after: afterText,
        }),
    };
}

function singleCardDiffRows(
    change,
    base,
    label,
)
{
    if (!base)
    {
        return [
            makeRow(
                label,
                fields.card,
                markers.empty,
                markers.added,
            ),
        ];
    }
    const setRows = Object.entries(change.set).map(([key, value]) => makeRow(
        label,
        key,
        base[key],
        value,
    ));
    const unsetRows = change.unset.map(key => makeRow(
        label,
        key,
        base[key],
        markers.removed,
    ));
    return [
        ...setRows,
        ...unsetRows,
    ];
}

function cardDiffRows(
    cards,
    gameCardOf,
    removedCardIds,
)
{
    const rows = [];
    const changes = StudioCardChanges(cards || [], gameCardOf);
    for (const change of changes)
    {
        const base = gameCardOf(change.id);
        const card = (cards || []).find(item => item.id === change.id);
        rows.push(...singleCardDiffRows(
            change,
            base,
            card?.name || change.id,
        ));
    }
    for (const removedId of removedCardIds || [])
    {
        const base = gameCardOf(removedId);
        rows.push(makeRow(
            base?.name || removedId,
            fields.card,
            markers.edited,
            markers.removed,
        ));
    }
    return rows;
}

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function deckListOf(source)
{
    if (Array.isArray(source))
    {
        return source;
    }
    return Array.isArray(source?.decks)
        ? source.decks
        : [];
}

function deckEntryDiffRow(id, deck, prev)
{
    if (!prev)
    {
        return makeRow(
            deck.name || id,
            fields.deck,
            markers.empty,
            markers.added,
        );
    }
    if (StableJson(deck) === StableJson(prev))
    {
        return null;
    }
    return makeRow(
        deck.name || id,
        fields.deck,
        prev.cardIds?.length ?? 0,
        deck.cardIds?.length ?? 0,
    );
}

function deckDiffRows(customDecks, shippedDecks)
{
    const rows = [];
    const beforeById = new Map(deckListOf(shippedDecks).map(deck => [deck.id, deck]));
    const afterById = new Map(deckListOf(customDecks).map(deck => [deck.id, deck]));
    for (const [id, deck] of afterById)
    {
        const row = deckEntryDiffRow(id, deck, beforeById.get(id));
        if (row)
        {
            rows.push(row);
        }
    }
    for (const [id, prev] of beforeById)
    {
        if (!afterById.has(id))
        {
            rows.push(makeRow(
                prev.name || id,
                fields.deck,
                prev.cardIds?.length ?? 0,
                markers.removed,
            ));
        }
    }
    return rows;
}

function scoringSectionDiffRows(section, before, after)
{
    if (!isPlainObject(before) || !isPlainObject(after))
    {
        return [
            makeRow(
                section,
                fields.value,
                before,
                after,
            ),
        ];
    }
    const rows = [];
    const keys = new Set([
        ...Object.keys(before),
        ...Object.keys(after),
    ]);
    for (const key of keys)
    {
        if (StableJson(after[key]) !== StableJson(before[key]))
        {
            rows.push(makeRow(
                section,
                key,
                before[key],
                after[key],
            ));
        }
    }
    return rows;
}

function scoringDiffRows(scoring, repoScoring)
{
    if (!scoring || !repoScoring || StableJson(scoring) === StableJson(repoScoring))
    {
        return [];
    }
    const rows = [];
    const sections = new Set([
        ...Object.keys(repoScoring),
        ...Object.keys(scoring),
    ]);
    for (const section of sections)
    {
        if (StableJson(scoring[section]) !== StableJson(repoScoring[section]))
        {
            rows.push(...scoringSectionDiffRows(
                section,
                repoScoring[section],
                scoring[section],
            ));
        }
    }
    return rows;
}

function gameRulesDiffFiles(gameContent, gameContentBases)
{
    const files = [];
    for (const [path, textNow] of Object.entries(gameContent || {}))
    {
        const base = gameContentBases?.[path];
        if (textNow === base)
        {
            continue;
        }
        const beforeMarker = base
            ? markers.edited
            : markers.empty;
        files.push({
            path,
            state: states.changed,
            rows: [
                makeRow(
                    path,
                    fields.file,
                    beforeMarker,
                    markers.edited,
                ),
            ],
        });
    }
    return files;
}

function pushFileGroup(
    files,
    path,
    rows,
)
{
    if (rows.length)
    {
        files.push({
            path,
            state: states.changed,
            rows,
        });
    }
}

/** Returns `{ files }` in ChangeList format comparing the open workspace against game files. */
export function BuildProjectGameChanges({
    cards,
    gameCardOf,
    removedCardIds,
    customDecks,
    shippedDecks,
    scoring,
    repoScoring,
    gameContent,
    gameContentBases,
})
{
    const files = [];
    pushFileGroup(
        files,
        paths.cards,
        cardDiffRows(cards, gameCardOf, removedCardIds),
    );
    pushFileGroup(
        files,
        paths.decks,
        deckDiffRows(customDecks, shippedDecks),
    );
    pushFileGroup(
        files,
        paths.scoring,
        scoringDiffRows(scoring, repoScoring),
    );
    files.push(...gameRulesDiffFiles(gameContent, gameContentBases));
    return { files };
}
