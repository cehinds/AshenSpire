// Small helpers the JSON-driven combat reaction tests share.

/**
 * A JSON round trip, the shape a save keeps.
 * @param {object} value Anything JSON can hold.
 * @returns {object} A deep copy.
 */
export function Persist(value)
{
    return JSON.parse(JSON.stringify(value));
}

/**
 * The rows whose fields all equal the criteria.
 * @param {object[]} rows The rows to filter.
 * @param {object} criteria Field values a row must carry.
 * @returns {object[]} The matching rows.
 */
export function Select(rows, criteria)
{
    return rows.filter(row => Object.entries(criteria).every(([key, value]) => row[key] === value));
}

/**
 * How many rows match the criteria.
 * @param {object[]} rows The rows to count in.
 * @param {object} criteria Field values a row must carry.
 * @returns {number} The match count.
 */
export function CountOf(rows, criteria)
{
    return Select(rows, criteria).length;
}

/**
 * A copy of a command template with its overrides applied.
 * @param {object} template A command from the fixture.
 * @param {object} overrides Fields to set on the copy.
 * @returns {object} The command to send.
 */
export function Command(template, overrides = {})
{
    return {
        ...structuredClone(template),
        ...overrides,
    };
}

/**
 * The indexes 0..count-1, for walking a fixed number of steps.
 * @param {number} count How many steps.
 * @returns {number[]} The indexes.
 */
export function Steps(count)
{
    return [...Array(count).keys()];
}
