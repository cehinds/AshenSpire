// tests/checkers/templateRules.mjs — the rules a suite keeps when it runs checker templates.
// It loads no template or probe, so Score Studio can run it; it checks ids only when given them.

import { ExpectedProbeKinds, OracleOptOut, ProbeKind } from './probes/probeIds.mjs';
import TemplateConfig from './templates/templates.json' with { type: 'json' };

const PATH_SEPARATOR = '.';
const TEMPLATE_KEY = 'template';
const CHECK_KEY = 'check';
const PARTS_KEY = 'parts';
const CRITERIA_KEY = 'criteria';
const FIELDS_KEY = 'fields';
const EXPECTED_KEY = 'expected';
const PROBE_KEY = 'probe';
const REASON_KEY = 'reason';
const SUITE_PATH = '';
const RUNNER_KEYS = Object.freeze([
    TEMPLATE_KEY,
    CHECK_KEY,
]);
const ORACLE_TEMPLATES = new Set(TemplateConfig.probes.oracleTemplates);

export const TemplateProblemCodes = Object.freeze({
    needsTemplateOrCheck: 'suiteNeedsTemplateOrCheck',
    partNeedsTemplate: 'suitePartNeedsTemplate',
    templateUnknown: 'suiteTemplateUnknown',
    probeUnknown: 'suiteProbeUnknown',
    expectedNotJson: 'suiteExpectedNotJson',
    oracleNeedsReason: 'suiteOracleNeedsReason',
});

function hasText(value)
{
    return typeof value === 'string' && value.trim() !== '';
}

function isObject(value)
{
    return Boolean(value) && typeof value === 'object';
}

function joinPath(...keys)
{
    return keys.filter(key => key !== SUITE_PATH).join(PATH_SEPARATOR);
}

function problem(
    path,
    code,
    words = {},
)
{
    return {
        path,
        code,
        words,
    };
}

function runnerProblems(suite)
{
    const named = RUNNER_KEYS.filter(key => suite[key] !== undefined);
    return named.length === 1
        ? []
        : [problem(TEMPLATE_KEY, TemplateProblemCodes.needsTemplateOrCheck)];
}

// The suite's own runner and each part, with the path their problems report from.
function pieces(suite)
{
    const parts = Array.isArray(suite.parts)
        ? suite.parts
        : [];
    const own = {
        template: suite.template,
        criteria: suite.criteria,
        path: SUITE_PATH,
        isPart: false,
    };
    return [
        own,
        ...parts.map((part, index) => ({
            template: part?.template,
            criteria: part?.criteria,
            path: joinPath(PARTS_KEY, index),
            isPart: true,
        })),
    ];
}

function templateProblems(piece, known)
{
    const path = joinPath(piece.path, TEMPLATE_KEY);
    if (piece.isPart && !hasText(piece.template))
    {
        return [problem(path, TemplateProblemCodes.partNeedsTemplate)];
    }
    const unknown = known.templates
        && piece.template !== undefined
        && !known.templates.includes(piece.template);
    return unknown
        ? [problem(
            path,
            TemplateProblemCodes.templateUnknown,
            { name: piece.template },
        )]
        : [];
}

// Every `{ probe }` call anywhere in a criteria block, with its path.
function probeCalls(value, path)
{
    if (!isObject(value))
    {
        return [];
    }
    const own = typeof value[PROBE_KEY] === 'string'
        ? [{
            path: joinPath(path, PROBE_KEY),
            id: value[PROBE_KEY],
        }]
        : [];
    const nested = Object.entries(value)
        .flatMap(([key, entry]) => probeCalls(entry, joinPath(path, key)));
    return [
        ...own,
        ...nested,
    ];
}

function probeProblems(piece, known)
{
    if (!known.probes)
    {
        return [];
    }
    return probeCalls(piece.criteria, joinPath(piece.path, CRITERIA_KEY))
        .filter(call => !known.probes.includes(call.id))
        .map(call =>
            problem(
                call.path,
                TemplateProblemCodes.probeUnknown,
                { name: call.id },
            )
        );
}

function fieldOracleProblems(field, fieldPath)
{
    const expectedProbe = field?.expected?.[PROBE_KEY];
    if (ExpectedProbeKinds.includes(ProbeKind(expectedProbe)))
    {
        return [];
    }
    if (field?.oracle !== OracleOptOut)
    {
        const path = joinPath(
            fieldPath,
            EXPECTED_KEY,
            PROBE_KEY,
        );
        return [problem(
            path,
            TemplateProblemCodes.expectedNotJson,
            { name: expectedProbe },
        )];
    }
    return hasText(field.reason)
        ? []
        : [problem(joinPath(fieldPath, REASON_KEY), TemplateProblemCodes.oracleNeedsReason)];
}

// Expected values come from the JSON the game reads, or a pure derive of it, never from the game.
function oracleProblems(piece)
{
    const fields = piece.criteria?.[FIELDS_KEY];
    if (!ORACLE_TEMPLATES.has(piece.template) || !Array.isArray(fields))
    {
        return [];
    }
    const fieldsPath = joinPath(
        piece.path,
        CRITERIA_KEY,
        FIELDS_KEY,
    );
    return fields.flatMap((field, index) =>
        fieldOracleProblems(field, joinPath(fieldsPath, index))
    );
}

/** The template rules one suite breaks; `known` may list the template and probe ids to allow. */
export function TemplateProblems(suite, known = {})
{
    return [
        ...runnerProblems(suite),
        ...pieces(suite).flatMap(piece => [
            ...templateProblems(piece, known),
            ...probeProblems(piece, known),
            ...oracleProblems(piece),
        ]),
    ];
}
