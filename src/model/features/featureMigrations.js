// Upgrades a saved fight when a feature's saved model changed: each feature lists steps from
// one modelVersion to the next, and a step is a list of ops on its scope's paths.
import { FillTemplate } from '../textTemplate.js';
import { MigrationProblemCodes } from './featureMigrationCodes.js';
import { MigrationOpHandler, MigrationOpParamProblems, OwnLookUp } from './featureMigrationOps.js';

const BASE_MODEL_VERSION = 1;
const VERSIONS_KEY = 'featureModelVersions';
const OP_KEY = 'op';
const SCOPE_KEY = 'scope';
const MODEL_VERSION_KEY = 'modelVersion';
const SNAPSHOT_HOLDERS = Object.freeze([
    'combatEntered',
    'combatPendingOutcome',
]);
const ERROR_NAME = 'FeatureMigrationError';
const PATH_PARAMS = Object.freeze([
    'path',
    'from',
    'to',
]);

// What each scope's paths start at; features.json names the scopes a step may use.
const SCOPE_TARGETS = Object.freeze({
    fighter: savedFighters,
    fight: savedSnapshots,
});

const VALUE_CHECKS = Object.freeze({
    integer: value => Number.isInteger(value),
    number: value => Number.isFinite(value),
});

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function problem(
    featureId,
    path,
    code,
    tokens = {},
)
{
    return {
        feature: featureId,
        path,
        code,
        tokens,
    };
}

function modelVersionOf(feature)
{
    return feature[MODEL_VERSION_KEY] ?? BASE_MODEL_VERSION;
}

// An op whose paths have the feature's own top-level fields ({statusId}) filled in.
function filledOp(feature, op)
{
    const filled = { ...op };
    for (const name of PATH_PARAMS)
    {
        if (typeof op[name] === 'string')
        {
            filled[name] = FillTemplate(op[name], feature);
        }
    }
    return filled;
}

class FeatureMigrationError extends Error
{
    constructor(
        message,
        code,
        tokens,
    )
    {
        super(message);
        this.name = ERROR_NAME;
        this.code = code;
        this.tokens = tokens;
    }
}

// The words for `code`, from the `problems` text in features.json.
function problemText(
    catalog,
    code,
    tokens,
)
{
    const template = catalog.parent?.problems?.[code] ?? code;
    return FillTemplate(template, tokens);
}

function migrationError(
    catalog,
    code,
    tokens,
)
{
    const message = problemText(
        catalog,
        code,
        tokens,
    );
    return new FeatureMigrationError(
        message,
        code,
        tokens,
    );
}

function newerTokens(newer)
{
    return {
        feature: newer.featureId,
        saved: newer.saved,
        current: newer.current,
    };
}

function savedSnapshots(run)
{
    return SNAPSHOT_HOLDERS
        .map(key => run[key]?.snapshot)
        .filter(isPlainObject);
}

function savedFighters(run)
{
    const fighters = [];
    for (const snapshot of savedSnapshots(run))
    {
        const enemies = Array.isArray(snapshot.enemies)
            ? snapshot.enemies
            : [];
        fighters.push(snapshot.player, ...enemies);
    }
    return fighters.filter(isPlainObject);
}

function defaultScope(parent)
{
    return parent?.migrations?.defaultScope;
}

// A step's scope, or features.json's default when it names none.
function stepScope(step, parent)
{
    return Object.hasOwn(step, SCOPE_KEY)
        ? step[SCOPE_KEY]
        : defaultScope(parent);
}

function isKnownScope(scope, parent)
{
    const scopes = parent?.migrations?.scopes;
    return Array.isArray(scopes)
        && scopes.includes(scope)
        && Object.hasOwn(SCOPE_TARGETS, scope);
}

function scopeProblems(
    feature,
    step,
    index,
    parent,
)
{
    const scope = stepScope(step, parent);
    if (isKnownScope(scope, parent))
    {
        return [];
    }
    const tokens = {
        scope,
    };
    return [
        problem(
            feature.id,
            `migrations.${index}.${SCOPE_KEY}`,
            MigrationProblemCodes.unknownMigrationScope,
            tokens,
        ),
    ];
}

function versionProblems(
    feature,
    step,
    index,
)
{
    const problems = [];
    const path = `migrations.${index}`;
    const expected = BASE_MODEL_VERSION + index;
    const modelVersion = modelVersionOf(feature);
    if (step.from !== expected || step.to !== expected + 1)
    {
        const tokens = {
            index,
            expected,
            next: expected + 1,
        };
        problems.push(problem(
            feature.id,
            path,
            MigrationProblemCodes.migrationGap,
            tokens,
        ));
    }
    if (Number.isSafeInteger(step.to) && step.to > modelVersion)
    {
        const tokens = {
            index,
            to: step.to,
            modelVersion,
        };
        problems.push(problem(
            feature.id,
            path,
            MigrationProblemCodes.migrationPastModel,
            tokens,
        ));
    }
    return problems;
}

