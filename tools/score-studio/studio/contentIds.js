// The one shared content-id reader for Score Studio, derived live from the engine's registries.
// Adding or renaming a class, enemy, status or keyword in game content flows everywhere here.
import { registries } from './studioCore.js';
import idConfig from './contentIds.json' with { type: 'json' };

function signatureTagsOf(source, cls)
{
    const cardId = cls?.startingSignatureCard;
    if (!cardId || !source.cards?.has?.(cardId))
    {
        return [];
    }
    return source.cards.get(cardId)?.tags || [];
}

function classWithCamp(source, campTag)
{
    const list = source.classes.all();
    const match = list.find(cls => signatureTagsOf(source, cls).includes(campTag));
    return match?.id ?? list[0]?.id ?? null;
}

/** Ordered class ids from the game's class registry. */
export function ClassIds(source = registries)
{
    return [...source.classes.ids()];
}

/** Ordered `{ id, name }` entries for every class in the game's class registry. */
export function ClassEntries(source = registries)
{
    return source.classes.all().map(cls => ({
        id: cls.id,
        name: cls.name || cls.id,
    }));
}

/** Default martial/reference class id from the game's registries. */
export function DefaultClassId(source = registries)
{
    return classWithCamp(source, idConfig.physicalCampTag);
}

/** Default spell reference class id from the game's registries. */
export function SpellClassId(source = registries)
{
    return classWithCamp(source, idConfig.spellCampTag);
}

/** Default reference enemy id from the game's enemy registry. */
export function DefaultEnemyId(source = registries)
{
    return source.enemies.ids()[0] ?? null;
}

/** Ordered class ids from the shipped registries. */
export const CLASS_IDS = Object.freeze(ClassIds());

/** Ordered enemy ids from the shipped registries. */
export const ENEMY_IDS = Object.freeze([...registries.enemies.ids()]);

/** Ordered status ids from the shipped registries. */
export const STATUS_IDS = Object.freeze([...registries.statuses.ids()]);

/** Ordered keyword ids from the shipped registries. */
export const KEYWORD_IDS = Object.freeze([...registries.keywords.ids()]);

/** Default physical/reference class id from the shipped registries. */
export const DEFAULT_CLASS_ID = DefaultClassId();

/** Default spell reference class id from the shipped registries. */
export const SPELL_CLASS_ID = SpellClassId();

/** Default reference enemy id from the shipped registries. */
export const DEFAULT_ENEMY_ID = DefaultEnemyId();
