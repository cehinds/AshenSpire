import { ValidPaint } from '../../../../../engine/runtime/validPaint.js';
import rules from './paletteValidation.json' with { type: 'json' };

const validGroup = value => value && typeof value === typeof {} && !Array.isArray(value);

export function PaletteProblems(path, data)
{
    if (path !== rules.sheets && path !== rules.graphics)
    {
        return [];
    }
    if (!validGroup(data) || !Object.keys(data).length)
    {
        return [rules.empty];
    }
    const errors = [];
    for (const [group, table] of Object.entries(data))
    {
        if (!validGroup(table))
        {
            errors.push([group, rules.empty].join(rules.join));
            continue;
        }
        for (const [entry, value] of Object.entries(table))
        {
            const key = [group, entry].join(rules.dot);
            if (path === rules.sheets && !/^--paint-[\w-]+$/.test(entry))
            {
                errors.push([key, rules.invalidKey].join(rules.join));
            }
            else if (path === rules.graphics && rules.six.includes(key)
                && !/^#[\da-f]{6}$/i.test(value))
            {
                errors.push([key, rules.rgb].join(rules.join));
            }
            else if (!ValidPaint(value))
            {
                errors.push([key, rules.invalid].join(rules.join));
            }
        }
    }
    return errors;
}
