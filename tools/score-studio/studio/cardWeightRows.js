// The weight rows a card is most edited by, for the Weights view beside the card.
import { ParseUpgradeTag, UpgradeTagLabel } from '../../../src/model/combatPower.js';
import { state } from './studioState.js';
import { EFFECT_SCORE_KEYS } from './featureText.js';
import { CardKindOf, ScoreCardEntry } from './cardModel.js';
import {
    CATEGORY_KEYS,
    WeightEntryIn,
    WeightGroup,
} from './weightRows.js';
import { BuildWeightRow } from './weightRow.js';
import { WeightGroupsShown } from './weightsPanel.js';
import { EscapeHtml } from './studioCore.js';
import { StudioText } from '../studioText.js';

// The weight row a ScoreCard part is scored by, where the part is not named after it.
const SCORE_PART_EFFECT_WEIGHTS = Object.freeze({
    'HP cost': 'loseHp',
    counter: 'counterStack',
    blockBreak: 'blockBreak',
});
const CATEGORY_PART_PREFIX = 'category:';
// The weights most edited for one card are its costs, its card type, then this many features.
const CONTEXT_FEATURE_ROWS = 4;
const HeadText = Object.freeze({
    feature: 'weightsTab.contextHead.feature',
    featureTip: 'weightsTab.contextHead.featureTip',
    points: 'weightsTab.contextHead.points',
    pointsTip: 'weightsTab.contextHead.pointsTip',
    scalar: 'weightsTab.contextHead.scalar',
    scalarTip: 'weightsTab.contextHead.scalarTip',
    surcharge: 'weightsTab.contextHead.surcharge',
    surchargeTip: 'weightsTab.contextHead.surchargeTip',
});
const SENTENCE_CLASS = 'weight-sentence';
const CONTEXT_HEAD_CLASS = 'weight-context-head';
const CONTEXT_HEAD_SELECTOR = `.${CONTEXT_HEAD_CLASS}`;
const HEAD_ELEMENT = 'div';
const ARIA_HIDDEN = 'aria-hidden';
const ARIA_HIDDEN_ON = 'true';
// A weight row's key is "<group>:<id>", as the rows' data-weight-key spells it.
const KEY_SEPARATOR = ':';
const CostPart = Object.freeze({
    sp: 'SP',
    mp: 'MP',
});
const CountPart = Object.freeze({
    'effect count': 'effectCount',
    'drawback count': 'drawbackCount',
});
const EffectOp = Object.freeze({
    applyStatus: 'applyStatus',
    gainBarrier: 'gainBarrier',
    damage: 'damage',
});
const BARRIER_STATUS = 'barrier';
const CostId = Object.freeze({
    sp: 'sp',
    mp: 'mp',
});

function weightKey(group, id)
{
    return `${group}${KEY_SEPARATOR}${id}`;
}

// The weight row an effect op is scored by: its EFFECT_SCORE_KEYS weight, else its own entry.
function effectWeightKey(op)
{
    const weight = EFFECT_SCORE_KEYS[op]?.weight ?? (state.scoring.effects?.[op]
        ? op
        : null);
    return weight
        ? weightKey(WeightGroup.effects, weight)
        : null;
}

function upgradeWeightKey(def, part)
{
    const tags = def.tags || [];
    const upgrade = tags
        .map(ParseUpgradeTag)
        .find((parsed, index) => parsed && UpgradeTagLabel(def.tags[index]) === part);
    return upgrade
        ? weightKey(WeightGroup.upgradeTags, upgrade.family)
        : null;
}

function namedWeightKey(part)
{
    if (state.scoring.keywords?.[part])
    {
        return weightKey(WeightGroup.keywords, part);
    }
    if (state.scoring.tags?.[part])
    {
        return weightKey(WeightGroup.tags, part);
    }
    return null;
}

// The weight row a ScoreCard part is scored by; upgrade parts are named by the card's tags.
function scorePartWeightKey(def, part)
{
    if (part === CostPart.sp || part === CostPart.mp)
    {
        return weightKey(WeightGroup.costs, part.toLowerCase());
    }
    if (part.startsWith(CATEGORY_PART_PREFIX))
    {
        return weightKey(WeightGroup.categories, part.slice(CATEGORY_PART_PREFIX.length));
    }
    if (Object.hasOwn(CountPart, part))
    {
        return weightKey(WeightGroup.rank, CountPart[part]);
    }
    if (state.scoring.statuses?.[part])
    {
        return weightKey(WeightGroup.statuses, part);
    }
    const effectKeys = Object.values(EFFECT_SCORE_KEYS).find((keys) => keys.part === part);
    const effect = SCORE_PART_EFFECT_WEIGHTS[part] || effectKeys?.weight;
    if (effect)
    {
        return weightKey(WeightGroup.effects, effect);
    }
    return namedWeightKey(part) ?? upgradeWeightKey(def, part);
}

