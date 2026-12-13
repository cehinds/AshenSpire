import { ValidateScoringConfig } from '../../../engineAdapter.js';
import table from './balance.json' with { type: 'json' };

const {
    fields,
    operations,
    words,
} = table;
const modes = new Map([
    [operations.set, (value, amount) => amount],
    [operations.add, (value, amount) => value + amount],
    [operations.multiply, (value, amount) => value * amount],
]);
const read = (root, path) => path.reduce((value, key) => value?.[key], root);
const safe = key => !/^(?:__proto__|prototype|constructor)$/.test(key);

// Notes are explanatory. Never derive a score from them or evaluate arbitrary expressions.
function weightWarning(
    entries,
    id,
    entry,
    section,
)
{
    const rule = table.ratioCheck;
    const claim = new RegExp(rule.pattern, rule.flags).exec(entry?.why ?? '');
    const [
        ,
        subject,
        multiplier,
        other,
    ] = claim ?? [];
    if (!subject || subject.toLowerCase() !== id.toLowerCase())
    {
        return '';
    }
    const reference = other.toLowerCase();
    const base = entries[reference]?.[section.field];
    const current = entry[section.field];
    if (!Number.isFinite(base) || current === base * Number(multiplier))
    {
        return '';
    }
    const actual = [
        id,
        current,
        reference,
        base,
    ].join(rule.spacer);
    return [
        rule.warning,
        rule.actual,
        actual,
    ].join(rule.spacer);
}

function weightRow(
    section,
    id,
    entry,
)
{
    const path = [...section.path, id];
    if (section.field)
    {
        path.push(section.field);
    }
    const sign = section.sign ?? 1;
    const number = section.field
        ? entry?.[section.field]
        : entry;
    if (!Number.isFinite(number))
    {
        return null;
    }
    return {
        id: JSON.stringify(path),
        label: section.labels?.[id] || entry.label || id,
        note: sign < 0
            ? words.discount
            : section.note || entry.why || entry.basis || '',
        path,
        section,
        sign,
        value: number * sign || 0,
        per: section.per
            ? entry.per ?? 1
            : undefined,
        power: section.power
            ? entry.multiplier === true
            : undefined,
        enabled: section.enabled
            ? entry[section.enabled] !== false
            : undefined,
    };
}

/**
 * Lists the signed, editable inputs in an actual scoring configuration.
 * @param {object} scoring The scoring table.
 * @returns {Array} Typed rows keyed by the full path, including dotted tag names.
 */
export function WeightRows(scoring)
{
    const rows = [];
    for (const section of table.sections)
    {
        const excluded = section.exclude
            ? read(scoring, section.exclude)
            : {};
        const entries = read(scoring, section.path) ?? {};
        for (const [key, entry] of Object.entries(entries))
        {
            if (
                !safe(key) || Object.hasOwn(excluded ?? {}, key)
                || (section.keys && !section.keys.includes(key))
            )
            {
                continue;
            }
            const row = weightRow(
                section,
                key,
                entry,
            );
            if (row)
            {
                const warning = weightWarning(
                    entries,
                    key,
                    entry,
                    section,
                );
                if (warning)
                {
                    row.warning = warning;
                    row.note = [warning, row.note].join(table.format.line);
                }
                rows.push(row);
            }
        }
    }
    return rows;
}

function assignOption(
    target,
    key,
    next,
    current,
)
{
    if (next === undefined || next === current)
    {
        return;
    }
    if (current === undefined || typeof current !== typeof next)
    {
        throw new Error(words.badProfile);
    }
    if (key === fields.per && (!Number.isFinite(next) || next <= 0))
    {
        throw new Error(words.invalid);
    }
    target[key] = next;
}

function checkWeight(section, value)
{
    if (!Number.isFinite(value))
    {
        throw new Error(words.invalid);
    }
    if (
        (section.integer && !Number.isSafeInteger(value))
        || value < section.min || value > section.max
    )
    {
        throw new Error(words.range);
    }
}

function writeRow(
    draft,
    row,
    edit,
)
{
    const {
        section,
        path,
        sign,
    } = row;
    const target = read(draft, path.slice(0, -1));
    if (edit.value !== undefined)
    {
        checkWeight(section, edit.value);
        target[path.at(-1)] = edit.value * sign || 0;
    }
    assignOption(
        target,
        fields.per,
        edit.per,
        row.per,
    );
    assignOption(
        target,
        fields.power,
        edit.power,
        row.power,
    );
    assignOption(
        target,
        section.enabled,
        edit.enabled,
        row.enabled,
    );
}

/**
 * Validates the entire transaction before returning a candidate for Studio staging.
 * @param {object} scoring Proposed scoring before the operation.
 * @param {Array} edits Typed changes for known rows only.
 * @returns {object} A detached scoring table.
 */
export function UpdateWeights(scoring, edits)
{
    const index = new Map(WeightRows(scoring).map(row => [row.id, row]));
    const draft = structuredClone(scoring);
    for (const edit of edits)
    {
        const row = index.get(edit?.id);
        if (!row)
        {
            throw new Error(words.badProfile);
        }
        writeRow(
            draft,
            row,
            edit,
        );
    }
    const errors = ValidateScoringConfig(draft);
    if (errors.length)
    {
        throw new Error(errors.join(table.format.line));
    }
    return draft;
}

/**
 * Transforms selected weights together in display units.
 * @param {object} scoring The proposed configuration.
 * @param {object} request Selected paths, action and operand.
 * @returns {object} The validated proposal.
 */
export function BulkWeights(scoring, {
    selected,
    operation,
    amount,
})
{
    const apply = modes.get(operation);
    if (!apply || !Number.isFinite(amount))
    {
        throw new Error(words.invalid);
    }
    const edits = WeightRows(scoring)
        .filter(row => selected.has(row.id))
        .map(row => ({
            id: row.id,
            value: apply(row.value, amount),
        }));
    if (!edits.length || edits.length !== selected.size)
    {
        throw new Error(words.badProfile);
    }
    return UpdateWeights(scoring, edits);
}

/**
 * Captures editable settings only, leaving names, overrides and unrelated content untouched.
 * @param {object} scoring Applied or proposed scoring.
 * @returns {Array} JSON-safe profile entries.
 */
export function ProfileValues(scoring)
{
    return WeightRows(scoring).map(({
        id,
        value,
        per,
        power,
        enabled,
    }) => ({
        id,
        value,
        per,
        power,
        enabled,
    }));
}
