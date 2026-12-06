// Feature descriptions: what a status, keyword, tag or effect does in play, and how it scores.
// Game text is what the game already shows players; scoring text comes from the scoring table.
import { state } from './studioState.js';
import { ActiveCustomTags } from '../../../src/model/customTags.js';
import {
    Capitalise,
    EscapeHtml,
    registries,
} from './studioCore.js';
import { TagTriggerSentences } from './effectText.js';
import { TextGroup } from './kit/text.js';
import { DomEvent } from './kit/dom.js';
import { DomIds } from './kit/studioConfig.js';

// Each effect op's ScoreCard part key (src/model/combatPower.js) and scoring.effects weight entry.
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
    gainWard: {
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
    gainCounterStacks: {
        part: 'counter',
        weight: 'counterStack',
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
// Statuses, keywords and tags have player text in the game; effects and costs do not.
// So effects and costs get no "Does" line rather than a gap.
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
const FEATURE_VALUE_SEPARATOR = ':';
const featureInfoText = TextGroup('cardsTab.featureInfo');
const FeatureClass = Object.freeze({
    infoButton: 'info-btn',
    description: 'feature-desc',
    noDescription: 'no-desc',
    scores: 'desc-scores',
});
const TITLE_LINE_BREAK = '\n';
const INFO_BUTTON_SELECTOR = `.${FeatureClass.infoButton}`;
const FEATURE_DESCRIPTION_SELECTOR = `.${FeatureClass.description}`;
const ADD_FEATURE_DESCRIPTION_ID = 'add-feature-desc';
const ADD_FEATURE_SELECT_ID = DomIds.addFeatureSelect;
const ARIA_EXPANDED = 'aria-expanded';
const INFO_BUTTON_LABEL = EscapeHtml(featureInfoText.infoLabel());
const INFO_BUTTON_HTML = `<button type="button" class="${FeatureClass.infoButton}" `
    + `${ARIA_EXPANDED}="false" aria-label="${INFO_BUTTON_LABEL}">`
    + `${EscapeHtml(featureInfoText.infoIcon())}</button>`;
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
        ? featureInfoText.perUnit({ per: entry.per })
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
        bits.push(featureInfoText.flat({ flat: entry.flat }));
    }
    if (Number.isFinite(entry.weight) && entry.weight !== 0)
    {
        bits.push(weightAmountText(entry, unit));
    }
    if (Number.isFinite(entry.multiplier))
    {
        bits.push(featureInfoText.multiplier({ multiplier: entry.multiplier }));
    }
    if (Number.isFinite(entry.pMultiplier))
    {
        bits.push(featureInfoText.positiveShare({ multiplier: entry.pMultiplier }));
    }
    if (Number.isFinite(entry.perN))
    {
        bits.push(featureInfoText.perN({ perN: entry.perN }));
    }
    if (entry.conditional)
    {
        bits.push(featureInfoText.conditional());
    }
    return bits.join(featureInfoText.bitSeparator())
        || featureInfoText.noWeight();
}

function describeStatus(id, scoring)
{
    const status = registryEntry(registries.statuses, id);
    const entry = scoring.statuses?.[id];
    const unit = entry?.target
        ? featureInfoText.perStackTarget({ target: entry.target })
        : featureInfoText.perStack();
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
    const custom = (ActiveCustomTags().tags || []).find(entry => entry.id === id);
    return {
        title: scoring.tags?.[id]?.label || custom?.name || tag?.label || id,
        does: [
            tag?.blurb
                || (custom?.members?.length
                    ? custom.members.join(featureInfoText.bitSeparator())
                    : null),
            ...TagTriggerSentences(id),
        ].filter(Boolean).join(featureInfoText.bitSeparator()) || null,
        entry: scoring.tags?.[id],
    };
}

function describeEffect(id, scoring)
{
    if (id === BONUS_POISE_EFFECT)
    {
        return {
            title: featureInfoText.bonusPoise(),
            does: registryEntry(registries.statuses, BONUS_POISE_STATUS)?.tooltip || null,
            entry: scoring.statuses?.[BONUS_POISE_STATUS],
            unit: featureInfoText.perStackSelf(),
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
        title: featureInfoText.costTitle({ cost: id.toUpperCase() }),
        entry: scoring.costs?.[id],
        unit: featureInfoText.perPoint(),
    };
}

function scoresText(
    entry,
    unit,
    why,
)
{
    if (!entry)
    {
        return null;
    }
    const projection = entry.projection
        ? featureInfoText.projection({ projection: entry.projection })
        : '';
    const whyText = why && `${why}${projection}`;
    return [
        weightText(entry, unit),
        whyText,
    ]
        .filter(Boolean)
        .join(featureInfoText.scoresSeparator());
}

function showsDoes(info)
{
    return Boolean(info?.does) || KINDS_WITH_GAME_TEXT.has(info?.kind);
}

function noDescriptionHtml()
{
    const text = featureInfoText.noDescription();
    return `<span class="${FeatureClass.noDescription}">${text}</span>`;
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
    return `<div><strong>${featureInfoText.does()}</strong> ${does}</div>`;
}

function scoresLineHtml(info)
{
    if (!info.scores)
    {
        return '';
    }
    const label = featureInfoText.scores();
    return `<div><strong>${label}</strong> ${EscapeHtml(info.scores)}</div>`;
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
    if (!info.scores)
    {
        return '';
    }
    const label = featureInfoText.scores();
    return ` <span class="${FeatureClass.scores}">${label} ${EscapeHtml(info.scores)}</span>`;
}

// { kind, title, does, scores, missing } for a status, keyword, tag, effect or cost.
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
        scores: scoresText(
            entry,
            described.unit ?? '',
            why,
        ),
        missing: !does && !why,
    };
}

// The feature a ScoreCard part key scores, described, or null when no feature scores it.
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

// Plain text for a title attribute.
export function FeatureTitleText(info)
{
    if (!info)
    {
        return '';
    }
    const doesLabel = featureInfoText.does();
    const noDescription = featureInfoText.noDescription();
    const doesText = showsDoes(info) && `${doesLabel} ${info.does || noDescription}`;
    const scores = info.scores && `${featureInfoText.scores()} ${info.scores}`;
    return [
        doesText,
        scores,
    ]
        .filter(Boolean)
        .join(TITLE_LINE_BREAK);
}

// The ⓘ button that opens a feature row's hidden description line.
export function InfoButtonHtml()
{
    return INFO_BUTTON_HTML;
}

// The hidden description line an ⓘ button opens.
export function InfoLineHtml(info)
{
    if (!info)
    {
        return '';
    }
    const lines = `${doesLineHtml(info)}${scoresLineHtml(info)}`;
    return `<div class="${FeatureClass.description}" hidden>${lines}</div>`;
}

// One handler for every ⓘ in a container: it opens or closes the line in the same row.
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

// The feature an Add feature value (prefix:key) names, described, or null.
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

// Shows what the picked Add feature option does and scores, under the picker.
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
    const titleText = featureInfoText.addTitle({ title: EscapeHtml(info.title) });
    const title = `<strong>${titleText}</strong>`;
    line.innerHTML = `${title} ${addFeatureDoesHtml(info)}${addFeatureScoresHtml(info)}`;
}
