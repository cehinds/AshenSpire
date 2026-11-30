// tests/checkers/rewardsRespectPools.mjs — rewards and shops offer only cards their pools allow.
// The game rolls real offers; the allowed pools come from the rewards and shops JSON it reads.

import { createRunState } from '../../src/model/state.js';
import {
    gameProfileRewardOffers,
    gameProfileShopStock,
    IsBonusOption,
} from '../../src/model/gameProfileRewards.js';
import { createRng } from '../../src/model/rng.js';
import {
    ProfileGame,
    SeedList,
    UnlockClassIds,
} from './gameRegistries.mjs';
import { SingleData } from './load.mjs';

const REWARDS_CONFIG = 'rewards';
const SHOPS_CONFIG = 'shops';
const UNLOCKS_CONFIG = 'classUnlocks';
const RUN_ID_PREFIX = 'checker-run-';
const CARD_KIND = 'combatCards';
const COMBAT_SOURCE = 'combat';
const SHOP_SOURCE = 'shop';
const CLASS_LIST_MODE = 'classDeckList';
const COLORLESS_CLASS = 'colorless';
const OFFER_PREFIX = 'checker';
const NAME_SEPARATOR = ' › ';
const DETAIL_JOINER = '; ';

function shopFilterOn(shops)
{
    const filter = shops?.classFilter;
    return !filter || (filter.enabled !== false && filter.combatCards !== false);
}

// The class list a source draws from, or null when the JSON leaves class pools open.
function classList(
    rules,
    classId,
    source,
)
{
    const pools = rules.rewards.classPools;
    if (pools?.enabled !== true || pools.mode !== CLASS_LIST_MODE)
    {
        return null;
    }
    if (source === SHOP_SOURCE && !shopFilterOn(rules.shops))
    {
        return null;
    }
    const list = pools.cardLists?.[classId];
    return Array.isArray(list) && list.length
        ? list
        : null;
}

function poolProblem(
    rules,
    classId,
    source,
    card,
)
{
    const list = classList(
        rules,
        classId,
        source,
    );
    const colorlessAllowed = rules.rewards.classPools?.includeColorlessFallback === true
        && card.class === COLORLESS_CLASS;
    if (list)
    {
        return list.includes(card.id) || colorlessAllowed
            ? ''
            : `${card.id} is not in classPools.cardLists.${classId}`;
    }
    return [classId, COLORLESS_CLASS].includes(card.class)
        ? ''
        : `${card.id} belongs to class ${card.class}`;
}

function cardProblems(
    rules,
    context,
    card,
)
{
    const eligibility = rules.rewards.eligibility ?? {};
    const problems = [poolProblem(
        rules,
        context.classId,
        context.source,
        card,
    )];
    if ((eligibility.excludeCardIds ?? []).includes(card.id))
    {
        problems.push(`${card.id} is in eligibility.excludeCardIds`);
    }
    if (eligibility.combatCards?.skipOwned !== false && context.owned.has(card.id))
    {
        problems.push(`${card.id} is already owned and eligibility.combatCards.skipOwned is on`);
    }
    return problems.filter(Boolean);
}

// A shop shelf size is a count, a [min, max] range, or one of those per category.
function shelfMinimum(shelf)
{
    if (Array.isArray(shelf))
    {
        return Math.min(...shelf);
    }
    return typeof shelf === 'object' && shelf !== null
        ? shelfMinimum(shelf[CARD_KIND] ?? 0)
        : shelf;
}

// A shop's card shelf holds at least the smallest shops.itemsPerCategory card count.
function shopCountProblem(rules, offer)
{
    const minimum = shelfMinimum(rules.shops.itemsPerCategory);
    const held = offer.options.filter(option => option.kind === CARD_KIND).length;
    return held < minimum
        ? `shop holds ${held} card options, fewer than the ${minimum} itemsPerCategory sets`
        : '';
}

// rewards.takeCount is shared by every plain option, so a combat reward counts all but bonuses.
function combatCountProblem(rules, offer)
{
    const minimum = rules.rewards.takeCount;
    const held = offer.options.filter(option => !IsBonusOption(option)).length;
    return held < minimum
        ? `reward holds ${held} plain options, fewer than the ${minimum} takeCount sets`
        : '';
}

