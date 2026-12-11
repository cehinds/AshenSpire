// Shared reads for the game features tests: the words fixture, Score Studio's section ids and the
// real game file. Paths in the words fixture are relative to this folder.
import { readFileSync } from 'node:fs';
import { gameFeatures } from '../../src/content/generated/gameFeatures.js';
import { NormalizeRegistry } from '../../engine/core/features/featureState.js';
import { ResolveIncludes } from '../../tools/score-studio/contentEditor/jsonIncludes.js';
import words from '../fixtures/game-features/words.json' with { type: 'json' };

/** Names, paths and expected values every game features test reads. */
export const WORDS = words;

/** A file or folder URL from a path relative to this folder. */
export function FileUrl(path)
{
    return new URL(path, import.meta.url);
}

/** A text file's content from a path relative to this folder. */
export function ReadText(path)
{
    return readFileSync(new URL(path, import.meta.url), words.encoding);
}

/** A JSON file's value from a path relative to this folder. */
export function ReadJson(path)
{
    return JSON.parse(readFileSync(new URL(path, import.meta.url), words.encoding));
}

function loadEditorJson(path)
{
    return JSON.parse(readFileSync(
        new URL(words.paths.editorFolder + path, import.meta.url),
        words.encoding,
    ));
}

/** The ids of every Game rules section Score Studio lists. */
export function sectionIds()
{
    const config = ResolveIncludes(loadEditorJson(words.paths.editorFile), loadEditorJson);

    return config.sections.map((section) =>
    {
        return section.id;
    });
}

/** The real game file, parsed. */
export function realGame()
{
    return ReadJson(words.paths.game);
}

/** The raw registry the build compiled, as validation and Studio receive it. */
export const RAW_REGISTRY = gameFeatures;

/** The normalized registry every function of engine/core/features takes. */
export const REGISTRY = NormalizeRegistry(gameFeatures);
