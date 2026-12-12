// The catalogue behind the + Condition picker's config-driven entries: which engine predicates it
// offers, what each asks for, and how each reads in a chip and in the trigger sentence. Pure (no
// DOM), so the sentence words and the tests read the same rules the picker and chips use.
import { VOCAB_KINDS, VocabEntries } from '../../../engineAdapter.js';
import { StudioText } from '../../../studioText.js';
import { CombatStanceChoices, CombatStanceLabel } from '../../dynamicChoices.js';
import { StatusChoices } from './effectsViewModel.js';
import { StatusLabel } from '../../statusLabels.js';
import catalogue from './triggerConditionCatalogue.json' with { type: 'json' };

const {
    wordsPath,
    pathSeparator,
    familyWordsKey,
    tagFamilies,
    ranges,
    conditions,
    formulas,
} = catalogue;
const { keys } = catalogue;
const VALUE_TOKEN = keys.valueToken;
const NO_TEXT = '';
const ELLIPSIS_PATTERN = new RegExp(keys.ellipsisPattern);
const WORD_JOIN = keys.wordJoin;

const VALUE_SOURCES = Object.freeze(
    {
        combatStances: CombatStanceChoices,
    },
);

export const CatalogueKinds = Object.freeze(
    Object.fromEntries(
        Object.keys(catalogue.paramKinds)
            .filter((kind) => !kind.startsWith(keys.notePrefix))
            .map((kind) => [kind, kind]),
    ),
);

function wordKey(entryId, ...parts)
{
    return [
        wordsPath,
        entryId,
        ...parts,
    ].join(pathSeparator);
}

/** The studioText key of one catalogue word. */
export const CatalogueWordKey = (...parts) => wordKey(...parts);

/** The part of an entry's word key for one param: key + suffix, then an optional value. */
export function ParamPart(param, suffix, value)
{
    const joined = `${param.key}${suffix}`;
    return value === undefined
        ? joined
        : [joined, value].join(pathSeparator);
}

/** A word of one catalogue entry; its tokens fill from `wordTokens`. */
export function CatalogueWord(entryId, part, wordTokens)
{
    return StudioText(wordKey(entryId, part), wordTokens);
}

/** A word that may be absent: the key itself comes back for a missing one, which reads as none. */
export function OptionalWord(entryId, part, wordTokens)
{
    const key = wordKey(entryId, part);
    const text = StudioText(key, wordTokens);
    return text === key
        ? NO_TEXT
        : text;
}

/** The placeholder every catalogue picker's search box shows. */
export function CatalogueSearchWord()
{
    return StudioText(wordKey(keys.search));
}

function familyOf(predicate)
{
    return tagFamilies.find((family) => family.prefix === predicate?.family);
}

/** Every catalogue entry whose predicate the engine's condition vocabulary still has. */
export function CatalogueEntries()
{
    const known = new Set(VocabEntries(VOCAB_KINDS.conditions).map((entry) => entry.id));
    return conditions.filter((entry) => known.has(entry.predicate));
}

/** The formula amounts the editor authors: the catalogue's, for the value handlers that exist. */
export function FormulaEntries()
{
    const known = new Set(VocabEntries(VOCAB_KINDS.values).map((entry) => entry.id));
    return formulas.filter((entry) => known.has(entry.f));
}

/** The formula entry for an amount object (`{ f: ... }`), or undefined. */
export function FormulaEntryFor(amount)
{
    return FormulaEntries().find((entry) => entry.f === amount?.f);
}

export const FormulaGlyph = catalogue.formulaGlyph;

/** The entry that authors a predicate id, or undefined. */
export function CatalogueEntryFor(predicateId)
{
    return CatalogueEntries().find((entry) => entry.predicate === predicateId);
}

export function CatalogueRange(rangeId)
{
    return ranges[rangeId];
}

/** The tag families a chain can follow: their prefix and the word that names them. */
export function FamilyChoices()
{
    return tagFamilies.map((family) => (
        {
            value: family.prefix,
            label: StudioText(wordKey(familyWordsKey, family.id)),
        }
    ));
}

/** The choices of one param, for the picker; a familyValue depends on the predicate so far. */
export function ParamChoices(entry, param, predicate)
{
    if (param.kind === CatalogueKinds.tagFamily)
    {
        return FamilyChoices();
    }
    if (param.kind === CatalogueKinds.familyValue)
    {
        const source = VALUE_SOURCES[familyOf(predicate)?.values];
        return [
            {
                value: NO_TEXT,
                label: CatalogueWord(entry.id, ParamPart(param, keys.unset)),
            },
            ...(source
                ? source()
                : []),
        ];
    }
    if (param.kind === CatalogueKinds.enum)
    {
        return param.choices.map((choice) => (
            {
                value: choice,
                label: CatalogueWord(entry.id, ParamPart(param, keys.choices, choice)),
            }
        ));
    }
    if (param.kind === CatalogueKinds.status)
    {
        return StatusChoices();
    }
    return CombatStanceChoices();
}

