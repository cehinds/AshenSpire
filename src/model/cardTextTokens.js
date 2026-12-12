// Text tokens in card text: {chain} or {power} is a tag from the tag tree, {attack} a stance from
// the stance list. One reader gives the name, icon and description; the UI draws the chip.
import { balanceCardText, nodes } from './effectConfig.js';
import { GameModuleDefaults, gameModule } from './gameProfile.js';

const NONE = '';

function tokenSettings()
{
    return balanceCardText.tokens;
}

function stanceRows(subject)
{
    const { stanceModule, stanceKey, stanceList } = tokenSettings();
    const live = subject
        ? gameModule(subject, stanceModule)
        : null;
    const settings = live ?? GameModuleDefaults(stanceModule);

    return settings?.[stanceKey]?.[stanceList] ?? [];
}

function stanceEntry(name, subject)
{
    const row = stanceRows(subject).find((candidate) => candidate.id === name);
    if (!row || row.enabled === false || !row.name)
    {
        return null;
    }

    return {
        kind: tokenSettings().kinds.stance,
        id: row.id,
        label: row.name,
        icon: row.icon ?? NONE,
        glyph: NONE,
        tip: row.tooltip ?? NONE,
    };
}

function localName(id)
{
    return id.split(tokenSettings().tagSeparator).at(-1);
}

function tagEntry(name)
{
    const node = nodes.find((candidate) => candidate.label && localName(candidate.id) === name);
    if (!node)
    {
        return null;
    }

    return {
        kind: tokenSettings().kinds.tag,
        id: node.id,
        label: node.label,
        icon: NONE,
        glyph: node.glyph ?? NONE,
        tip: node.blurb ?? NONE,
    };
}

/** The tag or stance a `{name}` token stands for, or null when it is neither. */
export function TextTokenEntry(name, subject = null)
{
    return stanceEntry(name, subject) ?? tagEntry(name);
}

/** One field of a stance's list row (a per-stance wording override), or undefined. */
export function StanceField(name, field, subject = null)
{
    return stanceRows(subject).find((candidate) => candidate.id === name)?.[field];
}

/** The token a tag id is written as in text: trait:chain is {chain}. */
export function TagTokenName(tagId)
{
    return localName(tagId);
}

/** The chip wording: the html of a drawn token, its tip attribute and the tip's space entity. */
export function TextChipWording()
{
    const { chip, chipStyle, chipLook, keywordChipLook, chipTip, tipSpace, tipSpaceFrom, sigilKind, kinds } =
        tokenSettings();

    return {
        chip,
        chipStyle,
        chipLook,
        keywordChipLook,
        chipTip,
        tipSpace,
        tipSpaceFrom,
        sigilKind,
        stanceKind: kinds.stance,
    };
}
