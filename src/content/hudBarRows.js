// src/content/hudBarRows.js: the HUD bar rows with each bar's ceiling filled in.
// A row whose source has a reference max in balance.hudBars takes it as its domainMax.

/** HudBarRows(hudBars) → the rows, each with the domainMax its source's reference max gives. */
export function HudBarRows(hudBars)
{
    return hudBars.rows.map((row) => WithReferenceMax(row, hudBars.referenceMax));
}

function WithReferenceMax(row, referenceMax)
{
    if (!Object.hasOwn(referenceMax, row.source))
    {
        return { ...row };
    }
    return {
        ...row,
        domainMax: referenceMax[row.source],
    };
}
