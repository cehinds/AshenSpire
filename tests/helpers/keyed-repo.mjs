// Test helper: read or copy a repo path that is a plain file or a keyed setting (file.json#key).
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ReadKeyText } from '../../tools/score-studio/contentEditor/keyedPath.js';
import {
    ResolveSettingsTarget,
    SETTINGS_MAP_PATH,
    SchemaFileFor,
} from '../../tools/lib/gameSettings.mjs';
import CONFIG from './keyed-repo.json' with { type: 'json' };

/**
 * The text of a repo path: the file's text, or the pretty JSON text of a keyed path's value.
 * @param {string} root
 * @param {string} path
 * @returns {string}
 */
export function ReadRepoText(root, path)
{
    const target = ResolveSettingsTarget(path, root);
    const file = target
        ? target.file
        : path;
    const text = readFileSync(join(root, file), CONFIG.encoding);
    return target
        ? ReadKeyText(text, target)
        : text;
}

/**
 * True when the path names a file that exists, or a key its settings file holds.
 * @param {string} root
 * @param {string} path
 * @returns {boolean}
 */
export function RepoPathExists(root, path)
{
    try
    {
        ReadRepoText(root, path);
        return true;
    }
    catch
    {
        return existsSync(join(root, path));
    }
}

function copyFile(fromRoot, toRoot, file)
{
    const target = join(toRoot, file);
    mkdirSync(dirname(target), CONFIG.makeParents);
    copyFileSync(join(fromRoot, file), target);
}

/**
 * Copies the file behind a repo path into another tree; a keyed path also brings the settings map
 * and the module's schema, so the copy can be saved through the editor API.
 * @param {string} fromRoot
 * @param {string} toRoot
 * @param {string} path
 * @returns {void}
 */
export function CopyRepoPath(fromRoot, toRoot, path)
{
    const target = ResolveSettingsTarget(path, fromRoot);
    if (!target)
    {
        copyFile(fromRoot, toRoot, path);
        return;
    }
    copyFile(fromRoot, toRoot, target.file);
    copyFile(fromRoot, toRoot, SETTINGS_MAP_PATH);
    copyFile(fromRoot, toRoot, SchemaFileFor(target.file, fromRoot));
}
