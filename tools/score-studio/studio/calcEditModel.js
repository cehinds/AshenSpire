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
    if (key === config.baseKey)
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
