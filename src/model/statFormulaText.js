// The pure parts of the formula rows: which keys of a stat's rule row are terms, how a term is
// set or dropped, and how stat ids fall into the configured groups. Keys that are not terms
// (base, min, max, byClass and anything else) are never read or changed here.

function isTermWeight(value)
{
    return Number.isFinite(value) && value !== 0;
}

/** The keys that can be terms of a formula: every attribute id, then the per-level key. */
export function FormulaTermKeys({ attributeIds, perLevelKey })
{
    return [...attributeIds, perLevelKey];
}

/** The terms a row uses, in term-key order; a zero or missing weight is not a term. */
export function FormulaTerms({ row, termKeys })
{
    return termKeys
        .filter(key => isTermWeight(row?.[key]))
        .map(key => (
            {
                key,
                weight: row[key],
            }
        ));
}

/** The term keys the row does not use yet, in term-key order. */
export function UnusedTermKeys({ row, termKeys })
{
    return termKeys.filter(key => !isTermWeight(row?.[key]));
}

function withoutKey(row, key)
{
    const { [key]: removed, ...rest } = row;
    return rest;
}

/**
 * A new row with the term set to the weight. A zero weight drops the key, except for keys the
 * caller lists in keepAtZero, which stay as a zero. Every other key is carried over as it was.
 */
export function SetFormulaTerm({
    row,
    key,
    weight,
    keepAtZero = [],
})
{
    const base = row ?? {};
    if (weight === 0 && !keepAtZero.includes(key))
    {
        return withoutKey(base, key);
    }
    return {
        ...base,
        [key]: weight,
    };
}

/** The min and max style bounds a row sets, as {key, value} in the order of rangeKeys. */
export function RangeEntries({ row, rangeKeys })
{
    return rangeKeys
        .filter(key => Number.isFinite(row?.[key]))
        .map(key => (
            {
                key,
                value: row[key],
            }
        ));
}

function groupEntry(group, ruleIds, isOther)
{
    return {
        id: group.id,
        labelKey: group.labelKey,
        open: group.open,
        isOther,
        ruleIds,
    };
}

/**
 * The stat ids split into the configured groups, in group order. Each id lands in the first
 * group that lists it; ids no group lists go to the other group, which is left out when empty,
 * as is any group with no ids present.
 */
export function GroupRuleIds({
    ruleIds,
    groups,
    otherGroup,
})
{
    const present = new Set(ruleIds);
    const listed = new Set();
    const grouped = groups.map(group =>
    {
        const ids = group.ruleIds.filter(id => present.has(id) && !listed.has(id));
        ids.forEach(id => listed.add(id));
        return groupEntry(group, ids, false);
    });
    const leftover = ruleIds.filter(id => !listed.has(id));
    return [...grouped, groupEntry(otherGroup, leftover, true)]
        .filter(entry => entry.ruleIds.length > 0);
}

function isNumberText(text)
{
    return /^(\d+(\.\d+)?|\.\d+)$/.test(text);
}

function isNameText(text)
{
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(text);
}

function resolveVariable(name, vocab)
{
    const lowered = name.toLowerCase();
    if (vocab.syntax.levelWords.includes(lowered))
    {
        return vocab.perLevelKey;
    }
    const match = vocab.attributes.find(attribute => (
        attribute.label.toLowerCase() === lowered || attribute.id.toLowerCase() === lowered
    ));
    return match?.id ?? null;
}

function failure(vocab, errorCode, detail)
{
    return {
        ok: false,
        errorCode,
        detail,
    };
}

// A signed run of text such as "- 3 x CON" becomes { sign, body }; consecutive signs multiply.
function splitSignedTerms(text, syntax)
{
    const pieces = [];
    let sign = 1;
    let body = syntax.empty;
    for (const char of text)
    {
        const isSign = char === syntax.plus || char === syntax.minus;
        if (!isSign)
        {
            body += char;
            continue;
        }
        if (body.trim() !== syntax.empty)
        {
            pieces.push({
                sign,
                body: body.trim(),
            });
            sign = 1;
            body = syntax.empty;
        }
        sign *= char === syntax.minus
            ? -1
            : 1;
    }
    const lastBody = body.trim();
    return {
        pieces: lastBody === syntax.empty
            ? pieces
            : [...pieces, {
                sign,
                body: lastBody,
            }],
        dangling: lastBody === syntax.empty && pieces.length > 0,
    };
}

function normalizeMultiply(body, syntax)
{
    const [first] = syntax.multiplySigns;
    return syntax.multiplySigns.reduce((text, sign) => text.split(sign).join(first), body)
        .split(first)
        .map(part => part.trim());
}

