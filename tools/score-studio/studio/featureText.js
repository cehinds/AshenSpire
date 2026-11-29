// Feature descriptions: what a status, keyword, tag or effect does in play, and how it scores.
// Game text is what the game already shows players; scoring text comes from the scoring table.
import { state } from './studioState.js';
import {
    Capitalise,
    EscapeHtml,
    registries,
} from './studioCore.js';
import { DomEvent } from './kit/dom.js';
import { DomIds } from './kit/studioConfig.js';

// ScoreCard part key (src/model/combatPower.js) and scoring.effects weight entry
// for each effect op.
export const EFFECT_SCORE_KEYS = Object.freeze({
    damage: {
        part: 'damage',
        weight: 'damage',
    },
    block: {
        part: 'block',
        weight: 'block',
    },
    ward: {
        part: 'block',
        weight: 'block',
    },
    restorePoise: {
        part: 'block',
        weight: 'block',
    },
    poiseDamage: {
        part: 'poise',
        weight: 'poiseDamage',
    },
    draw: {
        part: 'draw',
        weight: 'draw',
    },
    heal: {
        part: 'heal',
        weight: 'heal',
    },
    discard: {
        part: 'discard',
        weight: 'discard',
    },
    restoreStamina: {
        part: 'SP restore',
        weight: 'restoreStamina',
    },
    gainEnergy: {
        part: 'SP restore',
        weight: 'restoreStamina',
    },
    restoreMana: {
        part: 'MP restore',
        weight: 'restoreMana',
    },
    removeStatus: {
        part: 'cleanse',
        weight: 'removeStatus',
    },
    applyReflect: {
        part: 'reflect',
        weight: 'applyReflect',
    },
    pullEnemy: {
        part: 'pull',
        weight: 'pullEnemy',
    },
    swapRows: {
        part: 'pull',
        weight: 'pullEnemy',
    },
    moveEngagement: {
        part: 'move',
        weight: 'moveEngagement',
    },
});
const FeatureKind = Object.freeze({
    status: 'status',
    keyword: 'keyword',
    tag: 'tag',
    effect: 'effect',
    cost: 'cost',
});
// Statuses, keywords and tags have player text in the game; effects and costs do not, so they
// get no "Does" line rather than a gap.
const KINDS_WITH_GAME_TEXT = new Set([
    FeatureKind.status,
    FeatureKind.keyword,
    FeatureKind.tag,
]);
// The prefix of an Add feature value (prefix:key) and the feature kind it names.
const FEATURE_VALUE_KINDS = Object.freeze({
    effect: FeatureKind.effect,
    status: FeatureKind.status,
    kw: FeatureKind.keyword,
    tag: FeatureKind.tag,
});
const COST_PART_KEYS = new Set([
    'SP',
    'MP',
]);
const BONUS_POISE_EFFECT = 'gainBarrier';
const BONUS_POISE_STATUS = 'barrier';
const BONUS_POISE_TITLE = 'Gain Bonus Poise';
const PER_STACK_UNIT = ' per stack';
const SELF_PER_STACK_UNIT = ' per stack (self)';
const PER_POINT_UNIT = ' per point';
const COST_TITLE_SUFFIX = ' cost';
const NO_DESCRIPTION = 'No description yet';
const NO_WEIGHT = 'no weight';
const CONDITIONAL_TEXT = 'conditional';
const POSITIVE_SCORE_TEXT = "of the card's positive score";
const WEIGHT_BIT_SEPARATOR = ', ';
const SCORES_SEPARATOR = ' · ';
const FEATURE_VALUE_SEPARATOR = ':';
const DOES_LABEL = 'Does:';
const SCORES_LABEL = 'Scores:';
const INFO_BUTTON_SELECTOR = '.info-btn';
const FEATURE_DESCRIPTION_SELECTOR = '.feature-desc';
const ADD_FEATURE_DESCRIPTION_ID = 'add-feature-desc';
const ADD_FEATURE_SELECT_ID = DomIds.addFeatureSelect;
const ARIA_EXPANDED = 'aria-expanded';
const INFO_BUTTON_HTML = '<button type="button" class="info-btn" aria-expanded="false" '
    + 'aria-label="What this does">ⓘ</button>';