function stepProblems(
    feature,
    step,
    index,
    parent,
)
{
    const problems = [
        ...versionProblems(
            feature,
            step,
            index,
        ),
        ...scopeProblems(
            feature,
            step,
            index,
            parent,
        ),
    ];
    for (const [opIndex, op] of (step.ops ?? []).entries())
    {
        const opPath = `migrations.${index}.ops.${opIndex}`;
        problems.push(...opProblems(
            feature,
            op,
            opPath,
            parent,
        ));
    }
    return problems;
}

// The param names features.json lists for an op, or null for an op it does not name.
function knownOpParams(parent, opName)
{
    const knownOps = parent.migrations?.ops ?? {};
    const opParams = Object.hasOwn(knownOps, opName)
        ? knownOps[opName]
        : null;
    return Array.isArray(opParams)
        ? opParams
        : null;
}

function opProblems(
    feature,
    op,
    path,
    parent,
)
{
    const opName = isPlainObject(op)
        ? op[OP_KEY]
        : undefined;
    const opParams = knownOpParams(parent, opName);
    if (!opParams || !MigrationOpHandler(op))
    {
        const tokens = {
            op: opName,
        };
        return [
            problem(
                feature.id,
                path,
                MigrationProblemCodes.unknownMigrationOp,
                tokens,
            ),
        ];
    }
    return MigrationOpParamProblems(op, opParams).map(({
        name,
        code,
        tokens,
    }) =>
    {
        return problem(
            feature.id,
            `${path}.${name}`,
            code,
            tokens,
        );
    });
}

function chainEndProblems(feature)
{
    const lastStep = (feature.migrations ?? []).at(-1);
    const reached = lastStep
        ? lastStep.to
        : BASE_MODEL_VERSION;
    // A step that does not end on a whole number is already a gap; no second problem for it.
    if (!Number.isSafeInteger(reached) || reached >= modelVersionOf(feature))
    {
        return [];
    }
    const tokens = {
        feature: feature.id,
        from: reached,
        to: reached + 1,
    };
    return [
        problem(
            feature.id,
            MODEL_VERSION_KEY,
            MigrationProblemCodes.missingMigrationStep,
            tokens,
        ),
    ];
}

function throwRefusal(context, refusal)
{
    if (refusal === null)
    {
        return;
    }
    const tokens = {
        ...refusal.tokens,
        feature: context.feature.id,
    };
    throw migrationError(
        context.catalog,
        refusal.code,
        tokens,
    );
}

// The objects a step's paths start at, or a refusal for a scope this build does not have.
function stepTargets(context, step)
{
    const { catalog, run } = context;
    const scope = stepScope(step, catalog.parent);
    if (!isKnownScope(scope, catalog.parent))
    {
        const tokens = {
            scope,
        };
        throw migrationError(
            catalog,
            MigrationProblemCodes.unknownMigrationScope,
            tokens,
        );
    }
    return SCOPE_TARGETS[scope](run);
}

function applyStep(context, step)
{
    const { catalog, feature } = context;
    const targets = stepTargets(context, step);
    for (const op of step.ops ?? [])
    {
        const handler = MigrationOpHandler(op);
        if (!handler)
        {
            const tokens = {
                op: op[OP_KEY],
            };
            throw migrationError(
                catalog,
                MigrationProblemCodes.unknownMigrationOp,
                tokens,
            );
        }
        const filled = filledOp(feature, op);
        for (const target of targets)
        {
            throwRefusal(context, handler(target, filled));
        }
    }
}

function stepFeature(context, from)
{
    const { catalog, feature } = context;
    const current = modelVersionOf(feature);
    for (let version = from; version < current; version += 1)
    {
        const step = (feature.migrations ?? [])
            .find(entry => entry.from === version && entry.to === version + 1);
        if (!step)
        {
            const tokens = {
                feature: feature.id,
                from: version,
                to: version + 1,
            };
            throw migrationError(
                catalog,
                MigrationProblemCodes.missingMigrationStep,
                tokens,
            );
        }
        applyStep(context, step);
    }
}

function valueFits(field, value)
{
    const check = VALUE_CHECKS[field.type];
    if (check && !check(value))
    {
        return false;
    }
    return field.minimum === undefined || value >= field.minimum;
}

function checkSavedFields(context)
{
    const {
        catalog,
        feature,
        fighters,
    } = context;
    for (const field of Object.values(feature.model ?? {}))
    {
        if (typeof field.savedAt !== 'string')
        {
            continue;
        }
        const path = FillTemplate(field.savedAt, feature);
        for (const fighter of fighters)
        {
            const { found, value } = OwnLookUp(fighter, path);
            if (found && !valueFits(field, value))
            {
                const tokens = {
                    feature: feature.id,
                    path,
                };
                throw migrationError(
                    catalog,
                    MigrationProblemCodes.badSavedValue,
                    tokens,
                );
            }
        }
    }
}

