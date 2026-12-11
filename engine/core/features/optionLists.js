// A list of options where each row carries an on/off flag. Studio pickers, the game and the
// list editor all read the same rows through here; switching a row only flips its flag.
const EMPTY_ROWS = Object.freeze({});

function isPlainRow(row)
{
    return row !== null && typeof row === 'object';
}

function rowEntries(rows)
{
    return Object.entries(rows ?? EMPTY_ROWS).filter(([, row]) => isPlainRow(row));
}

/**
 * Whether a row is on. A row with no flag is on, so the base list stays short.
 * @param {object} row One option row.
 * @param {string} flag The flag key, such as `enabled` or `active`.
 * @returns {boolean} True unless the flag is false.
 */
export function IsRowActive(row, flag)
{
    return row?.[flag] !== false;
}

/**
 * The ids of the rows that are on, in list order.
 * @param {object} rows The rows keyed by id.
 * @param {string} flag The flag key.
 * @returns {string[]} The active ids.
 */
export function ActiveRowIds(rows, flag)
{
    return rowEntries(rows)
        .filter(([, row]) => IsRowActive(row, flag))
        .map(([id]) => id);
}

/**
 * The ids of the rows that are off, in list order.
 * @param {object} rows The rows keyed by id.
 * @param {string} flag The flag key.
 * @returns {string[]} The inactive ids.
 */
export function InactiveRowIds(rows, flag)
{
    return rowEntries(rows)
        .filter(([, row]) => !IsRowActive(row, flag))
        .map(([id]) => id);
}

/**
 * Turns one row on or off in place. Every other value in the row stays.
 * @param {object} rows The rows keyed by id.
 * @param {string} id The row to change.
 * @param {boolean} active The new state.
 * @param {string} flag The flag key.
 * @returns {boolean} True when the row exists and was set.
 */
export function SetRowActive(rows, id, active, flag)
{
    if (!isPlainRow(rows?.[id]))
    {
        return false;
    }

    rows[id][flag] = active;

    return true;
}
