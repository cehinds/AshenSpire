// The stance bonus a card gives itself when played, read for a face outside combat.
// A face takes it only when its rules carry the opt-in key (balance.stanceReading.faceOwnStance).
import { balance } from '../content/balance.js';
import { AttackDamageMultiplier, BlockGainMultiplier } from './stanceBenefitsRead.js';
import { stanceRatingBonus } from './stanceRules.js';

const FACE_OWN_STANCE = balance.stanceReading.faceOwnStance;
const PLAYER_KIND = balance.stanceReading.playerKind;
const PRODUCT_IDENTITY = 1;

function ratingsFor(readRating)
{
    const ratingPairs = FACE_OWN_STANCE.ratingChannels.map((channel) =>
    {
        return [
            channel,
            readRating(channel),
        ];
    });
    return Object.fromEntries(ratingPairs);
}

const NO_RATING = Object.freeze(ratingsFor(() => FACE_OWN_STANCE.neutralRating));
const NO_OWN_STANCE = Object.freeze({
    damage: FACE_OWN_STANCE.neutralDamage,
    block: FACE_OWN_STANCE.neutralBlock,
    rating: NO_RATING,
});

/**
 * The product of the named factors, in config order (balance.stanceReading.faceOwnStance lists
 * which factors a face figure multiplies). A name with no finite value leaves the product as is.
 */
export function FactorProduct(factorNames, factorValues)
{
    return factorNames.reduce((product, factorName) =>
    {
        const factor = factorValues[factorName];
        return Number.isFinite(factor)
            ? product * factor
            : product;
    }, PRODUCT_IDENTITY);
}

/** Face rules that also apply the card's own stance bonus (the View Deck design choice). */
export function WithOwnStanceBonus(faceRules)
{
    return {
        ...faceRules,
        [FACE_OWN_STANCE.optInKey]: true,
    };
}

/** Whether face rules asked for the card's own stance bonus. */
export function WantsOwnStanceBonus(faceRules)
{
    return faceRules?.[FACE_OWN_STANCE.optInKey] === true;
}

/**
 * What the card's own stance gives it as the hand plays it: `damage` and `block`
 * multipliers and the stance's `rating` adds per channel. No change without stance rules.
 */
export function FaceOwnStanceFactors(combatContext, carrier)
{
    if (!combatContext)
    {
        return NO_OWN_STANCE;
    }
    // The player stands in the stance the card enters.
    const player = {
        kind: PLAYER_KIND,
        combatStance: carrier,
    };
    const readRating = (channel) =>
        stanceRatingBonus(
            combatContext,
            player,
            channel,
            carrier,
        );
    return {
        damage: AttackDamageMultiplier(
            combatContext,
            player,
            carrier,
        ),
        block: BlockGainMultiplier(
            combatContext,
            player,
            carrier,
        ),
        rating: ratingsFor(readRating),
    };
}
