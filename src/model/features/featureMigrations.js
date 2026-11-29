// Upgrades the fighters of a saved fight when a feature's saved model changed: each feature
// lists steps from one modelVersion to the next, and a step is a list of ops on fighter paths.
import { FillTemplate } from '../textTemplate.js';
import { LookUpPath } from '../valuePath.js';

const BASE_MODEL_VERSION = 1;
const VERSIONS_KEY = 'featureModelVersions';
const PATH_SEPARATOR = '.';
const OP_KEY = 'op';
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

export const MigrationProblemCodes = Object.freeze({
    migrationGap: 'migrationGap',
    migrationPastVersion: 'migrationPastVersion',
    unknownMigrationOp: 'unknownMigrationOp',
    missingMigrationParam: 'missingMigrationParam',
    savedVersionNewer: 'savedVersionNewer',
    missingMigrationStep: 'missingMigrationStep',
    badSavedValue: 'badSavedValue',
    badSavedVersion: 'badSavedVersion',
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

// The container that holds the last key of `dotPath`, or null when that container is absent.
function locate(fighter, dotPath)
{
    const keys = dotPath.split(PATH_SEPARATOR);
    const key = keys.pop();
    const { found, value } = LookUpPath(fighter, keys.join(PATH_SEPARATOR));
    if (!found || !isPlainObject(value))
    {
        return null;
    }
    return {
        container: value,
        key,
    };
}

function holds(spot)
{
    return spot !== null && Object.hasOwn(spot.container, spot.key);
}

function addField(fighter, op)
{
    const spot = locate(fighter, op.path);
    if (spot === null || holds(spot))
    {
        return;
    }
    spot.container[spot.key] = structuredClone(op.default);
}

function renameField(fighter, op)
{
    const source = locate(fighter, op.from);
    const target = locate(fighter, op.to);
    if (!holds(source) || target === null)
    {
        return;
    }
    target.container[target.key] = source.container[source.key];
    delete source.container[source.key];
}

function removeField(fighter, op)
{
    const spot = locate(fighter, op.path);
    if (holds(spot))
    {
        delete spot.container[spot.key];
    }
}

function mapValue(fighter, op)
{
    const spot = locate(fighter, op.path);
    if (!holds(spot))
    {
        return;
    }
    const saved = String(spot.container[spot.key]);
    if (Object.hasOwn(op.map, saved))
    {
        spot.container[spot.key] = structuredClone(op.map[saved]);
    }
}

const OP_HANDLERS = Object.freeze({
    addField,
    renameField,
    removeField,
    mapValue,
});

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

function savedFighters(run)
{
    const fighters = [];
    for (const key of SNAPSHOT_HOLDERS)
    {
        const snapshot = run[key]?.snapshot;
        if (!snapshot)
        {
            continue;
        }
        const enemies = Array.isArray(snapshot.enemies)
            ? snapshot.enemies
            : [];
        fighters.push(snapshot.player, ...enemies);
    }
    return fighters.filter(isPlainObject);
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
    if (step.to > modelVersion)
    {
        const tokens = {
            index,
            to: step.to,
            modelVersion,
        };
        problems.push(problem(
            feature.id,
            path,
            MigrationProblemCodes.migrationPastVersion,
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
    const problems = versionProblems(
        feature,
        step,
        index,
    );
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

function opProblems(
    feature,
    op,
    path,
    parent,
)
{
    const opParams = parent.migrations?.ops?.[op[OP_KEY]];
    if (!Array.isArray(opParams) || !OP_HANDLERS[op[OP_KEY]])
    {
        const tokens = {
            op: op[OP_KEY],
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
    return opParams
        .filter(name => op[name] === undefined)
        .map(name =>
        {
            return problem(
                feature.id,
                `${path}.${name}`,
                MigrationProblemCodes.missingMigrationParam,
                { name },
            );
        });
}

function chainEndProblems(feature)
{
    const lastStep = (feature.migrations ?? []).at(-1);
    const reached = lastStep?.to ?? BASE_MODEL_VERSION;
    if (reached >= modelVersionOf(feature))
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

function applyStep(context, step)
{
    const {
        catalog,
        feature,
        fighters,
    } = context;
    for (const op of step.ops ?? [])
    {
        const handler = OP_HANDLERS[op[OP_KEY]];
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
        for (const fighter of fighters)
        {
            handler(fighter, filled);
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
            const { found, value } = LookUpPath(fighter, path);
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
        MigrationProblemCodes.badSavedVersion,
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

// Steps every saved fight fighter up to the catalog's model versions; the list of upgrades applied.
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

export { FeatureMigrationError };
