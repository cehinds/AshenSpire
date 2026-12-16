import protocol from '../../model/playerSourceContextProtocol.json' with { type: 'json' };
import { playerPlacementRules } from '../../content/generated/playerPlacementRules.js';
import { playerFrameCalibration } from '../../content/generated/playerFrameCalibration.js';
import { sha256Hex } from '../../model/sha256.js';
import { PlayerSourceRulesProblems } from '../../model/PlayerSourceSelection.js';

function record(value)
{
    return Boolean(value) && typeof value === protocol.objectType && !Array.isArray(value);
}

function validInputs(payload)
{
    const table = payload?.calibration;
    const calibrationShape = record(table) && record(table.defaults) && record(table.families)
        && record(table.frames) && Object.keys(table.frames).length;
    return record(payload?.rules) && !PlayerSourceRulesProblems(payload.rules).length
        && record(payload.rules.heldPoseSelections) && record(payload.rules.sourceSelections)
        && typeof payload.rules.sourceSelections.enabled === protocol.booleanType
        && calibrationShape && record(payload.availability?.sets)
        && typeof payload.revision === protocol.stringType && payload.revision.length
        && Object.values(protocol.modes).includes(payload.mode);
}

function compiledInputs()
{
    return {
        mode: protocol.modes.release,
        rules: playerPlacementRules,
        calibration: playerFrameCalibration,
        availability: playerPlacementRules.sourceAvailability,
    };
}

/**
 * Reads authoring inputs even when compiled intent is false, otherwise retains compiled release data.
 * @param {object} options Optional production fetch dependency and abort signal.
 * @returns {Promise<object>} One coherent serialized rules/calibration/availability revision.
 */
export async function ReadPlayerSourceInputs({ fetchImpl = globalThis.fetch, signal } = {})
{
    try
    {
        const response = await fetchImpl(protocol.endpoint, { signal });
        if (response?.ok)
        {
            const payload = await response.json();
            if (validInputs(payload))
            {
                return structuredClone(payload);
            }
        }
    }
    catch
    {
        if (signal?.aborted)
        {
            throw signal.reason;
        }
    }
    const payload = structuredClone(compiledInputs());
    return {
        ...payload,
        revision: await sha256Hex(new TextEncoder().encode(JSON.stringify(payload))),
    };
}
