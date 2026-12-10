// The pure parts of editing a calculator readout in place: reading what was typed, deciding
// whether a part of a stat's formula can be edited there, and the row the edit writes.
import config from './calcEditModel.json' with { type: 'json' };
import { SetFormulaTerm } from './attributeFormulaRows.js';

/** The number typed into a readout edit box, or ok false when it is not a finite number. */
export function ParseCalcValue(text)
{
    const trimmed = String(text ?? '').trim();
    const value = Number(trimmed);
    return {
        ok: trimmed !== '' && Number.isFinite(value),
        value,
    };
}

/**
 * Whether the part of the formula under `key` can be edited in place: the row itself holds a
 * number there, and no class override changes it, so what is edited is what the readout shows.
 */
export function IsCalcPartEditable({ plainRow, resolvedRow, key })
{
    const plain = plainRow?.[key];
    return Number.isFinite(plain) && resolvedRow?.[key] === plain;
}

/** The row with the base, or the term under `key`, set to the value; other keys stay as they were. */
export function CalcEditRow({
    row,
    key,
    value,
    keepAtZero = [],
})
{
    if (key === config.baseField)
    {
        return {
            ...row,
            [key]: value,
        };
    }
    return SetFormulaTerm({
        row,
        key,
        weight: value,
        keepAtZero,
    });
}

function part(row, key, number, shape)
{
    return {
        key,
        number,
        prefix: shape.prefix,
        suffix: shape.suffix,
        label: key,
        editable: IsCalcPartEditable({
            plainRow: row.plainRow,
            resolvedRow: row.resolvedRow,
            key,
        }),
    };
}

/**
 * The parts of a stat's readout formula, in reading order: the base, each term that adds
 * something, then the level bonus. receipt is what statRowValue returned for the stat.
 */
export function CalcFormulaParts({ plainRow, resolvedRow, receipt })
{
    const rows = {
        plainRow,
        resolvedRow,
    };
    const plain = {
        prefix: '',
        suffix: '',
    };
    const terms = Object.entries(receipt.terms || {})
        .filter(([, value]) => value !== 0)
        .map(([id, value]) => part(rows, id, value, {
            prefix: config.termPrefix,
            suffix: config.suffixJoin + id,
        }));
    const level = receipt.levelBonus
        ? [part(rows, config.perLevelField, receipt.levelBonus, {
            prefix: config.termPrefix,
            suffix: config.suffixJoin + config.levelWord,
        })]
        : [];
    return [
        part(rows, config.baseField, receipt.base, plain),
        ...terms,
        ...level,
    ];
}

/** The readout formula as one line of text, as the card's tooltip shows it. */
export function CalcFormulaText(parts)
{
    return parts
        .map(item => item.prefix + item.number + item.suffix)
        .join(config.suffixJoin);
}
