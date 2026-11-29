// The weight rows a card is most edited by, for the Weights view beside the card.
import { ParseUpgradeTag, UpgradeTagLabel } from '../../../src/model/combatPower.js';
import { state } from './studioState.js';
import { EFFECT_SCORE_KEYS } from './featureText.js';
import { CardKindOf, ScoreCardEntry } from './cardModel.js';
import { CATEGORY_KEYS, WeightEntryIn } from './weightRows.js';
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
// The weights most edited for one card (owner, 2026-11-26): its costs, its card type, then up to
// this many feature rows.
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

// The weight row each effect op is scored by: its EFFECT_SCORE_KEYS weight, else an effects entry
// of its own name.
function effectWeightKey(op)
{
    const weight = EFFECT_SCORE_KEYS[op]?.weight ?? (state.scoring.effects?.[op]
        ? op
        : null);
    return weight
        ? `effects:${weight}`
        : null;
}

function upgradeWeightKey(def, part)
{
    const tags = def.tags || [];
    const upgrade = tags
        .map(ParseUpgradeTag)
        .find((parsed, index) => parsed && UpgradeTagLabel(def.tags[index]) === part);
    return upgrade
        ? `upgradeTags:${upgrade.family}`
        : null;
}

function namedWeightKey(part)
{
    if (state.scoring.keywords?.[part])
    {
        return `keywords:${part}`;
    }
    if (state.scoring.tags?.[part])
    {
        return `tags:${part}`;
    }
    return null;
}

// The weight row a ScoreCard part is scored by, for one card (upgrade parts are named by the
// card's tags).
function scorePartWeightKey(def, part)
{
    if (part === 'SP' || part === 'MP')
    {
        return `costs:${part.toLowerCase()}`;
    }
    if (part.startsWith(CATEGORY_PART_PREFIX))
    {
        return `categories:${part.slice(CATEGORY_PART_PREFIX.length)}`;
    }
    if (part === 'effect count')
    {
        return 'rank:effectCount';
    }
    if (part === 'drawback count')
    {
        return 'rank:drawbackCount';
    }
    if (state.scoring.statuses?.[part])
    {
        return `statuses:${part}`;
    }
    const effectKeys = Object.values(EFFECT_SCORE_KEYS).find((keys) => keys.part === part);
    const effect = SCORE_PART_EFFECT_WEIGHTS[part] || effectKeys?.weight;
    if (effect)
    {
        return `effects:${effect}`;
    }
    return namedWeightKey(part) ?? upgradeWeightKey(def, part);
}

function effectRowKey(effect)
{
    if (effect.op === 'applyStatus')
    {
        return `statuses:${effect.status}`;
    }
    return effect.op === 'gainBarrier'
        ? 'statuses:barrier'
        : effectWeightKey(effect.op);
}

// Fewer than CONTEXT_FEATURE_ROWS feature rows are topped up with the card's largest other score
// parts.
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

// The weights most edited for one card: SP and MP cost, its card type, damage, then what its own
// effects and statuses are multiplied by in effect order.
export function CardWeightKeys(def)
{
    const head = [
        'costs:sp',
        'costs:mp',
    ];
    const kind = CardKindOf(def);
    if (CATEGORY_KEYS.includes(kind))
    {
        head.push(`categories:${kind}`);
    }
    const features = [];
    const effects = def.effects || [];
    if (effects.some((effect) => effect.op === 'damage'))
    {
        features.push('effects:damage');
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
    const head = document.createElement('div');
    head.className = 'weight-context-head';
    head.setAttribute('aria-hidden', 'true');
    head.innerHTML = contextHeadHtml();
    return head;
}

// The Weights view's rows beside the card: the same rows as the main list (staged, synced with
// their twins).
export function RenderCardWeightFields(container, def)
{
    const { appliedGroups, groups } = WeightGroupsShown();
    container.replaceChildren();
    for (const key of CardWeightKeys(def))
    {
        const split = key.indexOf(':');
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
        if (group.key !== 'costs' && !container.querySelector('.weight-context-head'))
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
