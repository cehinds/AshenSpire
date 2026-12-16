import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { artPath } from './art-source.mjs';

import settings from './score-sprite-files.json' with { type: 'json' };
const FRAME = /^assets-display\/heroes\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/;

/** Limit pre-intake files to the Score hero frame directory. */
export function IsLocalScoreSprite(root, id)
{
    return FRAME.test(id) && existsSync(resolve(root, id));
}

/** Use the pinned release after the art intake removes staged frames. */
export function ScoreSpritePath(root, id, opts = {})
{
    return IsLocalScoreSprite(root, id) ? resolve(root, id) : artPath(id, { ...opts, root });
}

/**
 * Collect Score Studio frames for the common pack and offline build.
 * Existing catalog references continue to use the pinned art release.
 */
export function ScoreSpriteFiles(root)
{
    const table = resolve(root, settings.table);
    const files = new Set();
    if (!existsSync(table))
    {
        return files;
    }
    const { classes, actors } = JSON.parse(readFileSync(table, settings.encoding));
    for (const rig of [...Object.values(classes ?? {}), ...Object.values(actors ?? {})])
    {
        for (const group of Object.values(rig.groups ?? {}))
        {
            for (const { file, quietFile } of group.frames ?? [])
            {
                if (FRAME.test(file))
                {
                    files.add(file);
                }
                if (FRAME.test(quietFile))
                {
                    files.add(quietFile);
                }
            }
        }
    }
    return files;
}
