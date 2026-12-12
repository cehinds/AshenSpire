// The hand-handle driver for the card's text parts (title, keyword line, effect, reminder, footer
// label). Scaling writes the governing text rule's size in points; moving writes its vertical
// offset, in card widths. A section with only global governing gets a rule of its own first.
import {
    GoverningRuleIndex,
    NumberOr,
    OffsetAfter,
    ResolveTextRule,
    RuleForSections,
    RulesInForce,
    NarrowRuleIndex,
    ScaledSize,
    SharedRuleInfo,
} from '../../engineAdapter.js';
import { FacePartById } from '../faceSelection.js';
import { OpenFileRoot } from './contentRoot.js';
import { OnlyThisCardType } from './sharedRule.js';
import config from './textDriver.json' with { type: 'json' };

const { fields } = config;

function cardTypeOf(element)
{
    return element.closest(config.faceSelector)?.dataset[config.cardTypeKey] ?? config.blank;
}

function pushRule(draft, sectionId, cardType)
{
    const rule = RuleForSections(draft, [sectionId], [cardType].filter(Boolean));
    draft[config.rulesListKey].push(rule);
    return rule;
}

// The rule a write goes to: the governing one; a narrow rule for this section and card type when
// the governing one is shared and the switch says so; or a new rule when only global governs.
function ruleToWrite(draft, scope)
{
    const { sectionId, cardType, selectedIds } = scope;
    const index = GoverningRuleIndex(draft, sectionId, cardType);
    if (index < 0)
    {
        return pushRule(draft, sectionId, cardType);
    }
    const shared = SharedRuleInfo(draft, sectionId, cardType, selectedIds);
    if (!shared || !OnlyThisCardType())
    {
        return draft[config.rulesListKey][index];
    }
    const narrow = NarrowRuleIndex(draft, sectionId, cardType);
    return narrow >= 0
        ? draft[config.rulesListKey][narrow]
        : pushRule(draft, sectionId, cardType);
}

function canScale(sectionId)
{
    return RulesInForce().sections.find((section) => section.id === sectionId)?.scalesSize;
}

/** The driver for text parts. */
export const TextDriver = {
    Corners: true,
    Edges: false,
    DragSwitch: config.dragSwitch,
    // Moving a text part writes only its vertical offset.
    VerticalOnly: true,
    // The in-flow lines (keyword, effect, reminder) are the ones the drag switch holds back.
    IsLine: (entry) => Boolean(canScale(entry.partId)),
    Handles: (entry) => FacePartById(entry.partId)?.kind === config.textPartKind
        && entry.partId !== config.boxPartId,
    CanScale: (entry) => Boolean(canScale(entry.partId)),
    async Begin(entry, element, context)
    {
        const file = await OpenFileRoot(config.file, config.rootPath, config.section);
        const draft = file.root()[config.rulesKey];
        const cardType = cardTypeOf(element);
        const scope = {
            sectionId: entry.partId,
            cardType,
            selectedIds: context?.selectedIds ?? [entry.partId],
        };
        const current = ResolveTextRule(entry.partId, cardType, draft);
        const units = RulesInForce().sizeUnits;
        const startSize = NumberOr(
            current[fields.size],
            units.migrateLayerPx * config.ptPerPx,
        );
        const startOffset = NumberOr(current[fields.offsetY], 0);
        const write = (values) =>
        {
            Object.assign(ruleToWrite(draft, scope), values);
            file.changed();
        };
        return {
            Move: (delta, options) =>
            {
                write({ [fields.offsetY]: OffsetAfter(startOffset, delta.y, options?.snapOff) });
            },
            Scale: (factor, options, shift) =>
            {
                const values = {};
                if (canScale(entry.partId))
                {
                    values[fields.size] = ScaledSize(startSize, factor, units);
                }
                if (shift)
                {
                    values[fields.offsetY] = OffsetAfter(startOffset, shift.y, true);
                }
                if (Object.keys(values).length)
                {
                    write(values);
                }
            },
        };
    },
};

async function openTextDraft(entry, element)
{
    const file = await OpenFileRoot(config.file, config.rootPath, config.section);
    return {
        file,
        draft: file.root()[config.rulesKey],
        cardType: cardTypeOf(element),
    };
}

/** Clears the position or the size a text part's governing rule sets; true when it cleared. */
export async function ResetTextPart(entry, element, what)
{
    const { file, draft, cardType } = await openTextDraft(entry, element);
    const index = GoverningRuleIndex(draft, entry.partId, cardType);
    if (index < 0)
    {
        return false;
    }
    const keys = what === config.reset.position
        ? [fields.offsetY]
        : [fields.size, fields.scale];
    const rule = draft[config.rulesListKey][index];
    keys.forEach((key) => delete rule[key]);
    file.changed();
    return true;
}

/** The style fields a text part's rule sets, for Paste style. */
export async function CopyTextStyle(entry, element)
{
    const { draft, cardType } = await openTextDraft(entry, element);
    const rule = ResolveTextRule(entry.partId, cardType, draft);
    return Object.fromEntries(config.styleFields
        .filter((field) => rule[field] !== undefined)
        .map((field) => [field, rule[field]]));
}

/** Writes copied style fields onto the rule a text part's edits go to. */
export async function PasteTextStyle(entry, element, style)
{
    const { file, draft, cardType } = await openTextDraft(entry, element);
    const scope = {
        sectionId: entry.partId,
        cardType,
        selectedIds: [entry.partId],
    };
    Object.assign(ruleToWrite(draft, scope), style);
    file.changed();
}
