// The "Edit this rule" row a rules-driven picker offers: opens Game rules at the option's entry.
import ruleLinks from '../config/ruleLinks.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ResolveRuleLink } from '../../ruleLinks.js';

const NO_OPTIONS = Object.freeze({});
const NAVIGATION_MODULE = '../../fieldMenuNavigation.js';

// Loaded on click so a picker never pulls the whole Game rules editor in with it.
async function openRule(link)
{
    const { OpenGameRules } = await import(NAVIGATION_MODULE);
    await OpenGameRules(link.section, link.entry);
}

/** The picker ids the trigger pickers use. */
export const RulePickerIds = ruleLinks.ids;

/** ValuePicker options holding the Edit this rule row, or none when the picker has no rule. */
export function RuleActionOptions(pickerId, value)
{
    const link = ResolveRuleLink(pickerId, value);
    if (!link)
    {
        return NO_OPTIONS;
    }
    return {
        action: {
            label: StudioText(ruleLinks.textKey),
            run: () => openRule(link),
        },
    };
}