// One term body is a number, a name, or a number and a name joined by a multiply sign.
function readTermBody(body, syntax)
{
    const parts = normalizeMultiply(body, syntax);
    if (parts.length === 1)
    {
        if (isNumberText(parts[0]))
        {
            return { number: Number(parts[0]) };
        }
        return isNameText(parts[0])
            ? {
                name: parts[0],
                number: 1,
            }
            : null;
    }
    const [numberPart] = parts.filter(isNumberText);
    const [namePart] = parts.filter(isNameText);
    const [, , ...extraParts] = parts;
    if (extraParts.length > 0 || numberPart === undefined || namePart === undefined)
    {
        return null;
    }
    return {
        name: namePart,
        number: Number(numberPart),
    };
}

function unwrapRounding(text, vocab)
{
    const wrapped = text.match(/^([A-Za-z]+)\s*\(([\s\S]*)\)$/);
    if (!wrapped)
    {
        return {
            inner: text,
            rounding: null,
        };
    }
    const [, wrapWord, wrapInner] = wrapped;
    const word = wrapWord.toLowerCase();
    return vocab.roundWords.includes(word)
        ? {
            inner: wrapInner,
            rounding: word,
        }
        : null;
}

/**
 * Reads "floor(35 + 10×CON + 5×Lvl)" into { ok, base, terms, rounding }. A term is a number (it
 * adds to base), n×VAR, VAR×n, or a bare VAR (weight 1); VAR is an attribute id or short label,
 * or a level word. A failure is { ok: false, errorCode, detail } with a code from the vocab.
 */
export function ParseStatFormula(text, vocab)
{
    const trimmed = text.trim();
    if (trimmed === vocab.syntax.empty)
    {
        return failure(vocab, vocab.errorCodes.empty, trimmed);
    }
    const unwrapped = unwrapRounding(trimmed, vocab);
    if (!unwrapped)
    {
        return failure(vocab, vocab.errorCodes.garbage, trimmed);
    }
    const { pieces, dangling } = splitSignedTerms(unwrapped.inner, vocab.syntax);
    if (pieces.length === 0 || dangling)
    {
        return failure(vocab, vocab.errorCodes.garbage, trimmed);
    }
    const result = {
        ok: true,
        base: 0,
        terms: {},
        rounding: unwrapped.rounding,
    };
    for (const piece of pieces)
    {
        const term = readTermBody(piece.body, vocab.syntax);
        if (!term)
        {
            return failure(vocab, vocab.errorCodes.garbage, piece.body);
        }
        const key = term.name === undefined
            ? null
            : resolveVariable(term.name, vocab);
        if (term.name !== undefined && key === null)
        {
            return failure(vocab, vocab.errorCodes.unknownVar, term.name);
        }
        if (key === null)
        {
            result.base += piece.sign * term.number;
            continue;
        }
        result.terms[key] = (result.terms[key] ?? 0) + piece.sign * term.number;
    }
    return result;
}

function labelOfTerm(key, vocab)
{
    return key === vocab.perLevelKey
        ? vocab.syntax.levelLabel
        : vocab.attributes.find(attribute => attribute.id === key).label;
}

function joinedTerms(pieces, syntax)
{
    return pieces.map((piece, index) =>
    {
        const separator = piece.value < 0
            ? syntax.joinMinus
            : syntax.joinPlus;
        const lead = index === 0
            ? (piece.value < 0 ? syntax.minus : syntax.empty)
            : separator;
        return [lead, piece.text(Math.abs(piece.value))].join(syntax.empty);
    }).join(syntax.empty);
}

/** The row as text, e.g. "floor(35 + 10×CON + 5×Lvl)"; ParseStatFormula reads it back as is. */
export function FormatStatFormula(row, vocab)
{
    const { syntax } = vocab;
    const base = row?.[vocab.baseKey] ?? 0;
    const terms = FormulaTerms({
        row,
        termKeys: vocab.termKeys,
    });
    const basePiece = {
        value: base,
        text: magnitude => String(magnitude),
    };
    const termPieces = terms.map(term => (
        {
            value: term.weight,
            text: magnitude => [
                String(magnitude),
                syntax.multiplySigns[0],
                labelOfTerm(term.key, vocab),
            ].join(syntax.empty),
        }
    ));
    const showBase = base !== 0 || termPieces.length === 0;
    const pieces = showBase
        ? [basePiece, ...termPieces]
        : termPieces;
    const word = row?.[vocab.roundingKey] || vocab.defaultRounding;
    return [
        word,
        syntax.wrapOpen,
        joinedTerms(pieces, syntax),
        syntax.wrapClose,
    ].join(syntax.empty);
}

