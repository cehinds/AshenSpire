// How a selection gesture combines with the selection already held.
import words from './selectionModes.json' with { type: 'json' };

/** The mode names a gesture can ask for. */
export const SelectModes = Object.freeze({ ...words.modes });

/**
 * The selection after applying picked entries: replace it, add them, or remove them.
 * @param {object[]} held The entries selected now.
 * @param {object[]} picked The entries the gesture picked.
 * @param {string} mode replace, add or remove.
 * @param {Function} same Says whether two entries are the same part.
 */
export function SelectionAfter(held, picked, mode, same)
{
    const others = held.filter((entry) => !picked.some((pick) => same(entry, pick)));
    return {
        [words.modes.replace]: picked,
        [words.modes.add]: [...others, ...picked],
        [words.modes.remove]: others,
    }[mode];
}
