// What the open project's switched-off features hide in Score Studio. Every surface asks here
// with the kind of id it lists, so one rule covers the forms, pickers and rows. The data stays.
import config from './offFeatureFilter.json' with { type: 'json' };
import {
    VOCAB_KINDS,
    VocabEntries,
    derivedStatCatalog,
    gameFeatures,
} from '../../engineAdapter.js';
import { ContentPathEnding } from '../projectContentPaths.js';
import {
    HiddenOwnedIds,
    HiddenTaggedIds,
    WithoutHiddenIds,
} from '../../../../engine/core/features/featureOwnership.js';
import { NormalizeRegistry } from '../../../../engine/core/features/featureState.js';
import { state } from '../studioState.js';

const registry = NormalizeRegistry(gameFeatures);
const memo = {
    text: null,
    game: null,
};

function parseGame(text)
{
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return null;
    }
}

function wiredRows()
{
    return Object.entries(derivedStatCatalog.wired).map(([id, row]) =>
    {
        return {
            id,
            ...row,
        };
    });
}

function sourceRows(sourceName)
{
    const sources = {
        ruleActions: () => VocabEntries(VOCAB_KINDS.actions),
        derivedStatCatalog: wiredRows,
    };

    return sources[sourceName]();
}

function taggedRows(kind)
{
    return (config.tagSources[kind] ?? []).flatMap((tagSource) =>
    {
        return sourceRows(tagSource.source)
            .filter((row) =>
            {
                return row[tagSource.featureKey];
            })
            .map((row) =>
            {
                return {
                    id: row[tagSource.idKey],
                    feature: row[tagSource.featureKey],
                };
            });
    });
}

/**
 * The game file a project's content holds, parsed; null when the project never edited it.
 * @param {object} content The project's game content, path to text.
 * @returns {object | null} The game file.
 */
export function ProjectGame(content)
{
    const text = content?.[ContentPathEnding(content, config.gameFileEnding)];
    if (typeof text !== config.textType)
    {
        return null;
    }
    if (memo.text !== text)
    {
        memo.text = text;
        memo.game = parseGame(text);
    }

    return memo.game;
}

/**
 * The ids of one kind that a game file hides because the feature that owns them is off.
 * @param {string} kind One of the kinds in offFeatureFilter.json.
 * @param {object | null} game The game file; null means every feature is at its default.
 * @returns {Set<string>} The ids to hide.
 */
export function HiddenIdsIn(kind, game)
{
    const owned = HiddenOwnedIds(registry, game, kind);
    const tagged = HiddenTaggedIds(registry, game, taggedRows(kind));

    return new Set([...owned, ...tagged]);
}

/**
 * The ids of one kind the open project hides.
 * @param {string} kind One of the kinds in offFeatureFilter.json.
 * @returns {Set<string>} The ids to hide.
 */
export function OpenProjectHidden(kind)
{
    return HiddenIdsIn(kind, ProjectGame(state.gameContent));
}

/**
 * The items an option list or row list shows in the open project.
 * @param {Array} items The full list.
 * @param {string} kind The kind of id the list holds.
 * @param {Function} idOf Reads an item's id.
 * @returns {Array} The items whose feature is on.
 */
export function WithoutOffFeature(items, kind, idOf)
{
    return WithoutHiddenIds(items, OpenProjectHidden(kind), idOf);
}

/**
 * A surface's own skip list plus what the open project hides for the kind.
 * @param {string} kind The kind of id the list holds.
 * @param {string[]} configured The ids the surface already skips.
 * @returns {string[]} The ids to skip.
 */
export function SkippedWithOffFeature(kind, configured = [])
{
    return [...configured, ...OpenProjectHidden(kind)];
}

/** The id a form field answers to: its section and its path. */
export function FieldOwnerId(sectionId, fieldPath)
{
    return [sectionId, fieldPath].join(config.fieldIdJoin);
}

/** The kind ids, so a surface names the kind from one place. */
export const OffFeatureKinds = Object.freeze(config.kinds);
