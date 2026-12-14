import config from './gestures.json' with { type: 'json' };
import prefs from './preferences.json' with { type: 'json' };
import { ReadStoredJson } from '../../studioEnv.js';

/**
 * Ignore stale or invalid assignments.
 * @param {boolean} reset Request the factory bindings.
 * @returns {string[]} Actions in gesture order.
 */
export function MouseBindings(reset = false)
{
    const saved = !reset && ReadStoredJson(prefs.storage, {})?.[config.storageKey];
    const defaults = config.bindings.map(item => item.action);
    return Array.isArray(saved) && saved.length === defaults.length
            && defaults.every(action => saved.includes(action))
        ? saved
        : defaults;
}

/**
 * @param {MouseEvent} event Gallery pointer event.
 * @returns {string} Current action for the gesture.
 */
export function Gesture(event)
{
    const index = config.bindings.findIndex(item =>
        item.type === event.type && (item.button == null || item.button === event.button)
        && (item.type !== config.bindings[0].type || (
            Boolean(item.ctrl) === Boolean(event.ctrlKey || event.metaKey)
            && Boolean(item.shift) === Boolean(event.shiftKey)
            && Boolean(item.alt) === Boolean(event.altKey)
        ))
    );
    return MouseBindings()[Math.max(index, 0)];
}
