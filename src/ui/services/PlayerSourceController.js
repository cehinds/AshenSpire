import config from './playerSourceControllerConfig.json' with { type: 'json' };
import { CreatePlayerSourceSession } from '../../model/PlayerSourceSession.js';
import { ResolvePlayerSourcePlan } from '../../model/PlayerSourceSelection.js';
import { ResolvePlayerFrameCalibration } from '../../model/PlayerFrameCalibration.js';
import { CreateOriginalPlayerSourceContext } from '../models/OriginalPlayerSourceContext.js';
import { ReadPlayerSourceInputs } from './PlayerSourceInputs.js';
import { CreatePlayerSourceRasterLoader } from './PlayerSourceRasterLoader.js';
import { LoadOriginalPlayerRaster } from './OriginalPlayerRasterLoader.js';
import { alternativeArtUrl } from '../alternativeArt.js';
import { builtInFor } from '../highResArt.js';

function freezeMetadata(value)
{
    if (value && typeof value === config.objectType && !Object.isFrozen(value))
    {
        Object.values(value).forEach(freezeMetadata);
        Object.freeze(value);
    }
    return value;
}

function dropRecord(record, owner)
{
    record.owners.delete(owner);
    if (!record.owners.size && !record.released)
    {
        record.released = true;
        record.handle.release();
    }
}

function disposeEpoch(epoch)
{
    epoch.retired = true;
    epoch.session.dispose();
    if (!epoch.leases.size)
    {
        for (const record of epoch.originals.values())
        {
            dropRecord(record, epoch);
        }
    }
}

function projectedContext(epoch)
{
    return Object.freeze({
        ...epoch.session.current,
        presentationResources: Object.freeze({ ...epoch.presentationResources }),
    });
}

function createEpoch(metadata, originals, presentationResources, load)
{
    const resources = Object.fromEntries([...originals].map(([path, record]) => [
        path,
        record.handle.resource,
    ]));
    const epoch = {
        originals,
        session: CreatePlayerSourceSession({
            originalContext: metadata,
            originalResources: resources,
            load,
        }),
        presentationResources,
        leases: new Set(),
        retired: false,
    };
    for (const record of originals.values())
    {
        record.owners.add(epoch);
    }
    epoch.context = projectedContext(epoch);
    return epoch;
}

function baselinePaths(context)
{
    return [...new Set(Object.values({
        ...context.assembly.frames,
        ...context.assembly.selected?.effects,
    }).map(frame => frame.path).filter(Boolean))];
}

function capturedUrls(paths, resolveUrl)
{
    return Object.fromEntries(paths.map(path =>
    {
        const url = resolveUrl(path);
        return [path, Object.freeze({ path, url, fallbackUrl: builtInFor(url) })];
    }));
}

function applicableOriginalPlan(plan, available)
{
    const sets = plan.sets.filter(set => set.replacements.every(replacement =>
        available.has(replacement.originalPath)));
    return {
        sets,
        byOriginalPath: Object.fromEntries(sets.flatMap(set => set.replacements.map(replacement => [
            replacement.originalPath,
            replacement,
        ]))),
        blockedSets: [
            ...plan.blockedSets,
            ...plan.sets.filter(set => !sets.includes(set)).map(set => set.id),
        ],
    };
}

async function prepareOriginal(path, attempt, load, isCurrent)
{
    try
    {
        const handle = await load(attempt.urls[path], attempt.abort.signal);
        if (typeof handle?.release !== config.functionType || !handle.resource)
        {
            handle?.release?.();
            return null;
        }
        if (!isCurrent(attempt))
        {
            handle.release();
            return null;
        }
        const record = { handle, owners: new Set([attempt]), released: false };
        attempt.records.add(record);
        return record;
    }
    catch
    {
        return null;
    }
}

/**
 * Owns complete original/candidate epochs and explicit playback leases across source refreshes.
 * @param {object} options Raw context/resources, injected preparation and safe-commit callbacks.
 * @returns {object} Current snapshot, refresh, actual-play leases, idle settle and disposal.
 */