/** The base, the term weights (zeros left out) and the rounding word a row sets, or null. */
export function FormulaOf(row, vocab)
{
    return {
        base: row?.[vocab.baseKey] ?? 0,
        terms: Object.fromEntries(FormulaTerms({
            row,
            termKeys: vocab.termKeys,
        }).map(term => [term.key, term.weight])),
        rounding: row?.[vocab.roundingKey] ?? null,
    };
}

/**
 * A new row carrying the formula's base, every term weight (a term the formula lacks is zeroed)
 * and rounding when it differs from the row's; min, max, byClass and the rest are kept.
 */
export function ReplaceFormula({
    row,
    formula,
    vocab,
    keepAtZero,
})
{
    const withBase = SetFormulaTerm({
        row,
        key: vocab.baseKey,
        weight: formula.base,
        keepAtZero,
    });
    const withTerms = vocab.termKeys.reduce((next, key) => SetFormulaTerm({
        row: next,
        key,
        weight: formula.terms[key] ?? 0,
        keepAtZero,
    }), withBase);
    const current = withTerms[vocab.roundingKey] || vocab.defaultRounding;
    const changesRounding = formula.rounding && formula.rounding !== current;
    return changesRounding
        ? {
            ...withTerms,
            [vocab.roundingKey]: formula.rounding,
        }
        : withTerms;
}

function isNameChar(char)
{
    return /[A-Za-z0-9_]/.test(char);
}

function wordAround(text, caret)
{
    let start = caret;
    while (start > 0 && isNameChar(text[start - 1]))
    {
        start -= 1;
    }
    let end = caret;
    while (end < text.length && isNameChar(text[end]))
    {
        end += 1;
    }
    return {
        word: text.slice(start, end),
        start,
        end,
    };
}

function suggestionCandidates(vocab, atExpressionStart)
{
    const { kinds } = vocab.suggest;
    const attributes = vocab.attributes.map(attribute => (
        {
            kind: kinds.attribute,
            key: attribute.id,
            insert: attribute.label,
            label: attribute.label,
            name: attribute.name,
            matches: [attribute.label, attribute.id, attribute.name],
        }
    ));
    const level = {
        kind: kinds.level,
        key: vocab.perLevelKey,
        insert: vocab.syntax.levelLabel,
        label: vocab.syntax.levelLabel,
        matches: [...vocab.syntax.levelWords, vocab.syntax.levelLabel],
    };
    const wrappers = atExpressionStart
        ? vocab.roundWords.map(word => (
            {
                kind: kinds.round,
                key: word,
                insert: word + vocab.syntax.wrapOpen,
                label: word + vocab.syntax.wrapOpen,
                matches: [word],
            }
        ))
        : [];
    return [...wrappers, ...attributes, level];
}

// 0 for a prefix match, 1 for a contains match, null for none; the best of the spellings wins.
function matchRank(candidate, lowered)
{
    const ranks = candidate.matches
        .filter(spelling => spelling)
        .map(spelling => spelling.toLowerCase().indexOf(lowered))
        .filter(index => index >= 0)
        .map(index => (
            index === 0
                ? 0
                : 1
        ));
    return ranks.length > 0
        ? Math.min(...ranks)
        : null;
}

/**
 * The word under the caret and what could complete it: attribute labels and ids, the level word,
 * and the rounding wrappers where an expression starts. Prefix matches rank before contains
 * matches; an empty word lists everything only when `force` is set (Ctrl+Space).
 */
export function SuggestFormulaTokens(
    text,
    caret,
    vocab,
    force = false,
)
{
    const found = wordAround(text, caret);
    const startsWithDigit = /^\d/.test(found.word);
    const wantsList = found.word !== vocab.syntax.empty || force;
    if (startsWithDigit || !wantsList)
    {
        return {
            ...found,
            items: [],
        };
    }
    const atExpressionStart = text.slice(0, found.start).trim() === vocab.syntax.empty;
    const lowered = found.word.toLowerCase();
    const ranked = suggestionCandidates(vocab, atExpressionStart)
        .map(candidate => (
            {
                candidate,
                rank: matchRank(candidate, lowered),
            }
        ))
        .filter(entry => entry.rank !== null);
    const ordered = [
        ...ranked.filter(entry => entry.rank === 0),
        ...ranked.filter(entry => entry.rank === 1),
    ];
    return {
        ...found,
        items: ordered.map(entry => entry.candidate),
    };
}
