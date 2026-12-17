// The "Edits rule ..." chip on a selection whose text rule also governs parts outside it, and the
// switch that forks a narrower rule first. The notice is worked out from the draft text rules.
import {
    NarrowRuleIndex,
    RuleSectionLabels,
    SharedRuleInfo,
} from '../../engineAdapter.js';
import { FacePartById } from '../faceSelection.js';
import cardPreview from '../workspace/config/cardPreview.json' with { type: 'json' };
import { OpenFileRoot } from './contentRoot.js';
import textConfig from './textDriver.json' with { type: 'json' };
import config from './sharedRule.json' with { type: 'json' };

const { words, tokens } = config;
let onlyThisCardType = cardPreview.sharedRuleEdit.default === cardPreview.sharedRuleEdit.narrow;

function fill(template, values)
{
    return Object.entries(values)
        .reduce((text, [token, value]) => text.replaceAll(tokens[token], value), template);
}

/** True when an edit forks a rule for this card type before writing. */
export function OnlyThisCardType()
{
    return onlyThisCardType;
}

/** Sets whether edits fork a narrower rule first. */
export function SetOnlyThisCardType(flag)
{
    onlyThisCardType = Boolean(flag);
}

function scopeText(cardTypes, narrow)
{
    const types = cardTypes.join(words.joiner);
    if (narrow)
    {
        return fill(words.scopeNarrow, { types });
    }
    return cardTypes.length
        ? fill(words.scopeTypes, { types })
        : words.scopeAll;
}

function cardTypeOf(element)
{
    return element.closest(textConfig.faceSelector)?.dataset[textConfig.cardTypeKey]
        ?? textConfig.blank;
}

function isTextPart(entry)
{
    return FacePartById(entry.partId)?.kind === textConfig.textPartKind
        && entry.partId !== textConfig.boxPartId;
}

/**
 * The notice for the selected text parts: { text, narrow } or null when no rule is shared.
 * @param {{entry: object, element: Element}[]} items The selected, handled parts.
 */
export async function SharedRuleNotice(items)
{
    const texts = items.filter((item) => isTextPart(item.entry));
    if (!texts.length)
    {
        return null;
    }
    const file = await OpenFileRoot(textConfig.file, textConfig.rootPath, textConfig.section);
    const draft = file.root()[textConfig.rulesKey];
    const selectedIds = texts.map((item) => item.entry.partId);
    for (const item of texts)
    {
        const cardType = cardTypeOf(item.element);
        const shared = SharedRuleInfo(draft, item.entry.partId, cardType, selectedIds);
        const narrow = !shared && onlyThisCardType
            && NarrowRuleIndex(draft, item.entry.partId, cardType) >= 0;
        if (shared || narrow)
        {
            const info = shared ?? {
                sectionIds: [item.entry.partId],
                cardTypes: [cardType],
            };
            return {
                narrow: Boolean(narrow),
                text: fill(words.notice, {
                    rule: RuleSectionLabels(draft, info.sectionIds).join(words.joiner),
                    scope: scopeText(info.cardTypes, narrow),
                }),
            };
        }
    }
    return null;
}

/** Builds the chip element: the notice text and the Only this card type switch. */
export function SharedRuleChip(notice, onToggle)
{
    const chip = document.createElement(config.dom.tag);
    chip.className = config.classes.chip;
    chip.append(document.createTextNode(notice.text));
    const label = document.createElement(config.dom.labelTag);
    label.className = config.classes.toggle;
    label.setAttribute(config.dom.title, words.toggleHint);
    const box = document.createElement(config.dom.inputTag);
    box.type = config.dom.checkbox;
    box.checked = onlyThisCardType;
    box.addEventListener(config.dom.change, () =>
    {
        SetOnlyThisCardType(box.checked);
        onToggle();
    });
    label.append(box, document.createTextNode(words.toggle));
    chip.append(label);
    return chip;
}
