// The hand-handle driver for the card's text parts (title, keyword line, effect, reminder, footer
// label). Scaling writes the governing text rule's size multiplier; moving writes its vertical
// offset, in card widths. A section with only global governing gets a rule of its own first.
import {
    GoverningRuleIndex,
    ResolveTextRule,
    RuleForSections,
    RulesInForce,
    SnapToGrid,
} from '../../engineAdapter.js';
import { FacePartById } from '../faceSelection.js';
import { OpenFileRoot } from './contentRoot.js';
import config from './textDriver.json' with { type: 'json' };

const { fields } = config;

function rounded(value)
{
    return Math.round(value * config.decimals) / config.decimals;
}

function numberOr(value, fallback)
{
    const number = Number(value);
    return value === config.blank || value === undefined || !Number.isFinite(number)
        ? fallback
        : number;
}

function cardTypeOf(element)
{
    return element.closest(config.faceSelector)?.dataset[config.cardTypeKey] ?? config.blank;
}

// The rule a write goes to: the governing one, or a new rule for this section and card type.
function ruleToWrite(draft, sectionId, cardType)
{
    const index = GoverningRuleIndex(draft, sectionId, cardType);
    if (index >= 0)
    {
        return draft[config.rulesListKey][index];
    }
    const rule = RuleForSections(draft, [sectionId], [cardType].filter(Boolean));
    draft[config.rulesListKey].push(rule);
    return rule;
}

function canScale(sectionId)
{
    return RulesInForce().sections.find((section) => section.id === sectionId)?.scalesSize;
}

/** The driver for text parts. */
export const TextDriver = {
    Corners: true,
    Edges: false,
    Handles: (entry) => FacePartById(entry.partId)?.kind === config.textPartKind
        && entry.partId !== config.boxPartId,
    CanScale: (entry) => Boolean(canScale(entry.partId)),
    async Begin(entry, element)
    {
        const file = await OpenFileRoot(config.file, config.rootPath, config.section);
        const draft = file.root()[config.rulesKey];
        const cardType = cardTypeOf(element);
        const current = ResolveTextRule(entry.partId, cardType, draft);
        const startScale = numberOr(current[fields.scale], config.unscaled);
        const startOffset = numberOr(current[fields.offsetY], 0);
        const write = (values) =>
        {
            Object.assign(ruleToWrite(draft, entry.partId, cardType), values);
            file.changed();
        };
        return {
            Move: (delta, options) =>
            {
                write({ [fields.offsetY]: SnapToGrid(startOffset + delta.y, [], options?.snapOff) });
            },
            Scale: (factor, options) =>
            {
                if (!canScale(entry.partId))
                {
                    return;
                }
                const wanted = startScale * factor;
                const steps = options?.snapOff
                    ? wanted
                    : Math.round(wanted / config.scaleStep) * config.scaleStep;
                const clamped = Math.min(config.maxScale, Math.max(config.minScale, steps));
                write({ [fields.scale]: rounded(clamped) });
            },
        };
    },
};