function effectRowKey(effect)
{
    if (effect.op === EffectOp.applyStatus)
    {
        return weightKey(WeightGroup.statuses, effect.status);
    }
    return effect.op === EffectOp.gainBarrier
        ? weightKey(WeightGroup.statuses, BARRIER_STATUS)
        : effectWeightKey(effect.op);
}

// Too few feature rows are topped up with the card's largest other score parts.
function topUpFromScoreParts(
    def,
    head,
    features,
)
{
    const parts = Object.entries(ScoreCardEntry(def).parts || {})
        .filter(([, value]) => value)
        .sort((first, second) => Math.abs(second[1]) - Math.abs(first[1]));
    for (const [part] of parts)
    {
        if (features.length >= CONTEXT_FEATURE_ROWS)
        {
            break;
        }
        const key = scorePartWeightKey(def, part);
        if (key && !head.includes(key) && !features.includes(key))
        {
            features.push(key);
        }
    }
}

function headCellHtml(textKey, tipKey)
{
    const tip = EscapeHtml(StudioText(tipKey));
    return `<span title="${tip}">${EscapeHtml(StudioText(textKey))}</span>`;
}

// The column header: the feature cell, then the points, scalar and surcharge cells.
function contextHeadHtml()
{
    const columns = [
        headCellHtml(HeadText.points, HeadText.pointsTip),
        headCellHtml(HeadText.scalar, HeadText.scalarTip),
        headCellHtml(HeadText.surcharge, HeadText.surchargeTip),
    ].join('');
    return headCellHtml(HeadText.feature, HeadText.featureTip)
        + `<span class="${SENTENCE_CLASS}">${columns}<span></span></span>`;
}

function weightContextHead()
{
    const head = document.createElement(HEAD_ELEMENT);
    head.className = CONTEXT_HEAD_CLASS;
    head.setAttribute(ARIA_HIDDEN, ARIA_HIDDEN_ON);
    head.innerHTML = contextHeadHtml();
    return head;
}

// The weights most edited for one card: SP and MP cost, its card type, then damage.
// Then come the weights of its own effects and statuses, in effect order.
export function CardWeightKeys(def)
{
    const head = [
        weightKey(WeightGroup.costs, CostId.sp),
        weightKey(WeightGroup.costs, CostId.mp),
    ];
    const kind = CardKindOf(def);
    if (CATEGORY_KEYS.includes(kind))
    {
        head.push(weightKey(WeightGroup.categories, kind));
    }
    const features = [];
    const effects = def.effects || [];
    if (effects.some((effect) => effect.op === EffectOp.damage))
    {
        features.push(weightKey(WeightGroup.effects, EffectOp.damage));
    }
    for (const effect of effects)
    {
        const key = effectRowKey(effect);
        if (key && !features.includes(key))
        {
            features.push(key);
        }
    }
    if (features.length < CONTEXT_FEATURE_ROWS)
    {
        topUpFromScoreParts(
            def,
            head,
            features,
        );
    }
    return [
        ...head,
        ...features,
    ];
}

// The Weights view's rows beside the card: the main list's rows, staged and synced with them.
export function RenderCardWeightFields(container, def)
{
    const { appliedGroups, groups } = WeightGroupsShown();
    container.replaceChildren();
    for (const key of CardWeightKeys(def))
    {
        const split = key.indexOf(KEY_SEPARATOR);
        const group = groups.find((candidate) => candidate.key === key.slice(0, split));
        const entry = group && WeightEntryIn(
            groups,
            group.key,
            key.slice(split + 1),
        );
        if (!entry)
        {
            continue;
        }
        // One small header over the toggle columns, before the first row that is not a cost.
        if (group.key !== WeightGroup.costs && !container.querySelector(CONTEXT_HEAD_SELECTOR))
        {
            container.append(weightContextHead());
        }
        container.append(BuildWeightRow(
            group,
            entry,
            appliedGroups,
            { compact: true },
        ));
    }
    return container.children.length > 0;
}