function badVersionError(catalog, featureId)
{
    const tokens = {
        feature: featureId,
    };
    return migrationError(
        catalog,
        MigrationProblemCodes.badSavedStamp,
        tokens,
    );
}

// The run's own version stamp; anything but whole numbers of at least 1 is a malformed save.
function savedVersions(run, catalog)
{
    if (!Object.hasOwn(run, VERSIONS_KEY))
    {
        return {};
    }
    const stamp = run[VERSIONS_KEY];
    if (!isPlainObject(stamp))
    {
        throw badVersionError(catalog, VERSIONS_KEY);
    }
    for (const [featureId, version] of Object.entries(stamp))
    {
        if (!Number.isSafeInteger(version) || version < BASE_MODEL_VERSION)
        {
            throw badVersionError(catalog, featureId);
        }
    }
    return stamp;
}

function assertNotNewer(run, catalog)
{
    const newer = NewerFeatureModelVersion(run, catalog);
    if (!newer)
    {
        return;
    }
    throw migrationError(
        catalog,
        MigrationProblemCodes.savedVersionNewer,
        newerTokens(newer),
    );
}

// { featureId: modelVersion } for every feature in the catalog.
export function FeatureModelVersions(catalog)
{
    const entries = Object.entries(catalog.features ?? {});
    return Object.fromEntries(entries.map(([featureId, feature]) =>
    {
        return [
            featureId,
            modelVersionOf(feature),
        ];
    }));
}

// Problems in a feature's migration steps, in the catalog's problem shape.
export function FeatureMigrationProblems(feature, parent)
{
    const modelVersion = modelVersionOf(feature);
    if (!Number.isSafeInteger(modelVersion) || modelVersion < BASE_MODEL_VERSION)
    {
        return [
            problem(
                feature.id,
                MODEL_VERSION_KEY,
                MigrationProblemCodes.badModelNumber,
            ),
        ];
    }
    const steps = feature.migrations ?? [];
    return [
        ...steps.flatMap((step, index) =>
            stepProblems(
                feature,
                step,
                index,
                parent,
            )
        ),
        ...chainEndProblems(feature),
    ];
}

// { featureId, saved, current } for the first feature a run saved newer than this build, or null.
export function NewerFeatureModelVersion(run, catalog)
{
    const hasStamp = Object.hasOwn(run ?? {}, VERSIONS_KEY) && isPlainObject(run[VERSIONS_KEY]);
    const saved = hasStamp
        ? run[VERSIONS_KEY]
        : {};
    const versions = FeatureModelVersions(catalog);
    for (const [featureId, version] of Object.entries(saved))
    {
        // A feature this build removed has no state left to step, so its stamp is ignored.
        if (!Object.hasOwn(versions, featureId))
        {
            continue;
        }
        const current = versions[featureId];
        if (Number.isSafeInteger(version) && version > current)
        {
            return {
                featureId,
                saved: version,
                current,
            };
        }
    }
    return null;
}

// The words that say which feature a newer build saved, for a refused load.
export function NewerFeatureModelVersionText(catalog, newer)
{
    return problemText(
        catalog,
        MigrationProblemCodes.savedVersionNewer,
        newerTokens(newer),
    );
}

// Steps every saved fight up to the catalog's model versions; the list of upgrades applied.
export function MigrateRunFeatures(run, catalog)
{
    const saved = savedVersions(run, catalog);
    assertNotNewer(run, catalog);
    const fighters = savedFighters(run);
    const applied = [];
    for (const [featureId, feature] of Object.entries(catalog.features ?? {}))
    {
        const from = Object.hasOwn(saved, featureId)
            ? saved[featureId]
            : BASE_MODEL_VERSION;
        const to = modelVersionOf(feature);
        if (from >= to)
        {
            continue;
        }
        const context = {
            catalog,
            feature,
            run,
            fighters,
        };
        stepFeature(context, from);
        checkSavedFields(context);
        applied.push({
            featureId,
            from,
            to,
        });
    }
    return applied;
}

// Names only the features above version 1, and no key at all when none are, so old bytes stay.
export function StampFeatureModelVersions(run, catalog)
{
    const raised = Object.entries(FeatureModelVersions(catalog))
        .filter(([, version]) => version > BASE_MODEL_VERSION);
    if (!raised.length)
    {
        delete run[VERSIONS_KEY];
        return run;
    }
    run[VERSIONS_KEY] = Object.fromEntries(raised);
    return run;
}

export { FeatureMigrationError, MigrationProblemCodes };
