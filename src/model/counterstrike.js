// The Counterstrike sum, shared by the formula handlers and the combat card traits.
// Pure: reads numbers, writes nothing.

/**
 * Raises a positive amount by its Counterstrike share.
 * @param {*} amount The amount before Counterstrike.
 * @param {number} pct The Counterstrike share, as a fraction.
 * @returns {*} a + max(floor(a × pct), 1) for a > 0; zero, negatives and non-numbers unchanged.
 */
export function CounterstrikeAmount(amount, pct)
{
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0)
    {
        return amount;
    }
    return amount + Math.max(Math.floor(amount * pct), 1);
}