export function ParamNumberChoices(param)
{
    return (param.presets || []).map((preset) => (
        {
            value: preset,
            label: String(preset),
        }
    ));
}


function plainValue(entry, param, predicate, choicesSuffix)
{
    const value = predicate[param.key];
    if (param.kind === CatalogueKinds.tagFamily)
    {
        return FamilyChoices().find((choice) => choice.value === value)?.label ?? value;
    }
    if (param.kind === CatalogueKinds.familyValue)
    {
        return CombatStanceLabel(value) || value;
    }
    if (param.kind === CatalogueKinds.enum)
    {
        const sentenceWord = OptionalWord(entry.id, ParamPart(param, choicesSuffix, value));
        return sentenceWord || CatalogueWord(entry.id, ParamPart(param, keys.choices, value));
    }
    if (param.kind === CatalogueKinds.status)
    {
        return StatusLabel(value);
    }
    if (param.kind === CatalogueKinds.stance)
    {
        return CombatStanceLabel(value);
    }
    return String(value);
}

function isSet(param, predicate)
{
    const value = predicate[param.key];
    return value !== undefined && value !== null && value !== NO_TEXT;
}

/** The text of one param on a chip: its word filled with the value, or its unset word. */
export function ParamChipText(entry, param, predicate)
{
    if (!isSet(param, predicate))
    {
        return CatalogueWord(entry.id, ParamPart(param, keys.unset));
    }
    return CatalogueWord(
        entry.id,
        param.key,
        { [VALUE_TOKEN]: plainValue(entry, param, predicate, keys.choices) },
    );
}

export function ParamTip(entry, param)
{
    return CatalogueWord(entry.id, ParamPart(param, keys.tip));
}

function sentenceToken(entry, param, predicate)
{
    if (!isSet(param, predicate))
    {
        return NO_TEXT;
    }
    const shown = plainValue(entry, param, predicate, keys.sentenceChoices);
    return param.sentencePart
        ? CatalogueWord(entry.id, ParamPart(param, keys.part), { [VALUE_TOKEN]: shown })
        : shown;
}

/** The {tokens} a catalogue predicate's phrases fill from, or undefined for any other. */
export function CatalogueTokens(predicate)
{
    const entry = CatalogueEntryFor(predicate?.p);
    if (!entry)
    {
        return undefined;
    }
    return Object.fromEntries(
        entry.params.map((param) => [param.key, sentenceToken(entry, param, predicate)]),
    );
}

/** The sentence words for a predicate the catalogue authors, or undefined for any other. */
export function CatalogueSentence(predicate)
{
    const entry = CatalogueEntryFor(predicate?.p);
    if (!entry)
    {
        return undefined;
    }
    return CatalogueWord(entry.id, keys.sentence, CatalogueTokens(predicate));
}

/** A plain label for a predicate the catalogue authors: its name, then each value it holds. */
export function CatalogueSummary(predicate)
{
    const entry = CatalogueEntryFor(predicate?.p);
    if (!entry)
    {
        return undefined;
    }
    const name = CatalogueWord(entry.id, keys.label).replace(ELLIPSIS_PATTERN, NO_TEXT);
    const values = entry.params
        .filter((param) => isSet(param, predicate))
        .map((param) => ParamChipText(entry, param, predicate));
    return [name, ...values].join(WORD_JOIN);
}

/** Predicate ids the engine vocabulary has that the editor neither authors nor hides on purpose. */
export function UncoveredPredicates(authoredIds)
{
    const covered = new Set([
        ...authoredIds,
        ...conditions.map((entry) => entry.predicate),
        ...Object.keys(catalogue.authoredElsewhere).filter((key) => !key.startsWith(keys.notePrefix)),
        ...Object.keys(catalogue.hidden).filter((key) => !key.startsWith(keys.notePrefix)),
    ]);
    return VocabEntries(VOCAB_KINDS.conditions)
        .map((entry) => entry.id)
        .filter((id) => !covered.has(id));
}

/** The predicate a new catalogue entry starts as, before its asked params are filled. */
export function BlankPredicate(entry)
{
    return { p: entry.predicate };
}

export const CatalogueKeys = keys;
export const PickerGroupId = catalogue.pickerGroup;