function countProblem(
    rules,
    source,
    offer,
)
{
    return source === SHOP_SOURCE
        ? shopCountProblem(rules, offer)
        : combatCountProblem(rules, offer);
}

function offerResult(
    rules,
    context,
    offer,
)
{
    const cards = offer.options
        .filter(option => option.kind === CARD_KIND)
        .map(option => context.registries.cards.get(option.id) ?? { id: option.id });
    const problems = [
        countProblem(
            rules,
            context.source,
            offer,
        ),
        ...cards.flatMap(card =>
            cardProblems(
                rules,
                context,
                card,
            )
        ),
    ].filter(Boolean);
    return {
        name: [
            context.classId,
            context.label,
            `seed ${context.seed}`,
        ].join(NAME_SEPARATOR),
        ok: problems.length === 0,
        detail: problems.join(DETAIL_JOINER),
    };
}

// Meta with enough finished runs to unlock every class in classUnlocks.sequence.
function unlockedMeta(profileId, unlocks)
{
    const completedRunIds = unlocks.sequence.map((unused, index) => `${RUN_ID_PREFIX}${index}`);
    return {
        gameProfileUnlocks: {
            [profileId]: {
                completedRunIds,
            },
        },
    };
}

function freshRun(
    game,
    classId,
    seed,
)
{
    return createRunState({
        seed,
        classId,
        registries: game.registries,
        gameProfile: game.profile,
        profileMeta: game.meta,
    });
}

// The run's own cards, plus any criteria.plantedOwnedCardIds a planted case claims are owned.
function ownedIds(run, criteria)
{
    const runIds = [...(run.deck ?? []), ...(run.sideboard ?? [])]
        .map(card => card?.cardId ?? card?.id ?? card);
    return new Set([...runIds, ...(criteria.plantedOwnedCardIds ?? [])]);
}

function combatOffer(
    game,
    run,
    seed,
    pool,
)
{
    const offerId = [
        OFFER_PREFIX,
        COMBAT_SOURCE,
        pool,
    ].join(NAME_SEPARATOR);
    return gameProfileRewardOffers(
        game.registries,
        run,
        createRng(seed),
        {
            offerId,
            source: COMBAT_SOURCE,
            pool,
        },
    );
}

function combatResults(
    game,
    rules,
    criteria,
    classId,
    seed,
)
{
    return criteria.pools.map((pool) =>
    {
        const run = freshRun(
            game,
            classId,
            seed,
        );
        const offer = combatOffer(
            game,
            run,
            seed,
            pool,
        );
        const context = {
            registries: game.registries,
            classId,
            seed,
            source: COMBAT_SOURCE,
            label: `${COMBAT_SOURCE}:${pool}`,
            owned: ownedIds(run, criteria),
        };
        return offerResult(
            rules,
            context,
            offer,
        );
    });
}

function shopResult(
    game,
    rules,
    criteria,
    classId,
    seed,
)
{
    const run = freshRun(
        game,
        classId,
        seed,
    );
    const stock = gameProfileShopStock(
        game.registries,
        run,
        createRng(seed),
        {
            shopId: criteria.shopId,
        },
    );
    const context = {
        registries: game.registries,
        classId,
        seed,
        source: SHOP_SOURCE,
        label: `${SHOP_SOURCE}:${criteria.shopId}`,
        owned: ownedIds(run, criteria),
    };
    return offerResult(
        rules,
        context,
        stock,
    );
}

function loadGame(profileId, unlocks)
{
    return {
        ...ProfileGame(profileId),
        meta: unlockedMeta(profileId, unlocks),
    };
}

export function Check({ configs, criteria })
{
    const rules = {
        rewards: SingleData(configs, REWARDS_CONFIG),
        shops: SingleData(configs, SHOPS_CONFIG),
    };
    const unlocks = SingleData(configs, UNLOCKS_CONFIG);
    const game = loadGame(criteria.profile, unlocks);
    const narrowed = criteria.classes?.length > 0;
    const classes = narrowed
        ? criteria.classes
        : UnlockClassIds(unlocks);
    const results = [];
    for (const classId of classes)
    {
        for (const seed of SeedList(criteria.seeds))
        {
            results.push(...combatResults(
                game,
                rules,
                criteria,
                classId,
                seed,
            ));
            results.push(shopResult(
                game,
                rules,
                criteria,
                classId,
                seed,
            ));
        }
    }
    return results;
}
