// tools/mg/parity.js - hash seeded headless runs so a test can replay them.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from './parityConfig.json' with { type: 'json' };
import { FillMessage } from './mgQueue.js';
import { SimulateRunWithState } from '../coresim.mjs';

function isPlainObject(value)
{
    return value !== null
        && typeof value === config.typeName.object
        && !Array.isArray(value);
}

function sortedCopy(value)
{
    return Object.fromEntries(
        Object.keys(value).sort().map((key) =>
        {
            return [key, value[key]];
        }),
    );
}

function sortKeysReplacer(key, value)
{
    return isPlainObject(value)
        ? sortedCopy(value)
        : value;
}

function valueAtPath(source, path)
{
    return path.reduce((value, key) =>
    {
        return value?.[key];
    }, source) ?? null;
}

function fieldValue(source, field)
{
    const value = valueAtPath(source, field.path);
    if (!field.each || !Array.isArray(value))
    {
        return value;
    }
    return value.map((entry) =>
    {
        return entry?.[field.each] ?? null;
    });
}

function defaultInputs(parityConfig)
{
    return {
        policy: parityConfig.policy,
        acts: parityConfig.acts,
    };
}

/**
 * Writes a value as canonical JSON: object keys sorted, arrays in order, no whitespace.
 * @param {*} value The JSON-compatible value.
 * @returns {string} The canonical text.
 */
export function CanonicalJson(value)
{
    return JSON.stringify(value, sortKeysReplacer);
}

/**
 * Hashes a run's final state over its canonical JSON.
 * @param {*} state The final state record.
 * @returns {string} The digest.
 */
export function HashState(state)
{
    return createHash(config.hashAlgorithm)
        .update(CanonicalJson(state))
        .digest(config.digestEncoding);
}

/**
 * Reads the class ids from the shipped class list.
 * @param {string} root The repository root.
 * @returns {string[]} The class ids in file order.
 */
export function ReadClassIds(root)
{
    const path = join(root, config.classesPath);
    const classes = JSON.parse(readFileSync(path, config.fileEncoding));
    return classes.map((definition) =>
    {
        return definition.id;
    });
}

/**
 * Lists the runs to record, one per configured seed of each class.
 * @param {object} parityConfig The parity config.
 * @param {string[]} classIds The class ids to cover.
 * @returns {object[]} Runs of classId, seed and inputs.
 */
export function ParityRuns(parityConfig, classIds)
{
    return classIds.flatMap((classId) =>
    {
        const seeds = parityConfig.seeds[classId];
        if (!Array.isArray(seeds) || seeds.length < parityConfig.minRunsPerClass)
        {
            throw new Error(FillMessage(parityConfig.message.noSeeds, {
                [parityConfig.token.classId]: classId,
            }));
        }
        return seeds.map((seed) =>
        {
            return {
                classId,
                seed,
                inputs: defaultInputs(parityConfig),
            };
        });
    });
}

/**
 * Picks the configured fields of a finished run into one snapshot record.
 * @param {object} finished The stats record, final run and RNG counters of a run.
 * @param {object[]} fields The snapshot fields: name, path and optional each.
 * @returns {object} The snapshot keyed by field name.
 */
export function FinalStateSnapshot(finished, fields)
{
    return Object.fromEntries(
        fields.map((field) =>
        {
            return [field.name, fieldValue(finished, field)];
        }),
    );
}

/**
 * Plays one run headless and records its final state hash.
 * @param {object} context The game profile context from loadProfile.
 * @param {object} run The run: classId, seed and optional inputs.
 * @returns {object} The recorded run.
 */
export function RecordRun(context, run)
{
    const inputs = run.inputs ?? defaultInputs(config);
    const finished = SimulateRunWithState(
        context,
        run.classId,
        run.seed,
        inputs.policy,
        { acts: inputs.acts },
    );
    const finalState = FinalStateSnapshot(finished, config.finalState.fields);
    return {
        classId: run.classId,
        seed: run.seed,
        inputs: {
            policy: inputs.policy,
            acts: inputs.acts,
        },
        finalStateHash: HashState(finalState),
    };
}

/**
 * Names the fixture file of a class.
 * @param {string} root The repository root.
 * @param {string} classId The class id.
 * @returns {string} The fixture path.
 */
export function FixturePath(root, classId)
{
    return join(
        root,
        config.fixtureDir,
        `${classId}${config.fileSuffix}`,
    );
}
