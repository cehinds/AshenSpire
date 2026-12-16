import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import protocol from '../../src/model/playerSourceContextProtocol.json' with { type: 'json' };
import { authoringPath } from '../art-authoring.mjs';
import {
    PlayerSourceFrame,
    PlayerSourceRulesProblems,
} from '../../src/model/PlayerSourceSelection.js';
import { ResolvePlayerFrameCalibration } from '../../src/model/PlayerFrameCalibration.js';
import { WithPlayerSourceAvailability } from './player-source-availability.mjs';

function hash(bytes)
{
    return createHash(protocol.hashAlgorithm).update(bytes).digest(protocol.hashEncoding);
}

function sameSize(first, second)
{
    return Array.isArray(first) && Array.isArray(second) && first.length === second.length
        && first.every((value, index) => value === second[index]);
}

function exactFullRecord(manifest, path, calibration)
{
    const records = (manifest.entries || []).flatMap(entry => entry.exports || [entry]);
    const matches = records.filter(entry => entry.runtimeId === path);
    return matches.length === 1 && matches.every(entry =>
        entry.sha256 === calibration.exportSha256
        && sameSize(entry.nativeSize || entry.nativeDimensions, calibration.nativeReferenceSize)
        && sameSize(entry.logicalSize || entry.logicalDimensions, calibration.authoredFrame.size)
    );
}

function exactLiteRecord(manifest, path, calibration)
{
    const lite = calibration.rasterVariants.lite;
    const matches = (manifest.entries || []).filter(entry => entry.runtimeId === path);
    return matches.length === 1
        && matches.every(entry =>
            entry.fullSha256 === calibration.exportSha256
            && entry.liteRuntimeId === lite.path && entry.liteSha256 === lite.sha256
            && sameSize(entry.fullNativeSize, calibration.nativeReferenceSize)
            && sameSize(entry.liteNativeSize, lite.nativeSize)
            && sameSize(entry.logicalSize, lite.logicalSize)
        );
}

function verifiedAuthoringMember(path, table, options)
{
    try
    {
        const calibration = ResolvePlayerFrameCalibration(table, path);
        if (!PlayerSourceFrame(path, calibration))
        {
            return null;
        }
        const lite = calibration.rasterVariants.lite;
        const fullManifest = readFileSync(authoringPath(calibration.exportManifest, options));
        const liteManifest = readFileSync(authoringPath(lite.manifest, options));
        const full = readFileSync(authoringPath(path, options));
        const mobile = readFileSync(authoringPath(lite.path, options));
        if (
            !exactFullRecord(JSON.parse(fullManifest), path, calibration)
            || !exactLiteRecord(JSON.parse(liteManifest), path, calibration)
            || hash(full) !== calibration.exportSha256 || hash(mobile) !== lite.sha256
        )
        {
            return null;
        }
        return {
            full: { path, sha256: calibration.exportSha256 },
            lite: { path: lite.path, sha256: lite.sha256 },
            evidence: {
                fullManifest: calibration.exportManifest,
                fullManifestSha256: hash(fullManifest),
                liteManifest: lite.manifest,
                liteManifestSha256: hash(liteManifest),
            },
        };
    }
    catch
    {
        return null;
    }
}

function authoringAvailability(rules, calibration, options)
{
    const sets = {};
    for (const definition of rules.sourceSets || [])
    {
        const members = definition.members.map(path => [
            path,
            verifiedAuthoringMember(path, calibration, options),
        ]);
        if (members.every(([, member]) => member))
        {
            sets[definition.id] = {
                classId: definition.classId,
                verified: true,
                members: Object.fromEntries(members),
            };
        }
    }
    return { mode: protocol.modes.authoring, sets };
}

function authoredTexts(root)
{
    return {
        rules: readFileSync(join(root, protocol.rulesFile)),
        calibration: readFileSync(join(root, protocol.calibrationFile)),
    };
}

/**
 * Captures coherent authored selection/calibration and actual release or local export availability.
 * @param {object} options Separate game and optional explicitly configured authoring roots.
 * @returns {object} Serialized immutable-input payload; no pin or generated files are written.
 */
export function ReadPlayerSourceContextInputs({ root, assetRoot })
{
    const before = authoredTexts(root);
    const rules = JSON.parse(before.rules);
    const calibration = JSON.parse(before.calibration);
    if (PlayerSourceRulesProblems(rules).length)
    {
        throw new Error(protocol.messages.invalid);
    }
    const mode = assetRoot ? protocol.modes.authoring : protocol.modes.release;
    const availability = assetRoot
        ? authoringAvailability(rules, calibration, { root, assetRoot })
        : WithPlayerSourceAvailability(
            root,
            protocol.rulesTable,
            rules,
            new Map([[protocol.calibrationTable, calibration]]),
        ).sourceAvailability;
    const after = authoredTexts(root);
    if (!before.rules.equals(after.rules) || !before.calibration.equals(after.calibration))
    {
        throw new Error(protocol.messages.changed);
    }
    const payload = { mode, rules, calibration, availability };
    return { ...payload, revision: hash(JSON.stringify(payload)) };
}

/**
 * Serves only the read-only production context endpoint, using the server's real authoring mode.
 * @param {object} options Request URL/method, response and resolved server roots.
 * @returns {boolean} Whether this endpoint handled the request.
 */
export function HandlePlayerSourceContextRequest({ urlPath, method, response, root, assetRoot })
{
    if (urlPath !== protocol.endpoint)
    {
        return false;
    }
    try
    {
        if (method !== protocol.method)
        {
            response.writeHead(protocol.http.methodNotAllowed, protocol.headers);
            response.end(JSON.stringify({ error: protocol.messages.method }));
            return true;
        }
        const payload = ReadPlayerSourceContextInputs({ root, assetRoot });
        response.writeHead(protocol.http.ok, protocol.headers);
        response.end(JSON.stringify(payload));
    }
    catch (error)
    {
        response.writeHead(protocol.http.badRequest, protocol.headers);
        response.end(JSON.stringify({ error: error.message }));
    }
    return true;
}
