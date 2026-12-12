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
import { InactiveRowIds } from '../../../../engine/core/features/optionLists.js';
import { NormalizeRegistry } from '../../../../engine/core/features/featureState.js';

const registry = NormalizeRegistry(gameFeatures);
const noContent = () => ({});
let projectContent = noContent;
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
 * Tells the filter where the open project's game content lives, so this file needs no state.
 * @param {Function} source Returns the project's game content, path to text.
 */
export function UseProjectContent(source)
{
    projectContent = source;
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

function parsedFile(content, ending)
{
    const text = content?.[ContentPathEnding(content, ending)];

    return typeof text === config.textType
        ? parseGame(text)
        : null;
}

/**
 * Where a kind's on/off rows live, or null when the kind has no such list.
 * @param {string} kind One of the kinds in offFeatureFilter.json.
 * @returns {{file: string, rowsKey: string, flag: string} | null} The list's source.
 */
export function OptionListSource(kind)
{
    return config.lists[kind] ?? null;
}

// Rows a project's own file switches off with the kind's flag.
function switchedOffRowIds(kind, content)
{
    const source = OptionListSource(kind);
    if (!source)
    {
        return [];
    }

    const rows = parsedFile(content, source.file)?.[source.rowsKey];

    return InactiveRowIds(rows, source.flag);
}

// Rows the game itself retired; they are hidden in every project and no list offers them.
function retiredRowIds(kind)
{
    const retired = OptionListSource(kind)?.alwaysHidden;
    if (!retired)
    {
        return [];
    }

    return sourceRows(retired.source)
        .filter((row) => row[retired.modeKey] === retired.mode)
        .map((row) => row.id);
}

/**
 * The ids of one kind an off feature owns in the open project, which no list can switch back on.
 * @param {string} kind One of the kinds in offFeatureFilter.json.
 * @returns {Set<string>} The ids to hide.
 */
export function OpenProjectFeatureHidden(kind)
{
    const owned = HiddenIdsIn(kind, ProjectGame(projectContent()));

    return new Set([...owned, ...retiredRowIds(kind)]);
}

/**
 * The ids of one kind the open project hides: owned by an off feature, or switched off in a list.
 * @param {string} kind One of the kinds in offFeatureFilter.json.
 * @returns {Set<string>} The ids to hide.
 */
export function OpenProjectHidden(kind)
{
    const hidden = OpenProjectFeatureHidden(kind);

    return new Set([...hidden, ...switchedOffRowIds(kind, projectContent())]);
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
 * Whether the open project hides one Game rules field.
 * @param {string} sectionId The section the field belongs to.
 * @param {string} fieldPath The field's path.
 * @returns {boolean} True when the feature that owns the field is off.
 */
export function IsFieldHidden(sectionId, fieldPath)
{
    return HiddenFieldPaths(sectionId).includes(fieldPath);
}

/**
 * The entry keys of one Game rules list that the open project hides.
 * @param {string} sectionId The section the list belongs to.
 * @param {string} each The path of the group that holds the entries.
 * @param {object} container The group's rows as the editor holds them now, so an unsaved
 *   switch-off hides its row at once.
 * @returns {Set<string>} The keys to leave out, empty when the group names no kind.
 */
export function HiddenEntryKeys(sectionId, each, container)
{
    const group = config.entryGroups.find((candidate) =>
    {
        return candidate.section === sectionId && candidate.each === each;
    });
    if (!group)
    {
        return new Set();
    }

    const source = OptionListSource(group.kind);
    const switchedOff = source
        ? InactiveRowIds(container, source.flag)
        : [];

    return new Set([...OpenProjectFeatureHidden(group.kind), ...switchedOff]);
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

/**
 * The paths of one Game rules section's fields that the open project hides.
 * @param {string} sectionId The section the form belongs to.
 * @returns {string[]} The field paths.
 */
export function HiddenFieldPaths(sectionId)
{
    const prefix = `${sectionId}${config.fieldIdJoin}`;

    return [...OpenProjectHidden(config.kinds.fields)]
        .filter((fieldId) => fieldId.startsWith(prefix))
        .map((fieldId) => fieldId.slice(prefix.length));
}

/** The kind ids, so a surface names the kind from one place. */
export const OffFeatureKinds = Object.freeze(config.kinds);
