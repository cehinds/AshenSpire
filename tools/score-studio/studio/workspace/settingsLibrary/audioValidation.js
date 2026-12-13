import rules from './audioValidation.json' with { type: 'json' };

const { words } = rules;
const named = value => typeof value === typeof '' && /^[\w.-]+$/.test(value)
    && !/^\.+$/.test(value);
const positive = value => Number.isFinite(value) && value > 0;
const nonnegative = value => Number.isFinite(value) && value >= 0;
const group = value => value && typeof value === typeof {} && !Array.isArray(value);

function check(errors, source, paths, predicate, message)
{
    for (const path of paths)
    {
        const value = path.split(rules.dot).reduce((obj, key) => obj?.[key], source);
        if (!predicate(value))
        {
            errors.push([path, message].join(rules.join));
        }
    }
}

function routing(data)
{
    const errors = [];
    const mix = data?.mixer;
    if (!group(mix) || !group(data.events) || !group(data.screens))
    {
        return [words.section];
    }
    if (!positive(data.octave) || !positive(data.semitones) || !data.familySeparator)
    {
        errors.push(words.keys);
    }
    check(errors, data, rules.requiredRoutes, named, words.route);
    check(errors, mix, rules.mixer.wave, wave => rules.waves.includes(wave), words.wave);
    check(errors, mix, rules.mixer.positive, positive, words.positive);
    check(errors, mix, rules.mixer.nonnegative, nonnegative, words.nonnegative);
    check(errors, mix, rules.mixer.whole, Number.isSafeInteger, words.whole);
    check(errors, mix, rules.mixer.signed, v => Number.isFinite(v) && Math.abs(v) <= 1, words.pan);
    if (mix.harmony?.offset >= mix.harmony?.period)
    {
        errors.push(words.offset);
    }
    for (const key of rules.sequences)
    {
        const envelope = mix[key];
        if (envelope && (envelope.attack > envelope.release || envelope.release > envelope.stop))
        {
            errors.push([key, words.timing].join(rules.join));
        }
    }
    return errors;
}

function notes(list)
{
    return Array.isArray(list) && list.length && list.every(pair =>
        Array.isArray(pair) && pair.length === rules.pairLength
        && Number.isFinite(pair[0]) && positive(pair[1]));
}

function shared(data)
{
    if (!group(data?.shapes) || !Object.keys(data.shapes).length)
    {
        return [words.section];
    }
    const errors = [];
    for (const [key, list] of Object.entries(data.shapes))
    {
        if (!notes(list))
        {
            errors.push([key, words.shape].join(rules.join));
        }
    }
    check(errors, data, rules.units, positive, words.positive);
    check(errors, data, rules.instrumentsAt, v => rules.instruments.includes(v), words.instrument);
    return errors;
}

function arrangement(data)
{
    if (!named(data?.context) || !named(data.bed) || !Array.isArray(data.parts)
        || !positive(data.meter) || !positive(data.bars) || !positive(data.tempoMultiplier)
        || !nonnegative(data.variant) || !Number.isInteger(data.variant)
        || !Number.isFinite(data.transpose) || !group(data.floor))
    {
        return [words.track];
    }
    const errors = [];
    data.parts.forEach((part, index) =>
    {
        if (!nonnegative(part?.beat) || !Number.isFinite(part.root)
            || !rules.instruments.includes(part.instrument)
            || (part.motif ? !named(part.motif) || !positive(part.stretch) : !positive(part.beats))
            || (part.append !== undefined && !notes(part.append))
            || (part.limit !== undefined && !positive(part.limit)))
        {
            errors.push([words.part, index + 1].join(rules.join));
        }
    });
    return errors;
}

export function AudioProblems(path, data)
{
    if (path === rules.mapping)
    {
        return routing(data);
    }
    if (path === rules.shared)
    {
        return shared(data);
    }
    return path.startsWith(rules.prefix) && path.endsWith(rules.suffix)
        ? arrangement(data)
        : [];
}
