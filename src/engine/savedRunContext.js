// @ts-check
import { contentBundle } from '../content/index.js';
import { previousRuntimes } from '../content/generated/runtimeHistory.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../model/gameProfile.js';
import { createRegistries } from '../model/registries.js';
import { retiredProfileReason } from '../model/retiredProfile.js';
import { RepinsOldRuns } from '../model/runRuleCopies.js';
import { validateContent } from '../model/validate.js';
import { REPIN_REFUSED_STATE, createMemoryStorage, createSaveManager } from './save.js';

const ACCEPTED_PREVIOUS_RUNTIMES = new Set(previousRuntimes);

/** @typedef {{ id: string, hash: string }} SavedProfile */
/** @typedef {{ schemaVersion: number, overrides?: Record<string, unknown> }} SavedConfiguration */
/** @typedef {{ advancedConfigSnapshot?: SavedConfiguration | null }} SavedRunHeader */
/** @typedef {ReturnType<typeof createRegistries> & { readonly gameProfile?: SavedProfile }} SaveContextRegistries */
/** @typedef {{ repinFrom?: string | null, saveUpgrades?: object }} LoadRunOptions */
/** @typedef {{ ok: boolean, errors: readonly { path: string, msg: string }[] }} ContentValidation */

/**
 * @template {SavedRunHeader} Run
 * @typedef {object} SaveContextManager
 * @property {(slot: number) => SavedProfile | null} peekRunGameProfile
 * @property {(slot: number) => boolean} hasRun
 * @property {(slot: number) => boolean} [peekRunHoldsFight]
 * @property {(
 *     registries: SaveContextRegistries,
 *     slot: number,
 *     options?: LoadRunOptions,
 * ) => Run | null} loadRun
 * @property {() => { reason: string | null, state?: string }} runStatus
 */

/**
 * @typedef {object} SavedRunOptions
 * @property {SaveContextRegistries | null} [unpinnedRegistries]
 * @property {(profile: SavedProfile, configuration: SavedConfiguration, authored: object) => ContentValidation} [validate]
 * @property {object} [saveUpgrades] Which rules an old run takes on load (balance.saveUpgrades).
 */

/**
 * @template {SavedRunHeader} Run
 * @typedef {object} RefusedRunContext
 * @property {Run | null} run
 * @property {string | null} reason
 * @property {string} [retiredReason]
 * @property {string} [repinRefused]
 */

/**
 * @template {SavedRunHeader} Run
 * @typedef {object} LoadedRunContext
 * @property {Run} run
 * @property {SaveContextRegistries} registries
 * @property {SavedProfile} gameProfile
 * @property {SavedConfiguration} configuration
 * @property {never} [reason]
 * @property {string} [repinRefused]
 */

/**
 * @template {SavedRunHeader} Run
 * @typedef {RefusedRunContext<Run> | LoadedRunContext<Run>} SavedRunContext
 */

/**
 * @typedef {object} RepinProfiles
 * @property {SavedProfile} repinProfile
 * @property {SavedProfile} savedProfile
 * @property {object} saveUpgrades
 */

/**
 * @typedef {object} ProfileLoad
 * @property {SavedProfile} gameProfile
 * @property {LoadRunOptions} loadOptions
 * @property {NonNullable<SavedRunOptions['validate']>} validate
 */

/**
 * The saved author resolved against this build's catalog (its own overrides kept), or null when
 * the author no longer resolves.
 * @param {SavedProfile & { author?: unknown }} savedProfile
 * @returns {(SavedProfile & { lock?: { runtimeHash?: string } }) | null}
 */
function todaysProfileFor(savedProfile)
{
    if (!savedProfile.author || typeof savedProfile.author !== 'object')
    {
        return null;
    }
    try
    {
        // An author object resolves through resolveGameAuthor despite the id-typed signature.
        const author = /** @type {any} */ (savedProfile.author);
        return resolveGameProfile(author);
    }
    catch
    {
        return null;
    }
}

/**
 * @param {SavedProfile & { lock?: { runtimeHash?: string } }} savedProfile
 * @param {{ lock?: { runtimeHash?: string } }} current
 */
function runtimeAccepted(savedProfile, current)
{
    const savedRuntime = savedProfile.lock?.runtimeHash;
    const currentRuntime = current.lock?.runtimeHash;
    if (typeof savedRuntime !== 'string')
    {
        return false;
    }
    return savedRuntime === currentRuntime || ACCEPTED_PREVIOUS_RUNTIMES.has(savedRuntime);
}

/**
 * Today's profile an old fight-free run moves onto, or null to keep its own pin.
 * @template {SavedRunHeader} Run
 * @param {SaveContextManager<Run>} manager
 * @param {number} slot
 * @param {SavedProfile | null} savedProfile
 * @returns {SavedProfile | null}
 */
function repinTarget(manager, slot, savedProfile)
{
    if (!savedProfile)
    {
        return null;
    }
    const current = todaysProfileFor(savedProfile);
    if (!current || current.hash === savedProfile.hash || !runtimeAccepted(savedProfile, current))
    {
        return null;
    }
    if (retiredProfileReason(current) || typeof manager.peekRunHoldsFight !== 'function')
    {
        return null;
    }
    return manager.peekRunHoldsFight(slot)
        ? null
        : current;
}

