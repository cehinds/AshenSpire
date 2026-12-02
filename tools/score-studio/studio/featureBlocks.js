// Checks whether an Active features entry is blocked or a no-op in the engine's combat path.
// The audited table lives in studio/featureBlocks.json; warnings never stop authoring.
import blockConfig from './featureBlocks.json' with { type: 'json' };
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { EscapeHtml } from './studioCore.js';
import { StudioText } from '../studioText.js';

const {
    chip: ChipConfig,
    effects: EffectBlocks,
    keywords: KeywordBlocks,
    kinds: BlockKind,
    statuses: StatusBlocks,
} = blockConfig;

function hasField(record, field)
{
    const value = record?.[field];
    return value !== undefined && value !== null && value !== '';
}

function isRuleBlocked(rule, record)
{
    if (!rule)
    {
        return false;
    }
    if (rule.alwaysBlocked)
    {
        return true;
    }
    const missingAll = (rule.requires || []).some(field => !hasField(record, field));
    const missingAny = Array.isArray(rule.requiresAny)
        && !rule.requiresAny.some(field => hasField(record, field));
    return missingAll || missingAny;
}

function ruleFor(feature)
{
    if (!feature)
    {
        return {
            rule: null,
            record: null,
        };
    }
    if (feature.kind === BlockKind.effect)
    {
        const op = feature.effect?.op ?? feature.key;
        return {
            rule: EffectBlocks[op] || null,
            record: feature.effect || null,
        };
    }
    if (feature.kind === BlockKind.keyword)
    {
        return {
            rule: KeywordBlocks[feature.key] || null,
            record: null,
        };
    }
    if (feature.kind === BlockKind.status)
    {
        return {
            rule: StatusBlocks[feature.key] || null,
            record: feature.effect || null,
        };
    }
    return {
        rule: null,
        record: null,
    };
}

/** Returns the engine warning text for a blocked feature on def, or null when playable. */
export function EngineBlocks(_def, feature)
{
    const { rule, record } = ruleFor(feature);
    if (!isRuleBlocked(rule, record))
    {
        return null;
    }
    return StudioText(rule.reasonKey, { id: feature.effect?.op ?? feature.key });
}

/** Warning chip HTML for an Active features row when EngineBlocks flags it, else empty. */
export function FeatureWarningHtml(def, feature)
{
    const reason = EngineBlocks(def, feature);
    if (!reason)
    {
        return '';
    }
    const badge = EscapeHtml(StudioText(ChipConfig.badgeKey));
    const title = EscapeHtml(StudioText(ChipConfig.titleKey, { reason }));
    return FillTemplate(ChipConfig.template, {
        className: ChipConfig.className,
        title,
        badge,
    });
}
