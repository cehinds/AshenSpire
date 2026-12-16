import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from './player-source-availability.json' with { type: 'json' };
import {
    PlayerSourceFrame,
    PlayerSourceRulesProblems,
} from '../../src/model/PlayerSourceSelection.js';
import { ResolvePlayerFrameCalibration } from '../../src/model/PlayerFrameCalibration.js';

function matchingAsset(manifest, path, sha256)
{
    const entry = manifest.assets?.[path]?.[config.manifestTier];
    return Boolean(sha256 && entry?.path === path && entry.sha256 === sha256);
}

function verifiedMember(path, calibration, manifest)
{
    const frame = ResolvePlayerFrameCalibration(calibration, path);
    const lite = frame?.rasterVariants?.lite;
    if (!PlayerSourceFrame(path, frame) || !lite
        || !matchingAsset(manifest, path, frame.exportSha256)
        || !matchingAsset(manifest, lite.path, lite.sha256))
    {
        return null;
    }
    return {
        full: {
            path,
            sha256: frame.exportSha256,
        },
        lite: {
            path: lite.path,
            sha256: lite.sha256,
        },
    };
}

/**
 * Derives a small availability receipt from actual pinned manifest hashes, never URL existence.
 * The caller supplies the manifest fingerprint so source Studio and built games share identity.
 * @param {object} options Rules, calibration table, release pin, manifest and its fingerprint.
 * @returns {object} Only complete verified sets; no manifest payload or geometry duplication.
 */
export function DerivePlayerSourceAvailability({
    rules,
    calibration,
    release,
    manifest,
    manifestSha256,
})
{
    const sets = new Map();
    const definitions = PlayerSourceRulesProblems(rules).length ? [] : rules.sourceSets || [];
    for (const definition of definitions)
    {
        const paths = Array.isArray(definition.members) ? definition.members : [];
        const [, ...duplicates] = rules.sourceSets.filter(entry => entry.id === definition.id);
        const members = paths.map(path => [
            path,
            verifiedMember(path, calibration, manifest),
        ]);
        if (!release.tag || !release.packs?.[config.manifestTier]?.sha256
            || !manifestSha256 || !paths.length || duplicates.length
            || new Set(paths).size !== paths.length || members.some(([, member]) => !member))
        {
            continue;
        }
        sets.set(definition.id, {
            classId: definition.classId,
            verified: true,
            members: Object.fromEntries(members),
        });
    }
    return {
        releaseTag: release.tag,
        packSha256: release.packs?.[config.manifestTier]?.sha256,
        manifestSha256,
        sets: Object.fromEntries(sets),
    };
}

/**
 * Adds deterministic release availability to the generated rules, leaving authored JSON untouched.
 * @param {string} root Repository containing the actual release pin and derived asset manifest.
 * @param {string} name Content table currently being compiled.
 * @param {object} rules Parsed authored table.
 * @param {Map} parsed Earlier compiled tables.
 * @returns {object} Original table or rules plus a generated-only availability receipt.
 */
export function WithPlayerSourceAvailability(root, name, rules, parsed)
{
    if (name !== config.rulesTable)
    {
        return rules;
    }
    const [problem] = PlayerSourceRulesProblems(rules);
    if (problem)
    {
        throw new Error(problem);
    }
    const manifest = JSON.parse(readFileSync(join(root, config.manifestFile)));
    const manifestSha256 = createHash(config.hashAlgorithm)
        .update(JSON.stringify(manifest)).digest(config.hashEncoding);
    const sourceAvailability = DerivePlayerSourceAvailability({
        rules,
        calibration: parsed.get(config.calibrationTable),
        release: JSON.parse(readFileSync(join(root, config.releaseFile))),
        manifest,
        manifestSha256,
    });
    return { ...rules, sourceAvailability };
}

/** Returns an exact source-rules save error before any file write or generated rebuild. */
export function PlayerSourceRulesSaveProblem(path, text)
{
    if (!IsPlayerSourceRulesPath(path))
    {
        return null;
    }
    const [problem] = PlayerSourceRulesProblems(JSON.parse(text));
    return problem;
}

/** Matches only the configured source-selection rules file's canonical repository identity. */
export function IsPlayerSourceRulesPath(path)
{
    return path === config.rulesFile;
}
