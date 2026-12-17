// Finds the Game rules section and entry that define a rules-driven picker's option.
import cardModel from './cardModel.json' with { type: 'json' };
import ruleLinks from './workspace/config/ruleLinks.json' with { type: 'json' };

const { targets } = cardModel;
const NO_ENTRY = null;

function targetTagOf(value)
{
    const candidates = targets.tagsByTarget[value]
        ?? (value === targets.default
            ? targets.singleTags
            : []);
    return candidates.find((tag) => tag.startsWith(ruleLinks.targetTagPrefix)) ?? NO_ENTRY;
}

const ENTRY_RESOLVERS = Object.freeze({ targetTag: targetTagOf });

function entryOf(link, value)
{
    if (link.entryFrom)
    {
        return ENTRY_RESOLVERS[link.entryFrom](value);
    }
    const hasValue = value !== null && value !== undefined && value !== '';
    if (!link.entry || !hasValue)
    {
        return NO_ENTRY;
    }
    return link.entry.replaceAll(ruleLinks.valueToken, String(value));
}

/** The { section, entry } that defines this picker's option, or null when it has no rule. */
export function ResolveRuleLink(pickerId, value)
{
    const ownId = ruleLinks.aliases[pickerId] ?? pickerId;
    const link = ruleLinks.pickers[ownId];
    if (!link)
    {
        return null;
    }
    return {
        section: link.section,
        entry: entryOf(link, value),
    };
}
