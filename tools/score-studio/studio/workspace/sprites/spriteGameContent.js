// What Sprite Studio reads from the game, one getter per kind. Each falls back to an empty value
// so the pane still draws when the game's content has not loaded.
import { GameContent } from '../../gameSource.js';
import config from './spriteStudioConfig.json' with { type: 'json' };
import sourcePreview from './spriteSourcePreviewConfig.json' with { type: 'json' };

const { contentKinds } = config;
const FIRST_INDEX = 0;

function listOf(kind)
{
    return GameContent(kind) ?? [];
}

function tableOf(kind)
{
    return GameContent(kind) ?? {};
}

/**
 * Lists the game's playable classes.
 * @returns {object[]} One row per class.
 */
export function ClassRows()
{
    return listOf(contentKinds.classes);
}

/**
 * Reads the class card animations.
 * @returns {object} The animation table, with a `classes` map.
 */
export function CardAnimations()
{
    return tableOf(contentKinds.cardAnimations);
}

/**
 * Reads the selected-stance weapon profiles.
 * @returns {object} The stance table, with a `weaponProfiles` map.
 */
export function SelectedStances()
{
    return tableOf(contentKinds.selectedStances);
}

/**
 * Reads the equipment motion profiles.
 * @returns {object} The equipment animation table.
 */
export function EquipmentAnimations()
{
    return tableOf(contentKinds.equipmentAnimations);
}

/**
 * Reads the enemy art table.
 * @returns {object} The art of each enemy, by id.
 */
export function EnemyArt()
{
    return tableOf(contentKinds.enemyArt);
}

/**
 * Reads the body landmarks measured for each sprite.
 * @returns {object} The landmarks, by sprite path.
 */
export function BodyLandmarks()
{
    return tableOf(contentKinds.bodyLandmarks);
}

/**
 * Reads the layered backdrop scenes.
 * @returns {object} The scenes, by id.
 */
export function LayeredScenes()
{
    return tableOf(contentKinds.layeredScenes);
}

/**
 * Reads the stock sprite rig overrides the game ships.
 * @returns {object} The stock table, with `actors` and `classes`.
 */
export function StockRigOverrides()
{
    return tableOf(contentKinds.stockOverrides);
}

/**
 * Tells whether the game's stock rig table has loaded.
 * @returns {boolean} True once the table is available.
 */
export function StockRigLoaded()
{
    return GameContent(contentKinds.stockOverrides) !== undefined;
}

/**
 * Reads the Studio debug protocol the game listens on.
 * @returns {object} The protocol names.
 */
export function DebugProtocol()
{
    return tableOf(contentKinds.debugProtocol);
}

/**
 * Checks a sprite rig table with the game's own validator.
 * @param {object} table The rig table.
 * @returns {object[]} The issues found; empty when valid or when no validator is loaded.
 */
export function ValidateRigTable(table)
{
    const validator = GameContent(contentKinds.rigValidator);

    return validator instanceof Function
        ? validator(table)
        : [];
}

/**
 * Asks the game to place a sprite using its own logical geometry and calibration contract.
 * @param {object} options Explicit actor, rig table, frame selection and decoded native size.
 * @returns {object|null} Game placement, or null when that actor has no provider.
 */
export function FramePlacement(options)
{
    const provider = GameContent(contentKinds.framePlacement);
    return provider instanceof Function ? provider(options) : null;
}

/**
 * Picks the actor shown first: the first class the game lists.
 * @returns {string} The actor id, or empty when no class is loaded.
 */
export function DefaultActorId()
{
    return ClassRows()[FIRST_INDEX]?.id ?? config.strings.empty;
}

/**
 * Resolves inheritance and normalization through the game's pure table adapter.
 * @param {object} options Explicit table and actor/class selection.
 * @returns {object|null} Normalized rig selection, or null without a game adapter.
 */
export function RigSelection(options)
{
    const resolver = GameContent(contentKinds.rigResolver);
    return resolver instanceof Function ? resolver(options) : null;
}

/** Reads the game-owned prepared player bank/profile/default-preview interface. */
export function SpritePlayerSources()
{
    return GameContent(sourcePreview.contentKind) ?? null;
}

/** Reads every canonical original player frame through the game's existing raw catalog. */
export function RawPlayerFrames(classId)
{
    return SpritePlayerSources()?.RawFrames?.(classId) ?? {};
}
