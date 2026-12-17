// Detached, cancellable preview history. This module never writes the live Studio draft.
import { StudioText } from './studioText.js';

const Target = Object.freeze(
    {
        cards: 'cards',
        items: 'items',
    },
);
const EntryKey = Object.freeze(
    {
        cards: 'id',
        items: 'key',
    },
);
const DraftFlag = Object.freeze(
    {
        edited: '_edited',
        newDraft: '_newDraft',
    },
);
const DEFAULT_SEED = '42';
const SEED_SEPARATOR = '|';
const ORIGINAL_CURSOR = 0;
const FIRST_REVISION = 0;
const FIRST_JOB = 0;
const FIRST_INDEX = 0;
const NO_REROLLS = 0;
const REROLL_STEP = 1;
const NO_PROGRESS = 0;

function cloneValue(value)
{
    return structuredClone(value);
}

function sameValue(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

function pause()
{
    return new Promise(resolve => setTimeout(resolve, 0));
}

function ignoreProgress()
{
}

function clampIndex(value, lastIndex)
{
    return Math.max(FIRST_INDEX, Math.min(lastIndex, value));
}

function cancelledResult()
{
    return { cancelled: true };
}

function progressOf(completed, total)
{
    return {
        completed,
        total,
    };
}

function hasUniqueIds(ids)
{
    const allNamed = ids.every(id => typeof id === 'string' && id);
    return allNamed && new Set(ids).size === ids.length;
}

function assertSessionInputs(entries, tune)
{
    if (!Array.isArray(entries) || !entries.length)
    {
        throw new Error(StudioText('rebalance.session.noEntries'));
    }
    if (typeof tune !== 'function')
    {
        throw new Error(StudioText('rebalance.session.noTuner'));
    }
}

function originalVariant(entry)
{
    return {
        entry: cloneValue(entry),
        original: true,
        revision: FIRST_REVISION,
        report: null,
    };
}

function isInvalidReport(report)
{
    const errorCount = report.constraintErrors?.length || report.errors?.length;
    return report.feasible === false || errorCount;
}

// The tuner's result minus the entry it returned; the keys stay, set to undefined.
function reportOf(result)
{
    return cloneValue({
        ...result,
        card: undefined,
        item: undefined,
        entry: undefined,
    });
}

function rerollSeed(
    settings,
    id,
    reroll,
)
{
    const seed = settings.seed ?? DEFAULT_SEED;
    return [
        seed,
        id,
        reroll,
    ].join(SEED_SEPARATOR);
}

function assertScopeUnchanged(session, entriesById)
{
    for (const id of session.ids)
    {
        if (!entriesById.has(id))
        {
            throw new Error(StudioText('rebalance.session.missing', { id }));
        }
        if (!sameValue(entriesById.get(id), session.originals.get(id)))
        {
            throw new Error(StudioText('rebalance.session.changedOutside', { id }));
        }
    }
}

function replacementsFor(session, normalize)
{
    const key = session.key;
    return new Map(
        session.changedEntries().map(entry =>
        {
            const id = entry[key];
            const replacement = normalize({
                ...entry,
                [DraftFlag.edited]: true,
                [DraftFlag.newDraft]: false,
            });
            if (!replacement || replacement[key] !== id)
            {
                throw new Error(StudioText('rebalance.session.applyIdentity', { id }));
            }
            return [id, replacement];
        }),
    );
}

export class RebalanceSession
{
    constructor(
        {
            entries,
            target = Target.cards,
            settings = {},
            tune,
            measure = () => null,
            yieldToUi = pause,
        },
    )
    {
        assertSessionInputs(entries, tune);
        this.target = target === Target.items
            ? Target.items
            : Target.cards;
        this.key = EntryKey[this.target];
        this.ids = Object.freeze(entries.map(entry => entry[this.key]));
        if (!hasUniqueIds(this.ids))
        {
            throw new Error(StudioText('rebalance.session.duplicateIds'));
        }
        this.originals = new Map(entries.map(entry => [entry[this.key], cloneValue(entry)]));
        this.history = new Map(this.ids.map(id => [id, [originalVariant(this.originals.get(id))]]));
        this.cursors = new Map(this.ids.map(id => [id, ORIGINAL_CURSOR]));
        this.rerolls = new Map(this.ids.map(id => [id, NO_REROLLS]));
        this.settings = cloneValue(settings);
        this.resetState(
            tune,
            measure,
            yieldToUi,
        );
    }
    resetState(
        tune,
        measure,
        yieldToUi,
    )
    {
        this.revision = FIRST_REVISION;
        this.job = FIRST_JOB;
        this.index = FIRST_INDEX;
        this.busy = false;
        this.closed = false;
        this.previewReady = false;
        this.settingsInvalidated = false;
        this.progress = progressOf(NO_PROGRESS, this.ids.length);
        this.error = null;
        this.tune = tune;
        this.measure = measure;
        this.yieldToUi = yieldToUi;
    }
    get currentId()
    {
        return this.ids[this.index];
    }
    get stale()
    {
        return this.settingsInvalidated || this.ids.some(id =>
        {
            const variant = this.currentVariant(id);
            return !variant.original && variant.revision !== this.revision;
        });
    }
    isInvalidId(id)
    {
        const variant = this.currentVariant(id);
        const report = variant.report;
        return Boolean(!variant.original && report && isInvalidReport(report));
    }
    get invalidCandidates()
    {
        return this.ids.filter(id => this.isInvalidId(id));
    }
    get canApply()
    {
        const idle = !this.closed && !this.busy;
        if (!idle || !this.previewReady || this.stale)
        {
            return false;
        }
        return !this.invalidCandidates.length && this.changedEntries().length > 0;
    }
    get canApplyValid()
    {
        const idle = !this.closed && !this.busy;
        if (!idle || !this.previewReady || this.stale)
        {
            return false;
        }
        return this.validChangedEntries().length > 0;
    }
    currentVariant(id = this.currentId)
    {
        return this.history.get(id)[this.cursors.get(id)];
    }
    setSettings(settings)
    {
        if (sameValue(this.settings, settings))
        {
            return false;
        }
        this.cancel();
        this.settings = cloneValue(settings);
        this.revision++;
        this.settingsInvalidated = true;
        this.error = null;
        return true;
    }
    cancel()
    {
        this.job++;
        this.busy = false;
    }
    close()
    {
        this.cancel();
        this.closed = true;
    }
    navigateCard(delta)
    {
        this.index = clampIndex(this.index + delta, this.ids.length - 1);
        return this.view();
    }
    navigateVariation(delta)
    {
        const id = this.currentId;
        const lastVariation = this.history.get(id).length - 1;
        this.cursors.set(id, clampIndex(this.cursors.get(id) + delta, lastVariation));
        return this.view();
    }
    revertCurrent()
    {
        this.cancel();
        this.cursors.set(this.currentId, ORIGINAL_CURSOR);
        return this.view();
    }
    revertInvalid()
    {
        this.cancel();
        const invalidIds = this.invalidCandidates;
        for (const id of invalidIds)
        {
            this.cursors.set(id, ORIGINAL_CURSOR);
        }
        return invalidIds.length;
    }
    revertAll()
    {
        this.cancel();
        for (const id of this.ids)
        {
            this.cursors.set(id, ORIGINAL_CURSOR);
        }
        return this.view();
    }
    changedEntries()
    {
        return this.ids.flatMap(id =>
        {
            const entry = this.currentVariant(id).entry;
            return sameValue(entry, this.originals.get(id))
                ? []
                : [cloneValue(entry)];
        });
    }
    validChangedEntries()
    {
        return this.ids.flatMap(id =>
        {
            if (this.isInvalidId(id))
            {
                return [];
            }
            const entry = this.currentVariant(id).entry;
            return sameValue(entry, this.originals.get(id))
                ? []
                : [cloneValue(entry)];
        });
    }
    view()
    {
        const id = this.currentId;
        const cursor = this.cursors.get(id);
        const variants = this.history.get(id);
        const variant = variants[cursor];
        const original = cloneValue(this.originals.get(id));
        const candidate = cloneValue(variant.entry);
        const previousVariant = variants[Math.max(ORIGINAL_CURSOR, cursor - 1)];
        return {
            id,
            index: this.index,
            total: this.ids.length,
            original,
            candidate,
            previous: cloneValue(previousVariant.entry),
            variationIndex: cursor,
            variationTotal: variants.length - 1,
            report: cloneValue(variant.report),
            originalMetrics: this.measure(original),
            candidateMetrics: this.measure(candidate),
            busy: this.busy,
            stale: this.stale,
            canApply: this.canApply,
            progress: {
                ...this.progress,
            },
            error: this.error,
        };
    }
    startJob(currentOnly)
    {
        const jobId = this.job;
        const revision = this.revision;
        return {
            revision,
            currentOnly,
            settings: cloneValue(this.settings),
            isCurrent: () => !this.closed && this.job === jobId && this.revision === revision,
        };
    }
    returnedEntry(result, id)
    {
        const entry = result?.card ?? result?.item ?? result?.entry;
        if (!entry || entry[this.key] !== id)
        {
            throw new Error(StudioText('rebalance.session.identityChanged', { id }));
        }
        return entry;
    }
    tuneEntry(
        id,
        job,
        reroll,
    )
    {
        const settings = {
            ...job.settings,
            seed: rerollSeed(
                job.settings,
                id,
                reroll,
            ),
            reroll,
        };
        const tuneOptions = {
            isCurrent: job.isCurrent,
            yieldToUi: this.yieldToUi,
        };
        return this.tune(
            cloneValue(this.originals.get(id)),
            settings,
            tuneOptions,
        );
    }
    // One tuned candidate for `id`, or null once the job is no longer current.
    async previewEntry(id, job)
    {
        await this.yieldToUi();
        if (!job.isCurrent())
        {
            return null;
        }
        const reroll = this.rerolls.get(id) + REROLL_STEP;
        const result = await this.tuneEntry(
            id,
            job,
            reroll,
        );
        if (!job.isCurrent())
        {
            return null;
        }
        return this.candidateRow(
            id,
            job,
            reroll,
            result,
        );
    }
    candidateRow(
        id,
        job,
        reroll,
        result,
    )
    {
        const entry = this.returnedEntry(result, id);
        const report = reportOf(result);
        if (job.currentOnly && sameValue(entry, this.currentVariant(id).entry))
        {
            report.warnings = [
                ...(report.warnings || []),
                StudioText('rebalance.session.sameResult'),
            ];
        }
        return {
            id,
            reroll,
            entry: cloneValue(entry),
            report,
        };
    }
    async previewAll(
        ids,
        job,
        onProgress,
    )
    {
        const results = [];
        for (const id of ids)
        {
            const row = await this.previewEntry(id, job);
            if (!row)
            {
                return null;
            }
            results.push(row);
            this.progress = progressOf(results.length, ids.length);
            onProgress(this.view());
            await this.yieldToUi();
            if (!job.isCurrent())
            {
                return null;
            }
        }
        return results;
    }
    commitResults(results, revision)
    {
        for (const row of results)
        {
            const variants = this.history.get(row.id);
            variants.push({
                entry: row.entry,
                report: row.report,
                revision,
                original: false,
            });
            this.cursors.set(row.id, variants.length - 1);
            this.rerolls.set(row.id, row.reroll);
        }
        this.previewReady = true;
        this.settingsInvalidated = false;
    }
    async run({ currentOnly = false, onProgress = ignoreProgress } = {})
    {
        if (this.closed)
        {
            return cancelledResult();
        }
        this.cancel();
        const job = this.startJob(currentOnly);
        const ids = currentOnly
            ? [this.currentId]
            : [...this.ids];
        this.busy = true;
        this.error = null;
        this.progress = progressOf(NO_PROGRESS, ids.length);
        onProgress(this.view());
        return this.runJob(
            ids,
            job,
            onProgress,
        );
    }
    async runJob(
        ids,
        job,
        onProgress,
    )
    {
        try
        {
            const results = await this.previewAll(
                ids,
                job,
                onProgress,
            );
            if (!results || !job.isCurrent())
            {
                return cancelledResult();
            }
            this.commitResults(results, job.revision);
            return { cancelled: false, count: results.length };
        }
        catch (error)
        {
            if (!job.isCurrent())
            {
                return cancelledResult();
            }
            this.error = error.message;
            throw error;
        }
        finally
        {
            if (job.isCurrent())
            {
                this.busy = false;
            }
        }
    }
}

// Checks every replacement first, then takes one undo point and commits only the changed ids.
export function ApplyRebalanceSession(
    session,
    state,
    { pushHistory, normalize = value => value } = {},
)
{
    if (!session.canApply)
    {
        throw new Error(StudioText('rebalance.session.needsPreview'));
    }
    const list = state[session.target];
    const key = session.key;
    const entriesById = new Map(list.map(entry => [entry[key], entry]));
    assertScopeUnchanged(session, entriesById);
    const updates = replacementsFor(session, normalize);
    const next = list.map(entry => updates.get(entry[key]) || entry);
    pushHistory?.();
    state[session.target] = next;
    return { count: updates.size, ids: [...updates.keys()] };
}