/**
 * Load a slot on one profile and validate the content it builds.
 * @template {SavedRunHeader} Run
 * @param {SaveContextManager<Run>} manager
 * @param {number} slot
 * @param {ProfileLoad} profileLoad
 * @returns {SavedRunContext<Run>}
 */
function loadOnProfile(manager, slot, { gameProfile, loadOptions, validate })
{
    /** @type {object} */
    const authored = applyGameProfileToContent(contentBundle, gameProfile);
    /** @type {SaveContextRegistries} */
    const registries = bindGameProfileRegistries(createRegistries(authored), gameProfile);
    const run = manager.loadRun(registries, slot, loadOptions);
    if (!run)
    {
        return { run: null, reason: manager.runStatus().reason };
    }

    // The profile owns the mechanics. The run retains its opening settings.
    const configuration = run.advancedConfigSnapshot || { schemaVersion: 1, overrides: {} };
    const result = validate(gameProfile, configuration, authored);
    if (!result.ok)
    {
        const first = result.errors[0];
        const reason = first ? `${first.path}: ${first.msg}` : 'content validation failed';
        throw new Error(`Invalid game profile ${gameProfile.id}: ${reason}`);
    }
    return { run, registries, gameProfile, configuration };
}

/**
 * Why a re-pinned run would not load again after a save, or null when it does; memory only.
 * @param {SaveContextRegistries} registries
 * @param {object} run
 * @returns {string | null}
 */
function reloadProblem(registries, run)
{
    const probe = createSaveManager(createMemoryStorage());
    probe.saveRun(structuredClone(run));
    return probe.loadRun(registries)
        ? null
        : String(probe.runStatus().reason);
}

/**
 * Try today's profile; a re-pin that fails loads the run on its own pin, as before re-pinning.
 * @template {SavedRunHeader} Run
 * @param {SaveContextManager<Run>} manager
 * @param {number} slot
 * @param {RepinProfiles} profiles
 * @param {NonNullable<SavedRunOptions['validate']>} validate
 * @returns {SavedRunContext<Run>}
 */
function loadRepinnedOrOwn(
    manager,
    slot,
    profiles,
    validate,
)
{
    const {
        repinProfile,
        savedProfile,
        saveUpgrades,
    } = profiles;
    let refusal;
    try
    {
        const repinned = loadOnProfile(manager, slot, {
            gameProfile: repinProfile,
            loadOptions: {
                repinFrom: savedProfile.hash,
                saveUpgrades,
            },
            validate,
        });
        if (!repinned.run && manager.runStatus().state !== REPIN_REFUSED_STATE)
        {
            return repinned;
        }
        refusal = repinned.run && 'registries' in repinned
            ? reloadProblem(repinned.registries, repinned.run)
            : repinned.reason;
        if (refusal === null)
        {
            return repinned;
        }
    }
    catch (error)
    {
        refusal = error instanceof Error
            ? error.message
            : String(error);
    }
    const own = loadOnProfile(manager, slot, {
        gameProfile: savedProfile,
        loadOptions: {},
        validate,
    });
    return own.run
        ? { ...own, repinRefused: String(refusal) }
        : own;
}

/**
 * Load a slot against its own Core 2 pin without installing a live context.
 * @template {SavedRunHeader} Run
 * @param {SaveContextManager<Run>} manager
 * @param {number} slot
 * @param {SavedRunOptions} [options]
 * @returns {SavedRunContext<Run>}
 */
export function LoadSavedRunContext(manager, slot, {
    unpinnedRegistries = null,
    validate = (_profile, _configuration, authored) => validateContent(authored),
    saveUpgrades = contentBundle.balance.saveUpgrades,
} = {})
{
    const savedProfile = manager.peekRunGameProfile(slot);
    // Only explicit headless callers can load fixtures that predate a profile pin.
    if (!savedProfile && unpinnedRegistries && !unpinnedRegistries.gameProfile)
    {
        const run = manager.loadRun(unpinnedRegistries, slot);
        return { run, reason: manager.runStatus().reason };
    }
    const retiredReason = manager.hasRun(slot) ? retiredProfileReason(savedProfile) : null;
    if (retiredReason)
    {
        return { run: null, reason: `retired game mode: ${retiredReason}`, retiredReason };
    }

    const repinProfile = manager.hasRun(slot) && RepinsOldRuns(saveUpgrades)
        ? repinTarget(manager, slot, savedProfile)
        : null;
    if (repinProfile && savedProfile)
    {
        const profiles = {
            repinProfile,
            savedProfile,
            saveUpgrades,
        };
        return loadRepinnedOrOwn(
            manager,
            slot,
            profiles,
            validate,
        );
    }
    return loadOnProfile(manager, slot, {
        gameProfile: savedProfile || resolveGameProfile('default'),
        loadOptions: {},
        validate,
    });
}
