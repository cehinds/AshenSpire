// A string-list field marked `kind: tags` as the card inspector draws tags: a chip per tag with a
// × on hover, and + Add opening the shared tag picker (with its Create tag row).
import inspector from './workspace/config/inspector.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomAttr, DomEvent, DomTag } from './kit/dom.js';
import { RegisterTagChips } from '../contentEditor/formKit/tagChipsField.js';
import { El } from './workspace/kit/el.js';
import { ValuePicker } from './workspace/kit/valuePicker.js';
import { AddLink } from './workspace/inspector/inspectorUi.js';
import {
    TagCreateRow,
    TagPickerChoices,
} from './workspace/inspector/tagPickerSource.js';
import words from './tagChipsControl.json' with { type: 'json' };

const { classes, glyphs } = inspector;

function wordsFor(key, tokens)
{
    return StudioText(words.textKeys[key], tokens);
}

function chipOf(tag, onRemove)
{
    const chip = El(DomTag.Span, classes.chip, tag);
    const remove = El(DomTag.Button, classes.remove, glyphs.remove);
    remove.setAttribute(DomAttr.ariaLabel, wordsFor(words.keys.removeLabel, { name: tag }));
    remove.addEventListener(DomEvent.Click, onRemove);
    chip.append(remove);
    return chip;
}

function openPicker(anchor, items, addTag)
{
    const free = TagPickerChoices().filter((choice) => !items.includes(choice.value));
    ValuePicker(
        anchor,
        free,
        null,
        addTag,
        {
            placeholder: wordsFor(words.keys.search),
            create: TagCreateRow(addTag, words.createContext),
        },
    );
}

/** Adds the tag unless the list already has it; true when it was added. */
export function AddTagOnce(items, tag, change)
{
    if (items.includes(tag))
    {
        return false;
    }
    change(() => items.push(tag));
    return true;
}

/**
 * The control: `change(mutate)` applies a change to the items and redraws, as the list renderer's
 * Change does for its rows.
 */
function tagChipsControl(items, change)
{
    const addTag = (tag) => AddTagOnce(items, tag, change);
    const add = AddLink(
        wordsFor(words.keys.add),
        wordsFor(words.keys.addTip),
        (anchor) => openPicker(anchor, items, addTag),
    );
    const chips = El(DomTag.Div, classes.chips);
    items.forEach((tag, index) =>
    {
        chips.append(chipOf(tag, () => change(() => items.splice(index, 1))));
    });
    const head = El(words.headTag, words.emptyOwn);
    head.append(chips, add);
    return head;
}

/** Hands the list renderer this control; safe to call more than once. */
export function RegisterStudioTagChips()
{
    RegisterTagChips(tagChipsControl);
}
