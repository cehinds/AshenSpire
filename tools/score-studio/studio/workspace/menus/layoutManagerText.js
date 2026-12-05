// The layout manager's words: one reader for every studioText name in config/layoutManager.json.
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';

const { manager } = layoutManager;

/** The names of the manager's words, as config/layoutManager.json manager.text lists them. */
export const ManagerWords = manager.text;

/** A manager word by its relative studioText name; tokens fill its {tokens}. */
export function ManagerText(name, tokens)
{
    return StudioText(`${manager.textRoot}.${name}`, tokens);
}
