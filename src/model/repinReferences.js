// What a run still holds open (unclaimed offers, shop shelves, milestone and ability drafts, event
// nodes) that today's profile no longer resolves; a re-pin with any of these is refused.
import { gameProfileRewardPools } from './gameProfileRewards.js';
import { CARD_COPY_SOURCE } from './cardCopyService.js';

const CARD_REWARD_KIND = 'cards';
const RELIC_REWARD_KIND = 'relic';

function unclaimedOptions(offer)
{
    if (!offer || offer.claimed !== null || !Array.isArray(offer.options))
    {
        return [];
    }
    const taken = Array.isArray(offer.taken)
        ? offer.taken
        : [];
    return offer.options.filter((_option, index) => !taken.includes(index));
}

// Each unclaimed option is checked the way a claim checks it; kinds no pool holds are not pooled.
function rewardOfferProblems(registries, run)
{
    const claimPools = gameProfileRewardPools(registries, run, { claim: true });
    const problems = [];
    for (const [offerId, offer] of Object.entries(run.gameProfileRewardOffers || {}))
    {
        if (offer?.source === CARD_COPY_SOURCE)
        {
            continue;
        }
        for (const option of unclaimedOptions(offer))
        {
            const pool = claimPools[option?.kind];
            if (pool && !pool.includes(option.id))
            {
                problems.push(`offer ${offerId} option ${option.kind} '${option.id}'`);
            }
        }
    }
    return problems;
}

function blacksmithStockProblems(registries, run)
{
    const stock = run.shopStock;
    if (!stock || typeof stock !== 'object')
    {
        return [];
    }
    const armaments = registries.equipment.armaments || [];
    const weaponArts = gameProfileRewardPools(registries, run, { claim: true }).weaponArts || [];
    const missingArmaments = (stock.armaments || [])
        .filter((row) => !armaments.some((piece) => piece.id === row?.id))
        .map((row) => `shop armament '${row?.id}'`);
    const missingArts = (stock.weaponArts || [])
        .filter((row) => !weaponArts.includes(row?.id))
        .map((row) => `shop weapon art '${row?.id}'`);
    return [
        ...missingArmaments,
        ...missingArts,
    ];
}

function missingIds(ids, registry, label)
{
    return (Array.isArray(ids) ? ids : [])
        .filter((id) => !registry.has(id))
        .map((id) => `${label} '${id}'`);
}

function draftProblems(registries, run)
{
    const problems = [];
    for (const offer of Object.values(run.classMilestoneOffers || {}))
    {
        if (offer?.rewardKind === CARD_REWARD_KIND)
        {
            problems.push(...missingIds(offer.options, registries.cards, 'milestone card'));
        }
        if (offer?.rewardKind === RELIC_REWARD_KIND)
        {
            problems.push(...missingIds(offer.options, registries.relics, 'milestone relic'));
        }
    }
    for (const offer of Object.values(run.abilityOffers || {}))
    {
        problems.push(...missingIds(offer?.cardIds, registries.cards, 'ability card'));
    }
    return problems;
}

function eventNodeProblems(registries, run)
{
    const nodes = Object.values(run.mapGraph?.nodes || {});
    return nodes
        .map((node) => node?.resolved?.eventId)
        .filter((eventId) => typeof eventId === 'string' && !registries.events.has(eventId))
        .map((eventId) => `map event '${eventId}'`);
}

export function RepinReferenceProblems(registries, run)
{
    return [
        ...rewardOfferProblems(registries, run),
        ...blacksmithStockProblems(registries, run),
        ...draftProblems(registries, run),
        ...eventNodeProblems(registries, run),
    ];
}
