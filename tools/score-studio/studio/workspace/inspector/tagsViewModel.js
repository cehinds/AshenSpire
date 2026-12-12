// The adapter for the Tags section: the card's tags and keywords as the chips the mockup draws,
// and the tags + Add can still offer. A tag's weight is the one the Weights view edits.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { EngineBlocks } from '../../featureBlocks.js';
import { DescribeFeature, FeatureTitleText } from '../../featureText.js';
import { ShownTagsOf } from '../../inspector.js';
import { TagValueOf } from '../../tagWeightRows.js';
import { ShownScoring } from '../../weightStaging.js';
import { DefaultChoiceDeps, FeatureChoices } from './featureChoices.js';

const { tagsSection } = inspector;
const TAGS_TEXT = 'workspaceInspector.tags';
const FAMILY_PATTERN = new RegExp(tagsSection.familySplit);
const MULTIPLIER_GLYPH = inspector.effects.multiplierGlyph;
const FIRST_PART = 0;
const NO_ENTRY = {};
const DescribeKind = Object.freeze({
    tag: 'tag',
    keyword: 'keyword',
});

/** What the chips read from outside the card: the shown tags, their weights and their tips. */
export const DefaultTagDeps = Object.freeze({
    shownTagsOf: ShownTagsOf,
    tagEntryOf: (tag) => ShownScoring().tags?.[tag] ?? NO_ENTRY,
    keywordEntryOf: (keyword) => ShownScoring().keywords?.[keyword] ?? NO_ENTRY,
    tipOf: (kind, id) => FeatureTitleText(DescribeFeature(kind, id)),
    warningOf: (def, feature) => EngineBlocks(def, feature),
    choiceDeps: DefaultChoiceDeps,
});

function tagsWords(key, tokens)
{
    return StudioText(`${TAGS_TEXT}.${key}`, tokens);
}

// A weight as it is read: at most weightDecimals places, so 1/3 shows as 0.33.
function shownNumber(value)
{
    return Number(Number(value).toFixed(tagsSection.weightDecimals));
}

/** A weight with its sign: +1, -2, 0. */
export function SignedWeight(value)
{
    const shown = shownNumber(value);
    return shown > 0
        ? `${tagsSection.plusSign}${shown}`
        : String(shown);
}

function isMultiplier(entry)
{
    return entry.multiplier !== undefined || entry.pMultiplier !== undefined;
}

/** The weight a tag shows: +1, -2, 0, or ×1.5 for a multiplier tag. */
export function TagWeightText(entry)
{
    const value = TagValueOf(entry);
    return isMultiplier(entry)
        ? `${MULTIPLIER_GLYPH}${shownNumber(value)}`
        : SignedWeight(value);
}

function keywordWeightText(entry)
{
    if (entry.flat !== undefined)
    {
        return SignedWeight(entry.flat);
    }
    return entry.multiplier === undefined
        ? SignedWeight(0)
        : `${MULTIPLIER_GLYPH}${shownNumber(entry.multiplier)}`;
}

function chipOf(def, id, kind, entry, deps)
{
    const isTag = kind === DescribeKind.tag;
    const weightText = isTag
        ? TagWeightText(entry)
        : keywordWeightText(entry);
    return {
        id,
        kind,
        weightText,
        weight: isTag
            ? TagValueOf(entry)
            : null,
        editable: isTag,
        warning: deps.warningOf?.(def, { kind, key: id }) ?? null,
        tip: tagsWords('chipTip', { about: deps.tipOf(kind, id), weight: weightText }).trim(),
    };
}

/** The chips of a card: its keywords first, then its shown tags, as Studio lists them. */
export function TagChips(def, deps = DefaultTagDeps)
{
    if (!def)
    {
        return [];
    }
    const keywords = (def.keywords || [])
        .map((id) => chipOf(def, id, DescribeKind.keyword, deps.keywordEntryOf(id), deps));
    const shown = deps.shownTagsOf(def)
        .map((id) => chipOf(def, id, DescribeKind.tag, deps.tagEntryOf(id), deps));
    return [...keywords, ...shown];
}

/** The family of a tag: the text before its first : or . (the picker groups by it). */
export function TagFamily(id)
{
    return id.split(FAMILY_PATTERN)[FIRST_PART];
}

function candidateOf(choice, def, deps)
{
    const isKeyword = choice.value.startsWith(tagsSection.kindPrefixes.keyword);
    const prefix = isKeyword
        ? tagsSection.kindPrefixes.keyword
        : tagsSection.kindPrefixes.tag;
    const id = choice.value.slice(prefix.length);
    const owned = isKeyword
        ? def.keywords || []
        : def.tags || [];
    if (owned.includes(id))
    {
        return null;
    }
    const kind = isKeyword
        ? DescribeKind.keyword
        : DescribeKind.tag;
    return {
        value: choice.value,
        id,
        label: choice.label,
        kind,
        family: isKeyword
            ? tagsSection.keywordFamily
            : TagFamily(id),
        recent: Boolean(choice.hint),
        weightText: isKeyword
            ? keywordWeightText(deps.keywordEntryOf(id))
            : TagWeightText(deps.tagEntryOf(id)),
        tip: deps.tipOf(kind, id),
    };
}

/** The text to offer Create for: the trimmed search, unless a candidate already has that id. */
export function CreateOffer(candidates, query)
{
    const typed = String(query ?? '').trim();
    const wanted = typed.toLowerCase();
    const known = candidates.some((candidate) => candidate.id.toLowerCase() === wanted);
    return known
        ? ''
        : typed;
}

/** The words a Create row shows for the typed text: { label, tip }. */
export function CreateRowWords(creator, text)
{
    return {
        label: tagsWords(creator.textKey, { text }),
        tip: tagsWords(creator.tipKey),
    };
}

/** The tags and keywords + Add offers: those the card lacks, recent ones flagged. */
export function TagCandidates(def, deps = DefaultTagDeps)
{
    return FeatureChoices(tagsSection.addPrefixes, deps.choiceDeps)
        .map((choice) => candidateOf(choice, def, deps))
        .filter(Boolean);
}