const TAG_INFO = new Map(
    (Array.isArray(registries.tags)
        ? registries.tags
        : [])
        .map(tag => [
            tag.id,
            tag,
        ]),
);
const FEATURE_DESCRIBERS = new Map([
    [
        FeatureKind.status,
        describeStatus,
    ],
    [
        FeatureKind.keyword,
        describeKeyword,
    ],
    [
        FeatureKind.tag,
        describeTag,
    ],
    [
        FeatureKind.effect,
        describeEffect,
    ],
    [
        FeatureKind.cost,
        describeCost,
    ],
]);

function registryEntry(registry, id)
{
    try
    {
        return registry?.has?.(id)
            ? registry.get(id)
            : null;
    }
    catch
    {
        return null;
    }
}

function weightAmountText(entry, unit)
{
    const perText = entry.per
        ? ` per ${entry.per}`
        : unit;
    return `${entry.weight}${perText}`;
}

function weightText(entry, unit = '')
{
    if (!entry)
    {
        return '';
    }
    const bits = [];
    if (Number.isFinite(entry.flat))
    {
        bits.push(`flat ${entry.flat}`);
    }
    if (Number.isFinite(entry.weight) && entry.weight !== 0)
    {
        bits.push(weightAmountText(entry, unit));
    }
    if (Number.isFinite(entry.multiplier))
    {
        bits.push(`×${entry.multiplier}`);
    }
    if (Number.isFinite(entry.pMultiplier))
    {
        bits.push(`×${entry.pMultiplier} ${POSITIVE_SCORE_TEXT}`);
    }
    if (Number.isFinite(entry.perN))
    {
        bits.push(`${entry.perN} each`);
    }
    if (entry.conditional)
    {
        bits.push(CONDITIONAL_TEXT);
    }
    return bits.join(WEIGHT_BIT_SEPARATOR) || NO_WEIGHT;
}

function describeStatus(id, scoring)
{
    const status = registryEntry(registries.statuses, id);
    const entry = scoring.statuses?.[id];
    const unit = entry?.target
        ? `${PER_STACK_UNIT} (${entry.target})`
        : PER_STACK_UNIT;
    return {
        title: status?.name || Capitalise(id),
        does: status?.tooltip || null,
        entry,
        unit,
    };
}

function describeKeyword(id, scoring)
{
    const keyword = registryEntry(registries.keywords, id);
    return {
        title: keyword?.name || Capitalise(id),
        does: keyword?.tooltip || null,
        entry: scoring.keywords?.[id],
    };
}

function describeTag(id, scoring)
{
    const tag = TAG_INFO.get(id);
    return {
        title: scoring.tags?.[id]?.label || tag?.label || id,
        does: tag?.blurb || null,
        entry: scoring.tags?.[id],
    };
}

function describeEffect(id, scoring)
{
    if (id === BONUS_POISE_EFFECT)
    {
        return {
            title: BONUS_POISE_TITLE,
            does: registryEntry(registries.statuses, BONUS_POISE_STATUS)?.tooltip || null,
            entry: scoring.statuses?.[BONUS_POISE_STATUS],
            unit: SELF_PER_STACK_UNIT,
        };
    }
    const keys = EFFECT_SCORE_KEYS[id];
    return {
        title: Capitalise(id),
        entry: scoring.effects?.[keys?.weight || id],
    };
}

function describeCost(id, scoring)
{
    return {
        title: `${id.toUpperCase()}${COST_TITLE_SUFFIX}`,
        entry: scoring.costs?.[id],
        unit: PER_POINT_UNIT,
    };
}

function scoresText(entry, unit, why)
{
    if (!entry)
    {
        return null;
    }
    const projection = entry.projection
        ? ` (${entry.projection})`
        : '';
    const whyText = why && `${why}${projection}`;
    return [
        weightText(entry, unit),
        whyText,
    ]
        .filter(Boolean)
        .join(SCORES_SEPARATOR);
}

function showsDoes(info)
{
    return Boolean(info?.does) || KINDS_WITH_GAME_TEXT.has(info?.kind);
}

function noDescriptionHtml()
{
    return `<span class="no-desc">${NO_DESCRIPTION}</span>`;
}

function doesLineHtml(info)
{
    if (!showsDoes(info))
    {
        return '';
    }
    const does = info.does
        ? EscapeHtml(info.does)
        : noDescriptionHtml();
    return `<div><strong>${DOES_LABEL}</strong> ${does}</div>`;
}

function scoresLineHtml(info)
{
    return info.scores
        ? `<div><strong>${SCORES_LABEL}</strong> ${EscapeHtml(info.scores)}</div>`
        : '';
}

