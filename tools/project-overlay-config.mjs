// Reads the project overlay registry and expands its {gameRoot} and {game} tokens for a game.
// The registry is tools/score-studio/projects/overlay/overlay.json; this file holds no values.
import { join } from 'node:path';
import registry from './score-studio/projects/overlay/overlay.json' with { type: 'json' };
import startOptions
    from './score-studio/projects/startOptions/startOptions.json' with { type: 'json' };
import { ProjectMaxBytes } from './score-studio/projects/projectFormat.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import {
    GameIdFromArgs,
    GameRootPath,
} from './lib/gamePaths.mjs';

const {
    words,
    messages,
} = registry;

/** The registry as authored. */
export const OverlayRegistry = registry;

/** The words and tokens the overlay code uses. */
export const OverlayWords = words;

/** The largest request body the route accepts: the project file limit. */
export const OverlayBodyLimit = ProjectMaxBytes;

/** Each message name as its own value, so callers write MessageKeys.name, never a string. */
export const OverlayMessageKeys = Object.freeze(
    Object.fromEntries(Object.keys(messages).map((key) => [key, key])),
);

/**
 * A registry sentence with its {tokens} filled in.
 * @param {string} key The name in the registry's messages.
 * @param {object} values The tokens to fill.
 * @returns {string} The sentence.
 */
export function OverlayMessage(key, values = {})
{
    return FillTemplate(messages[key], values);
}

/**
 * An error whose message is a registry sentence.
 * @param {string} key The name in the registry's messages.
 * @param {object} values The tokens to fill.
 * @param {number} [status] The http status to answer with.
 * @returns {Error} The error.
 */
export function OverlayError(
    key,
    values = {},
    status = words.http.badRequest,
)
{
    const error = new Error(OverlayMessage(key, values));
    error.status = status;
    return error;
}

function tokenValues(gameId)
{
    return {
        [registryTokenName(words.gameRootToken)]: GameRootPath(gameId),
        [registryTokenName(words.gameToken)]: gameId,
    };
}

function registryTokenName(token)
{
    return token.slice(1, -1);
}

/**
 * Text with {gameRoot} and {game} replaced for a game.
 * @param {string} text The registry text.
 * @param {string} gameId The game's id.
 * @returns {string} The text.
 */
export function ExpandGameTokens(text, gameId)
{
    return FillTemplate(text, tokenValues(gameId));
}

function expandList(list, gameId)
{
    return list.map((entry) => ExpandGameTokens(entry, gameId));
}

function expandFileOf(entry, gameId)
{
    const expanded = {
        ...entry,
        file: ExpandGameTokens([entry.file].flat().join(OverlayWords.emptyText), gameId),
    };
    return entry.from
        ? {
            ...expanded,
            from: expandFileOf(entry.from, gameId),
        }
        : expanded;
}

function expandEmits(entry, gameId)
{
    return entry.emits
        ? {
            ...entry,
            emits: entry.emits.map((spec) => ({
                ...spec,
                ...(spec.unlessHeldIn
                    ? {
                        unlessHeldIn: [spec.unlessHeldIn].flat()
                            .map((file) => ExpandGameTokens(file, gameId)),
                    }
                    : {}),
            })),
        }
        : entry;
}

function expandRemovalKind(kind, gameId)
{
    return {
        ...kind,
        files: kind.files.map((file) => expandEmits({
            ...file,
            path: ExpandGameTokens(file.path, gameId),
        }, gameId)),
        removeFiles: (kind.removeFiles ?? []).map((pattern) => ExpandGameTokens(pattern, gameId)),
        references: (kind.references ?? []).map(
            (reference) => expandEmits(expandFileOf(reference, gameId), gameId),
        ),
        minimum: kind.minimum
            ? expandFileOf(kind.minimum, gameId)
            : null,
    };
}

function expandRemovals(removals, gameId)
{
    const { $note: ignoredNote, ...kinds } = removals;
    return Object.fromEntries(
        Object.entries(kinds).map(([kindName, kind]) => [
            kindName,
            expandRemovalKind(kind, gameId),
        ]),
    );
}

function expandPayloadRow(row, gameId)
{
    if (!row.targets)
    {
        return row;
    }
    return {
        ...row,
        targets: row.targets.map((target) => ({
            ...target,
            file: ExpandGameTokens(target.file, gameId),
        })),
    };
}

function expandStep(step, gameId)
{
    return {
        ...step,
        args: expandList(step.args, gameId),
        whenDrafted: expandList(step.whenDrafted ?? [], gameId),
    };
}

/**
 * The registry with its tokens expanded for a game.
 * @param {string} [gameId] The game's id; the default game when omitted.
 * @returns {object} The expanded registry.
 */
export function OverlayConfig(gameId = GameIdFromArgs([]))
{
    return {
        ...registry,
        gameId,
        shadowPrefixes: expandList(registry.shadowPrefixes.value, gameId),
        outputPrefixes: expandList(registry.outputPrefixes.value, gameId),
        servedPrefixes: expandList(registry.servedPrefixes.value, gameId),
        allowedDraftRoots: registry.allowedDraftRoots.value.map((root) => ({
            ...root,
            prefix: ExpandGameTokens(root.prefix, gameId),
        })),
        payload: registry.payload.value.map((row) => expandPayloadRow(row, gameId)),
        removals: expandRemovals(registry.removals, gameId),
        buildSteps: registry.buildSteps.value.map((step) => expandStep(step, gameId)),
    };
}

/**
 * The record kinds a project can drop, from the start options.
 * @returns {string[]} The kind names.
 */
export function RemovalRecordKinds()
{
    const recipes = Object.values(startOptions.clears);
    return [...new Set(recipes.map((recipe) => recipe.recordKind).filter(Boolean))];
}

/**
 * The folders of one project's overlay under a repository root.
 * @param {string} root The repository root.
 * @param {string} projectId The project id.
 * @returns {{ base: string, next: string, old: string, source: string, out: string }} Absolute.
 */
export function OverlayFolders(root, projectId)
{
    const { folders } = registry;
    const base = join(root, ...folders.root.split(words.pathSeparator), projectId);
    return {
        base,
        next: `${base}${folders.nextSuffix}`,
        old: `${base}${folders.oldSuffix}`,
        source: join(base, folders.source),
        out: join(base, folders.out),
    };
}

/**
 * The source and out folders inside a project's in-progress folder.
 * @param {{ next: string }} folders From OverlayFolders.
 * @returns {{ base: string, source: string, out: string }} Absolute.
 */
export function OverlayBuildFolders(folders)
{
    return {
        base: folders.next,
        source: join(folders.next, registry.folders.source),
        out: join(folders.next, registry.folders.out),
    };
}

/**
 * True when a repo-relative path is under a prefix the overlay copies.
 * @param {object} config The expanded registry.
 * @param {string} path A repo-relative path with forward slashes.
 * @returns {boolean} Whether the copy holds it.
 */
export function IsShadowedPath(config, path)
{
    return config.shadowPrefixes.some((prefix) => path.startsWith(prefix));
}
