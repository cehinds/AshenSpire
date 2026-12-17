// Tags (E4): the card's tags and keywords as chips, as the mockup's tagsSection draws them.
// + Add opens the tag picker; × removes; a tag's weight opens a list to set it. Adds and
// removes go to Studio as undoable edits, a weight stages like an edit in the Weights view.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { MakeActivatable } from '../kit/activatable.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { FeatureEdits } from './featureEdits.js';
import { AddLink, EmptyLine, MutedLine, ToastWithUndo } from './inspectorUi.js';
import { RedrawInspector } from './inspectorRedraw.js';
import { ShownParts } from './inspectorState.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { WarningChip } from './warningChip.js';
import { OpenTagPicker } from './tagPicker.js';
import { SignedWeight, TagCandidates, TagChips } from './tagsViewModel.js';
import { CreateMechanic } from './mechanicCreateFlow.js';
import { CreateTagFromText } from './tagPickerSource.js';

const { classes, attributes, glyphs, tagsSection } = inspector;
const TAGS_TEXT = 'workspaceInspector.tags';
const NO_CARD_TEXT = 'workspaceInspector.basics.noCard';
const KEYWORD_KIND = 'keyword';
const WEIGHTS_PART = 'weights';

function tagsWords(key, tokens)
{
    return StudioText(`${TAGS_TEXT}.${key}`, tokens);
}

function pickedId(value)
{
    const prefix = tagsSection.addPrefixes.find((own) => value.startsWith(own));
    return value.slice(prefix.length);
}

function addTag(card, value)
{
    FeatureEdits.addFeature(card.id, value);
    ToastWithUndo(tagsWords('added', { name: pickedId(value) }));
}

async function createTag(card, text, creator)
{
    const createdId = await CreateTagFromText(text);
    if (!createdId)
    {
        return;
    }
    FeatureEdits.addFeature(card.id, `${tagsSection.kindPrefixes.tag}${createdId}`);
    ToastWithUndo(tagsWords(creator.doneKey, { name: createdId }));
}

async function createMechanic(card, text, creator)
{
    const created = await CreateMechanic(text);
    if (!created)
    {
        return;
    }
    FeatureEdits.addFeature(card.id, `${tagsSection.kindPrefixes.keyword}${created.id}`);
    ToastWithUndo(tagsWords(creator.doneKey, { name: created.id }));
}

// Each creator the picker offers has a handler here, named by its id in the config.
const creatorHandlers = {
    tag: createTag,
    mechanic: createMechanic,
};

function runCreator(card, creator, text)
{
    return creatorHandlers[creator.id](card, text, creator);
}

function removeChip(card, chip)
{
    const remove = chip.kind === KEYWORD_KIND
        ? FeatureEdits.removeKeyword
        : FeatureEdits.removeTag;
    remove(card.id, chip.id);
    ToastWithUndo(tagsWords('removed', { name: chip.id }));
}

function weightChoices()
{
    return tagsSection.weightChoices.map((value) => (
        {
            value,
            label: SignedWeight(value),
        }
    ));
}

// A tag's weight is staged like a Weights edit, outside the card's history, so its toast
// carries its own Undo that stages the earlier weight again.
function setWeight(chip, value)
{
    if (value === chip.weight)
    {
        return;
    }
    const restore = () =>
    {
        FeatureEdits.setTagWeight(chip.id, chip.weight);
        RedrawInspector();
    };
    FeatureEdits.setTagWeight(chip.id, value);
    ToastWithUndo(tagsWords('weightStaged', { name: chip.id, value }), restore);
    RedrawInspector();
}

function weightSpan(chip)
{
    const weight = El(DomTag.Span, classes.weight, chip.weightText);
    if (!chip.editable)
    {
        return weight;
    }
    weight.title = tagsWords('weightTip', { weight: chip.weightText });
    Object.assign(weight.style, tagsSection.weightStyle);
    weight.append(El(DomTag.Span, classes.caret, glyphs.view));
    MakeActivatable(weight, weight.title);
    weight.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ValuePicker(
            weight,
            weightChoices(),
            chip.weight,
            (value) => setWeight(chip, value),
            { allowNumber: true, placeholder: tagsWords('searchWeight') },
        );
    });
    return weight;
}

function removeButton(card, chip)
{
    const remove = El(DomTag.Button, classes.remove, glyphs.remove);
    remove.setAttribute(DomAttr.ariaLabel, tagsWords('removeLabel', { name: chip.id }));
    remove.addEventListener(DomEvent.Click, () => removeChip(card, chip));
    return remove;
}

function chipNode(card, chip)
{
    const node = El(DomTag.Span, classes.chip);
    node.dataset[attributes.tag] = chip.id;
    node.title = chip.tip;
    node.append(chip.id);
    if (ShownParts(inspector.ids.tags).includes(WEIGHTS_PART))
    {
        node.append(weightSpan(chip));
    }
    node.append(removeButton(card, chip));
    if (chip.warning)
    {
        node.append(WarningChip(chip.warning));
    }
    return node;
}

/** Fills the Tags section: the + Add link and chrome on the label, a chip per tag and keyword. */
export function FillTagsSection(rows, label, card)
{
    if (!card)
    {
        rows.append(EmptyLine(StudioText(NO_CARD_TEXT)));
        return;
    }
    const add = AddLink(
        tagsWords('add'),
        tagsWords('addTip'),
        (anchor) => OpenTagPicker(
            anchor,
            TagCandidates(card),
            (value) => addTag(card, value),
            tagsSection.creators,
            (creator, text) => runCreator(card, creator, text),
        ),
    );
    DecorateSectionLabel(label, inspector.ids.tags, card, [add]);
    const chips = TagChips(card);
    if (!chips.length)
    {
        rows.append(MutedLine(tagsWords('none')));
        return;
    }
    const holder = El(DomTag.Div, classes.chips);
    chips.forEach((chip) => holder.append(chipNode(card, chip)));
    rows.append(holder);
}