export function CreatePlayerSourceController({
    originalContext,
    originalResources = {},
    presentationMetadata = {},
    presentationResources = {},
    readInputs = ReadPlayerSourceInputs,
    loadOriginal = LoadOriginalPlayerRaster,
    createCandidateLoader = CreatePlayerSourceRasterLoader,
    resolveUrl = alternativeArtUrl,
    canCommit = () => true,
    onReady = () => {},
    onCommit = () => {},
    onState = () => {},
})
{
    const raw = freezeMetadata(structuredClone(originalContext));
    const initialRecords = new Map(Object.entries(originalResources).map(([path, resource]) => [
        path,
        { handle: { resource, release() {} }, owners: new Set(), released: false },
    ]));
    let active = createEpoch({
        ...raw,
        revision: config.initialRevision,
        presentation: structuredClone(presentationMetadata),
    }, initialRecords, presentationResources);
    let generation = config.initialGeneration;
    let pending = null;
    let disposed = false;
    let status = Object.freeze({ phase: config.phases.original });
    const attempts = new Set();
    const leases = new Map();

    function publishState(phase)
    {
        status = Object.freeze({
            phase,
            activeRevision: active.context.revision,
            selectedSets: active.context.plan.sets.map(set => set.id),
            blockedSets: active.context.plan.blockedSets,
        });
        onState(status);
    }

    function isCurrent(attempt)
    {
        return !disposed && attempt.generation === generation && !attempt.abort.signal.aborted;
    }

    function discardAttempt(attempt)
    {
        attempt.abort.abort();
        attempt.epochs.forEach(disposeEpoch);
        attempt.epochs.clear();
        for (const record of attempt.records)
        {
            dropRecord(record, attempt);
        }
        attempt.records.clear();
    }

    function invalidate()
    {
        generation += config.generationStep;
        if (pending)
        {
            disposeEpoch(pending);
            pending = null;
        }
        attempts.forEach(discardAttempt);
        attempts.clear();
    }

    async function prepareEpoch(attempt, options)
    {
        const inputs = freezeMetadata(structuredClone(await readInputs({
            signal: attempt.abort.signal,
        })));
        if (!isCurrent(attempt))
        {
            return null;
        }
        const context = CreateOriginalPlayerSourceContext({
            classId: raw.classId,
            weaponProfile: raw.weaponProfile,
            smashProfile: raw.smashProfile,
            rules: inputs.rules,
            calibration: inputs.calibration,
        });
        context.rawReady = raw.rawReady;
        const calibrationFor = path => ResolvePlayerFrameCalibration(inputs.calibration, path);
        const plan = ResolvePlayerSourcePlan({
            classId: raw.classId,
            definitions: inputs.rules.sourceSets,
            intent: inputs.rules.sourceSelections,
            availability: inputs.availability,
            calibrationFor,
        });
        const required = baselinePaths(context);
        const originalPaths = [...new Set([
            ...required,
            context.defeatedFrame?.path,
            ...plan.sets.flatMap(set => set.replacements.map(entry => entry.originalPath)),
        ].filter(Boolean))];
        const candidates = plan.sets.flatMap(set => set.replacements.flatMap(entry => [
            entry.raster.full.path,
            entry.raster.lite.path,
        ]));
        attempt.urls = capturedUrls([...new Set([...originalPaths, ...candidates])], resolveUrl);
        attempt.context = context;
        attempt.inputs = inputs;
        attempt.plan = plan;
        attempt.options = options;
        attempt.loaded = new Map();
        const requiredSet = new Set(required);
        const loadPath = async path =>
        {
            const record = await prepareOriginal(path, attempt, loadOriginal, isCurrent);
            if (record && isCurrent(attempt))
            {
                attempt.loaded.set(path, record);
                if (!requiredSet.has(path))
                {
                    attempt.dirty = true;
                    void updateExtraEpoch(attempt);
                }
            }
            return record;
        };
        const baseline = required.map(loadPath);
        for (const path of originalPaths.filter(path => !requiredSet.has(path)))
        {
            void loadPath(path);
        }
        const records = await Promise.all(baseline);
        if (!isCurrent(attempt))
        {
            return null;
        }
        if (records.some(record => !record))
        {
            throw new Error(config.messages.original);
        }
        attempt.dirty = false;
        return buildEpoch(attempt);
    }

    async function buildEpoch(attempt)
    {
        const { context, inputs, options } = attempt;
        const originals = new Map(attempt.loaded);
        const applicable = applicableOriginalPlan(attempt.plan, originals);
        const downPath = context.defeatedFrame?.path;
        if (downPath && !originals.has(downPath) && active.originals.has(downPath))
        {
            const previous = active.originals.get(downPath);
            previous.owners.add(attempt);
            attempt.records.add(previous);
            originals.set(downPath, previous);
        }
        const borrowed = await options.presentationResources;
        if (!isCurrent(attempt))
        {
            return null;
        }
        const revision = {
            inputs: inputs.revision,
            generation: attempt.generation,
            preparation: attempt.preparation,
            tier: options.rasterTier,
        };
        attempt.preparation += config.generationStep;
        const load = createCandidateLoader({
            calibrationFor: path => ResolvePlayerFrameCalibration(inputs.calibration, path),
            resolveUrl: path => attempt.urls[path]?.url,
            contextRevision: revision,
        });
        const epoch = createEpoch({
            ...context,
            mode: inputs.mode,
            revision,
            rasterTier: options.rasterTier,
            sourceUrls: attempt.urls,
            presentation: options.presentationMetadata,
        }, originals, borrowed, load);
        attempt.epochs.add(epoch);
        await epoch.session.refresh({ plan: applicable, revision });
        return epoch;
    }

    function acceptEpoch(epoch, attempt)
    {
        if (!epoch || !isCurrent(attempt))
        {
            if (epoch)
            {
                disposeEpoch(epoch);
                attempt.epochs.delete(epoch);
            }
            return false;
        }
        epoch.session.settle();
        epoch.context = projectedContext(epoch);
        if (pending)
        {
            disposeEpoch(pending);
        }
        pending = epoch;
        attempt.epochs.delete(epoch);
        publishState(config.phases.ready);
        onReady();
        const loaded = new Set(attempt.loaded.values());
        for (const record of attempt.records)
        {
            if (!loaded.has(record))
            {
                dropRecord(record, attempt);
                attempt.records.delete(record);
            }
        }
        return true;
    }

    async function updateExtraEpoch(attempt)
    {
        if (!attempt.initialReady || attempt.updating || !isCurrent(attempt))
        {
            return;
        }
        attempt.updating = true;
        try
        {
            while (attempt.dirty && isCurrent(attempt))
            {
                attempt.dirty = false;
                acceptEpoch(await buildEpoch(attempt), attempt);
            }
        }
        catch
        {
            // A failed optional refresh retains the last complete active or pending epoch.
        }
        finally
        {
            attempt.updating = false;
        }
    }

    async function refresh({
        presentationMetadata: metadata = {},
        presentationResources: resources = Promise.resolve({}),
        rasterTier,
    } = {})
    {
        if (disposed)
        {
            return false;
        }
        invalidate();
        const attempt = {
            generation,
            abort: new AbortController(),
            records: new Set(),
            epochs: new Set(),
            preparation: config.initialGeneration,
            initialReady: false,
            updating: false,
            dirty: false,
        };
        attempts.add(attempt);
        publishState(config.phases.preparing);
        try
        {
            const epoch = await prepareEpoch(attempt, {
                presentationMetadata: freezeMetadata(structuredClone(metadata)),
                presentationResources: resources,
                rasterTier,
            });
            if (!epoch || !isCurrent(attempt))
            {
                discardAttempt(attempt);
                return false;
            }
            const accepted = acceptEpoch(epoch, attempt);
            attempt.initialReady = true;
            void updateExtraEpoch(attempt);
            return accepted;
        }
        catch
        {
            const current = isCurrent(attempt);
            discardAttempt(attempt);
            if (current)
            {
                publishState(config.phases.failed);
            }
            return false;
        }
        finally
        {
            if (!attempt.initialReady)
            {
                attempts.delete(attempt);
            }
        }
    }

    function acquire(owner)
    {
        if (disposed)
        {
            return null;
        }
        const lease = Object.freeze({ context: active.context, owner });
        const token = active.session.acquire(owner);
        leases.set(lease, { epoch: active, token });
        active.leases.add(lease);
        return lease;
    }

    function release(lease)
    {
        const owned = leases.get(lease);
        if (!owned)
        {
            return false;
        }
        leases.delete(lease);
        owned.epoch.leases.delete(lease);
        owned.epoch.session.release(owned.token);
        if (owned.epoch.retired)
        {
            disposeEpoch(owned.epoch);
        }
        return true;
    }

    function settle()
    {
        if (disposed || !pending || leases.size || !canCommit())
        {
            return false;
        }
        const previous = active;
        active = pending;
        pending = null;
        try
        {
            onCommit(active.context);
            publishState(config.phases.ready);
        }
        finally
        {
            disposeEpoch(previous);
        }
        return true;
    }

    function dispose()
    {
        if (!disposed)
        {
            disposed = true;
            invalidate();
            disposeEpoch(active);
            publishState(config.phases.disposed);
        }
    }

    return Object.freeze({
        get current() { return active.context; },
        get state() { return status; },
        refresh,
        acquire,
        release,
        settle,
        dispose,
    });
}
