// What a derived-stat save is checked against before it is written, shared by Studio and server.
import config from './attributeSaveProblems.json' with { type: 'json' };
import {
    derivedStatPresentationProblems,
    derivedStatRuleProblems,
} from '../../../src/model/derivedStats.js';

const NONE = 0;

function attributeIdsOf(attributes)
{
    if (!Array.isArray(attributes))
    {
        return undefined;
    }
    return attributes.map(attribute => attribute.id);
}

/** The problems in a save: the table's rules, and its presentation rows when it has them. */
export function AttributeSaveProblems({ derivedStatRules, attributes })
{
    if (derivedStatRules === undefined)
    {
        return [];
    }
    const ruleProblems = derivedStatRuleProblems(derivedStatRules, {
        attributeIds: attributeIdsOf(attributes),
    });
    const presentationProblems = derivedStatRules.presentation
        ? derivedStatPresentationProblems(derivedStatRules)
        : [];
    return [...ruleProblems, ...presentationProblems];
}

function problemText(problem)
{
    return [problem.path, problem.msg].join(config.pathSeparator);
}

/** The first few problems as one line, with a count of the rest. */
export function ProblemSummary(problems)
{
    const listed = problems.slice(NONE, config.summaryLimit).map(problemText);
    const hidden = problems.length - listed.length;
    const more = hidden > NONE
        ? config.moreSuffix.replace(config.countToken, hidden)
        : '';
    return listed.join(config.problemSeparator) + more;
}
