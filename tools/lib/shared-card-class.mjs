// The class a shared card carries in a game: its own while the game has that class, else open.
import config from './shared-card-class.json' with { type: 'json' };

/**
 * @param {object} def The shared card's definition.
 * @param {object} content The pack's content (characters are the classes).
 * @returns {string|undefined} The class the card takes.
 */
export function SharedCardClass(def, content)
{
    const classIds = new Set((content.characters ?? []).map((character) => character.id));
    const stays = def.class === undefined
        || def.class === config.openClass
        || classIds.has(def.class);
    return stays
        ? def.class
        : config.openClass;
}
