// The Studio amount box holds the card's own printed number: the profile's scales, but no hero
// bonus and no element stage (Necrotic's x0.7 is a face effect, not the card's number).
import { staticCardTokens, PRE_ELEMENT_TOKENS } from '../../src/model/playingCard.js';
import { computeTokenBindings } from '../../src/model/validate.js';

const AMOUNT_FIELD = 'amount';
const SEARCH_MAX = 999;

/** The reference `run` with no hero bonus: the rules both the amount box and the card face read. */
export function CardOwnFaceRules(run)
{
    return {
        ...run,
        faceAttributes: {},
        gearRules: [],
    };
}

/** The tokens the amount box reads: pre-element, with `rules` already stripped of hero bonuses. */
export function StudioOwnTokens(def, registries, rules)
{
    return staticCardTokens(def, registries, rules, PRE_ELEMENT_TOKENS);
}

/** The printed number of `def`'s effect `effectIndex` through `readTokens`, or null. */
export function FaceAmountFor(def, effectIndex, readTokens)
{
    const bindings = computeTokenBindings(def.effects || []);
    const binding = bindings.find(row => row.index === effectIndex && row.field === AMOUNT_FIELD);
    if (!binding)
    {
        return null;
    }
    try
    {
        const value = readTokens(def)[binding.token];
        return Number.isFinite(value)
            ? value
            : null;
    }
    catch
    {
        return null;
    }
}

function FaceAmountAt(def, effectIndex, amount, readTokens)
{
    const trial = structuredClone(def);
    trial.effects[effectIndex].amount = amount;
    return FaceAmountFor(trial, effectIndex, readTokens);
}

function SmallestReaching(def, effectIndex, wanted, readTokens)
{
    let low = 0;
    let high = SEARCH_MAX;
    while (low < high)
    {
        const middle = Math.floor((low + high) / 2);
        if (FaceAmountAt(def, effectIndex, middle, readTokens) >= wanted)
        {
            high = middle;
        }
        else
        {
            low = middle + 1;
        }
    }
    return low;
}

/**
 * The smallest authored amount whose printed number reaches `wanted` (the print only rises with the
 * amount). When rounding skips the typed number, the nearer of the two neighbours wins.
 */
export function AuthoredAmountForFace(def, effectIndex, wanted, readTokens)
{
    if (FaceAmountAt(def, effectIndex, wanted, readTokens) === null)
    {
        return wanted;
    }
    if (FaceAmountAt(def, effectIndex, SEARCH_MAX, readTokens) < wanted)
    {
        return SEARCH_MAX;
    }
    const low = SmallestReaching(def, effectIndex, wanted, readTokens);
    if (low === 0)
    {
        return low;
    }
    const above = FaceAmountAt(def, effectIndex, low, readTokens);
    const below = FaceAmountAt(def, effectIndex, low - 1, readTokens);
    return wanted - below < above - wanted
        ? low - 1
        : low;
}
