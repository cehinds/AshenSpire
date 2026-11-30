// tests/checkers/suiteRules.mjs — the rules one `suites` entry in tests/registry.json must keep.
// Headless and engine-free, so Score Studio checks an edited suite with the runner's own lanes.

import { TemplateProblemCodes, TemplateProblems } from './templateRules.mjs';

const NAME_JOINER = ', ';
const PATH_SEPARATOR = '.';
const LANE_PATH = 'lane';
const REASON_PATH = 'reason';
const CONFIGS_PATH = 'configs';
const OFF_PATH = 'criteria.off';

export const SuiteLanes = Object.freeze({
    core: 'core',
    discovered: 'discovered',
    slow: 'slow',
});

// Problem codes; Score Studio shows each through the sentence of the same name in its UI JSON.
export const SuiteProblemCodes = Object.freeze({
    laneUnknown: 'suiteLaneUnknown',
    offNeedsReason: 'suiteOffNeedsReason',
    offItemNeedsReason: 'suiteOffItemNeedsReason',
    configNeedsPath: 'suiteConfigNeedsPath',
    ...TemplateProblemCodes,
});

function hasText(value)
{
    return typeof value === 'string' && value.trim() !== '';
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

function childPath(parentPath, key)
{
    return `${parentPath}${PATH_SEPARATOR}${key}`;
}

export function IsKnownLane(lane)
{
    return Object.values(SuiteLanes).includes(lane);
}

function laneProblems(suite)
{
    if (IsKnownLane(suite.lane))
    {
        return [];
    }
    const lanes = Object.values(SuiteLanes).join(NAME_JOINER);
    return [problem(
        LANE_PATH,
        SuiteProblemCodes.laneUnknown,
        { lanes },
    )];
}

function reasonProblems(suite)
{
    const offWithoutReason = suite.on === false && !hasText(suite.reason);
    return offWithoutReason
        ? [problem(REASON_PATH, SuiteProblemCodes.offNeedsReason)]
        : [];
}

// Each named value must be non-empty text: a reason for an off item, a path for a config.
function blankValueProblems(
    container,
    parentPath,
    code,
)
{
    return Object.entries(container ?? {})
        .filter(([, value]) => !hasText(value))
        .map(([name]) =>
            problem(
                childPath(parentPath, name),
                code,
                { name },
            )
        );
}

/** Every rule one suite breaks, as { path, code, words }; path is relative to the suite. */
// The runner passes the known template and probe ids; Score Studio may leave them out.
export function SuiteProblems(suite, known = {})
{
    const value = suite ?? {};
    return [
        ...laneProblems(value),
        ...reasonProblems(value),
        ...blankValueProblems(
            value.configs,
            CONFIGS_PATH,
            SuiteProblemCodes.configNeedsPath,
        ),
        ...blankValueProblems(
            value.criteria?.off,
            OFF_PATH,
            SuiteProblemCodes.offItemNeedsReason,
        ),
        ...TemplateProblems(value, known),
    ];
}
