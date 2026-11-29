// The stance bonus a card gives itself when played (Attack, Prepared damage; Defend, Counter Block),
// read for a face outside combat. A face takes it only when its rules carry the opt-in key.
import {
    AttackDamageMultiplier,
    BlockGainMultiplier,
} from './stanceBenefitsRead.js';
import { stanceRatingBonus } from './stanceRules.js';

const FACE_OWN_STANCE_KEY = 'faceOwnStanceBonus';
const RATING_CHANNELS = Object.freeze([
    'ar',
    'pr',
    'dr',
]);
const NO_RATING = Object.freeze(Object.fromEntries(RATING_CHANNELS.map((channel) => [channel, 0])));
const NO_OWN_STANCE = Object.freeze({
    damage: 1,
    block: 1,
    rating: NO_RATING,
});

function stanceRatings(ctx, player, carrier)
{
    const ratings = RATING_CHANNELS.map((channel) =>
    {
        return [
            channel,
            stanceRatingBonus(ctx, player, channel, carrier),
        ];
    });
    return Object.fromEntries(ratings);
}

/** Face rules that also apply the card's own stance bonus (the View Deck design choice). */
export function WithOwnStanceBonus(rules)
{
    return {
        ...rules,
        [FACE_OWN_STANCE_KEY]: true,
    };
}

/** Whether face rules asked for the card's own stance bonus. */
export function WantsOwnStanceBonus(rules)
{
    return rules?.[FACE_OWN_STANCE_KEY] === true;
}

/**
 * What the card's own stance gives it as the hand plays it: `damage` and `block` multipliers and the
 * stance's `rating` adds per channel. No change without stance rules.
 */
export function FaceOwnStanceFactors(ctx, carrier)
{
    if (!ctx)
    {
        return NO_OWN_STANCE;
    }
    // The player stands in the stance the card enters.
    const player = {
        kind: 'player',
        combatStance: carrier,
    };
    return {
        damage: AttackDamageMultiplier(ctx, player, carrier),
        block: BlockGainMultiplier(ctx, player, carrier),
        rating: stanceRatings(ctx, player, carrier),
    };
}
