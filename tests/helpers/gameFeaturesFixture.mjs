// Shared reads for the game features tests: Score Studio's section ids and the real game file.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gameFeatures } from '../../src/content/generated/gameFeatures.js';
import { NormalizeRegistry } from '../../engine/core/features/featureState.js';
import { ResolveIncludes } from '../../tools/score-studio/contentEditor/jsonIncludes.js';

const EDITOR_FOLDER = new URL('../../tools/score-studio/contentEditor/', import.meta.url);
const EDITOR_FILE = 'contentEditor.json';
const TEXT_ENCODING = 'utf8';

export const SECTION_IDS_PATH = `${fileURLToPath(EDITOR_FOLDER)}${EDITOR_FILE}`;
export const GAME_FILE_URL = new URL('../../games/ashenspire/game.json', import.meta.url);

function loadEditorJson(path)
{
    return JSON.parse(readFileSync(new URL(path, EDITOR_FOLDER), TEXT_ENCODING));
}

/** The ids of every Game rules section Score Studio lists. */
export function sectionIds()
{
    const config = ResolveIncludes(loadEditorJson(EDITOR_FILE), loadEditorJson);

    return config.sections.map((section) =>
    {
        return section.id;
    });
}

/** The real game file, parsed. */
export function realGame()
{
    return JSON.parse(readFileSync(GAME_FILE_URL, TEXT_ENCODING));
}

/** The raw registry the build compiled, as validation and Studio receive it. */
export const RAW_REGISTRY = gameFeatures;

/** The normalized registry every function of engine/core/features takes. */
export const REGISTRY = NormalizeRegistry(gameFeatures);
