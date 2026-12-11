// The `hitReaction` field check: a combat feel rule is judged by the same validator the game
// build uses (src/model/hitReaction.js), so a bad block shows red on the rule's own field.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { HitReactionIssues } from '../../../../src/model/hitReaction.js';
import { GetFieldValue } from '../fieldPaths.js';
import { RegisterFieldCheck } from './fieldChecks.js';
import config from './hitReactionCheck.json' with { type: 'json' };

export const HIT_REACTION_CHECK = config.checkName;

function catalogOf(store)
{
    return GetFieldValue(store.Root(config.catalogFile), config.catalogPath);
}

function pathOf(message, rule, catalog)
{
    const lengthMessage = FillTemplate(catalog.issues.ruleMs, { rule: rule.id });
    return message === lengthMessage
        ? config.lengthPath
        : config.blocksPath;
}

/** The problems of one rule, each { path, message } under the field it belongs to. */
export function HitReactionProblems(rule, catalog)
{
    if (!catalog)
    {
        return [];
    }
    return HitReactionIssues([rule], catalog).map((message) => ({
        path: pathOf(message, rule, catalog),
        message,
    }));
}

RegisterFieldCheck(
    HIT_REACTION_CHECK,
    (entryValue, context) =>
    {
        const isRule = Array.isArray(entryValue?.[config.ruleBlocksKey])
            || entryValue?.[config.ruleIdKey] !== undefined;
        return isRule
            ? HitReactionProblems(entryValue, catalogOf(context.store))
            : [];
    },
    (context) => context.store.Load(config.catalogFile),
);
