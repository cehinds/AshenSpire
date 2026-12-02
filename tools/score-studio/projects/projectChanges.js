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

function deckDiffRows(customDecks, shippedDecks)
{
    const rows = [];
    const beforeList = Array.isArray(shippedDecks)
        ? shippedDecks
        : shippedDecks?.decks || [];
    const afterList = Array.isArray(customDecks)
        ? customDecks
        : [];
    const beforeById = new Map(beforeList.map(deck => [deck.id, deck]));
    const afterById = new Map(afterList.map(deck => [deck.id, deck]));
    for (const [id, deck] of afterById)
    {
        const prev = beforeById.get(id);
        if (!prev)
        {
            rows.push(makeRow(
                deck.name || id,
                fields.deck,
                markers.empty,
                markers.added,
            ));
            continue;
        }
        if (StableJson(deck) !== StableJson(prev))
        {
            rows.push(makeRow(
                deck.name || id,
                fields.deck,
                prev.cardIds?.length ?? 0,
                deck.cardIds?.length ?? 0,
            ));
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
        if (StableJson(scoring[section]) === StableJson(repoScoring[section]))
        {
            continue;
        }
        const beforeObj = repoScoring[section] || {};
        const afterObj = scoring[section] || {};
        const keys = new Set([
            ...Object.keys(beforeObj),
            ...Object.keys(afterObj),
        ]);
        for (const key of keys)
        {
            if (StableJson(afterObj[key]) !== StableJson(beforeObj[key]))
            {
                rows.push(makeRow(
                    section,
                    key,
                    beforeObj[key],
                    afterObj[key],
                ));
            }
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
        files.push({
            path,
            state: states.modified,
            rows: [
                makeRow(
                    path,
                    fields.file,
                    base ? markers.edited : markers.empty,
                    markers.edited,
                ),
            ],
        });
    }
    return files;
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
    const cardRows = cardDiffRows(
        cards,
        gameCardOf,
        removedCardIds,
    );
    if (cardRows.length)
    {
        files.push({
            path: paths.cards,
            state: states.modified,
            rows: cardRows,
        });
    }
    const deckRows = deckDiffRows(customDecks, shippedDecks);
    if (deckRows.length)
    {
        files.push({
            path: paths.decks,
            state: states.modified,
            rows: deckRows,
        });
    }
    const scoringRows = scoringDiffRows(scoring, repoScoring);
    if (scoringRows.length)
    {
        files.push({
            path: paths.scoring,
            state: states.modified,
            rows: scoringRows,
        });
    }
    files.push(...gameRulesDiffFiles(gameContent, gameContentBases));
    return { files };
}
