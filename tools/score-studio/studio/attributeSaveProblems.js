// What a derived-stat save is checked against before it is written, shared by Studio and server.
import config from './attributeSaveProblems.json' with { type: 'json' };
import { DanglingStatKeys } from './attributeStatReferences.js';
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

// A stat the table drops while the game's content still names it: the door would refuse the game.
function droppedStatProblems({
    derivedStatRules,
    attributes,
    content,
})
{
    if (!content)
    {
        return [];
    }
    return DanglingStatKeys({
        ...content,
        attributes: attributes ?? content.attributes,
        derivedStatRules,
    }).map(found => (
        {
            path: found.path,
            msg: found.message,
        }
    ));
}

/**
 * The problems in a save: the table's rules, its presentation rows when it has them, and, when
 * `content` (the game's content bundle) is given, a stat the content still uses but the table lost.
 */
export function AttributeSaveProblems({
    derivedStatRules,
    attributes,
    content,
})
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
    const dropped = droppedStatProblems({
        derivedStatRules,
        attributes,
        content,
    });
    return [...ruleProblems, ...presentationProblems, ...dropped];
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