function addFeatureDoesHtml(info)
{
    if (info.does)
    {
        return EscapeHtml(info.does);
    }
    return showsDoes(info)
        ? noDescriptionHtml()
        : '';
}

function addFeatureScoresHtml(info)
{
    return info.scores
        ? ` <span class="desc-scores">${SCORES_LABEL} ${EscapeHtml(info.scores)}</span>`
        : '';
}

/**
 * { kind, title, does, scores, missing } for one feature:
 * a status, keyword, tag, effect or cost.
 */
export function DescribeFeature(kind, id)
{
    const describer = FEATURE_DESCRIBERS.get(kind);
    const described = describer
        ? describer(id, state.scoring)
        : {};
    const title = described.title ?? id;
    const does = described.does ?? null;
    const entry = described.entry ?? null;
    const why = entry?.why || '';
    return {
        kind,
        title,
        does,
        scores: scoresText(entry, described.unit ?? '', why),
        missing: !does && !why,
    };
}

/** The feature a ScoreCard part key scores, described, or null when no feature scores it. */
export function DescribePartKey(key)
{
    const scoring = state.scoring;
    if (scoring.statuses?.[key])
    {
        return DescribeFeature(FeatureKind.status, key);
    }
    if (scoring.keywords?.[key])
    {
        return DescribeFeature(FeatureKind.keyword, key);
    }
    if (scoring.tags?.[key])
    {
        return DescribeFeature(FeatureKind.tag, key);
    }
    if (COST_PART_KEYS.has(key))
    {
        return DescribeFeature(FeatureKind.cost, key.toLowerCase());
    }
    const op = Object.keys(EFFECT_SCORE_KEYS).find(candidate =>
        EFFECT_SCORE_KEYS[candidate].part === key
    );
    return op
        ? DescribeFeature(FeatureKind.effect, op)
        : null;
}

/** Plain text for a title attribute. */
export function FeatureTitleText(info)
{
    if (!info)
    {
        return '';
    }
    const doesText = showsDoes(info) && `${DOES_LABEL} ${info.does || NO_DESCRIPTION}`;
    const scores = info.scores && `${SCORES_LABEL} ${info.scores}`;
    return [
        doesText,
        scores,
    ]
        .filter(Boolean)
        .join('\n');
}

/** The ⓘ button that opens a feature row's hidden description line. */
export function InfoButtonHtml()
{
    return INFO_BUTTON_HTML;
}

/** The hidden description line an ⓘ button opens. */
export function InfoLineHtml(info)
{
    if (!info)
    {
        return '';
    }
    return `<div class="feature-desc" hidden>${doesLineHtml(info)}${scoresLineHtml(info)}</div>`;
}

/** One handler for every ⓘ in a container: it opens or closes the line in the same row. */
export function WireInfoButtons(container, rowSelector)
{
    container.addEventListener(DomEvent.Click, event =>
    {
        const button = event.target.closest(INFO_BUTTON_SELECTOR);
        if (!button)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const line = button.closest(rowSelector)?.querySelector(FEATURE_DESCRIPTION_SELECTOR);
        if (!line)
        {
            return;
        }
        line.hidden = !line.hidden;
        button.setAttribute(ARIA_EXPANDED, String(!line.hidden));
    });
}

/** The feature an Add feature value (prefix:key) names, described, or null. */
export function FeatureValueInfo(value)
{
    if (!value)
    {
        return null;
    }
    const separatorIndex = value.indexOf(FEATURE_VALUE_SEPARATOR);
    const prefix = value.slice(0, separatorIndex);
    const key = value.slice(separatorIndex + 1);
    const kind = FEATURE_VALUE_KINDS[prefix];
    return kind
        ? DescribeFeature(kind, key)
        : null;
}

/** Shows what the picked Add feature option does and scores, under the picker. */
export function RenderAddFeatureDescription()
{
    const line = document.getElementById(ADD_FEATURE_DESCRIPTION_ID);
    if (!line)
    {
        return;
    }
    const info = FeatureValueInfo(document.getElementById(ADD_FEATURE_SELECT_ID).value);
    if (!info)
    {
        line.textContent = '';
        return;
    }
    const title = `<strong>${EscapeHtml(info.title)}.</strong>`;
    line.innerHTML = `${title} ${addFeatureDoesHtml(info)}${addFeatureScoresHtml(info)}`;
}
