// tests/checkers/templates/everyHas.mjs — each key of one list is in another, or both ways.
// criteria: from, in, names { forward, backward }; an item carrying `problem` fails.

import TemplateConfig from './templates.json' with { type: 'json' };
import { FillPattern, RequireText, ResolveList, Result } from './templateKit.mjs';

const FROM_LABEL = 'from';
const IN_LABEL = 'in';
const FORWARD_LABEL = 'names.forward';
const BACKWARD_LABEL = 'names.backward';
const MISSING_DETAIL = TemplateConfig.words.missing;
const FOUND_DETAIL = '';

function keyOf(entry)
{
    return typeof entry === 'string'
        ? entry
        : entry?.key;
}

function entryResult(
    entry,
    otherKeys,
    pattern,
)
{
    const key = keyOf(entry);
    const name = FillPattern(pattern, { key });
    if (typeof entry?.problem === 'string')
    {
        return Result(
            name,
            false,
            entry.problem,
        );
    }
    const found = otherKeys.has(key);
    return Result(
        name,
        found,
        found
            ? FOUND_DETAIL
            : MISSING_DETAIL,
    );
}

function sideResults(
    entries,
    otherEntries,
    pattern,
)
{
    const otherKeys = new Set(otherEntries.map(keyOf));
    return entries.map(entry =>
        entryResult(
            entry,
            otherKeys,
            pattern,
        )
    );
}

export function Run({ criteria, probes })
{
    const forward = RequireText(criteria.names?.forward, FORWARD_LABEL);
    const backward = criteria.bothWays
        ? RequireText(criteria.names?.backward, BACKWARD_LABEL)
        : '';
    const from = ResolveList(
        criteria.from,
        probes,
        FROM_LABEL,
    );
    const inList = ResolveList(
        criteria.in,
        probes,
        IN_LABEL,
    );
    const results = sideResults(
        from,
        inList,
        forward,
    );
    if (!criteria.bothWays)
    {
        return results;
    }
    return [
        ...results,
        ...sideResults(
            inList,
            from,
            backward,
        ),
    ];
}
