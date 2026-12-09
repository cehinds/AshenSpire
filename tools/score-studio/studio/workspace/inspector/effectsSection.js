// Effects (E3): the card's effects, one row each, as the mockup's effectsSection draws them.
// + Add opens Studio's own Add feature list narrowed to effects and statuses. Every change goes
// to Studio as one undoable edit, so the card face and its score follow.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { EffectRowNode } from './effectRow.js';
import { EffectRows } from './effectsViewModel.js';
import { FeatureEdits } from './featureEdits.js';
import { AddLink, EmptyLine, MutedLine, ToastWithUndo } from './inspectorUi.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { CardEffectChoices } from './triggerEffectChoices.js';
import { TriggeredEffectRows } from './triggersModel.js';

const { classes, attributes, effects, triggersSection } = inspector;
const { wordIds: effectWordIds } = effects;
const EFFECTS_TEXT = effects.textPath;
const NO_CARD_TEXT = effects.noCardText;
const PATH_SEP = triggersSection.pathSeparator;
const PULSE_MS = effects.triggerPulseMs;
const TRIGGER_SCROLL_OPTIONS = effects.triggerScrollOptions;

function effectsWords(key, tokens)
{
    return StudioText([EFFECTS_TEXT, key].join(PATH_SEP), tokens);
}

function addFeature(card, choices, value)
{
    const picked = choices.find((choice) => choice.value === value);
    FeatureEdits.addFeature(card.id, value);
    ToastWithUndo(effectsWords(effectWordIds.added, { name: picked?.label ?? value }));
}

function addEffectPicker(anchor, card)
{
    const choices = CardEffectChoices();
    ValuePicker(
        anchor,
        choices,
        null,
        (value) => addFeature(card, choices, value),
        {
            grouped: true,
            placeholder: effectsWords(effectWordIds.searchAdd),
            rank: RankFeatureChoices,
        },
    );
}

function focusTriggerBlock(triggerIndex)
{
    const wanted = String(triggerIndex);
    const target = [...document.querySelectorAll(effects.triggerBlockSelector)]
        .find((node) => node.dataset[attributes.trigger] === wanted);
    if (!target)
    {
        return;
    }
    target.scrollIntoView?.(TRIGGER_SCROLL_OPTIONS);
    target.classList.add(effects.classes.triggeredPulse);
    setTimeout(() => target.classList.remove(effects.classes.triggeredPulse), PULSE_MS);
}

function triggeredEffectRowNode(row)
{
    const line = El(DomTag.Div, effects.classes.triggeredRow);
    line.dataset[attributes.trigger] = String(row.triggerIndex);
    line.title = effectsWords(effectWordIds.triggeredTip, { preview: row.previewText });
    const summaryParts = [row.name];
    if (row.countText)
    {
        summaryParts.push(row.countText);
    }
    const summary = summaryParts.join(effects.stepper.space);
    const labelText = row.targetText
        ? [summary, effects.separator, row.targetText].join(effects.stepper.space)
        : summary;
    line.append(
        El(DomTag.Span, '', labelText),
        El(DomTag.Span, classes.grow),
        El(DomTag.Span, effects.classes.triggeredBadge, row.conditionText),
    );
    line.addEventListener(DomEvent.Click, () => focusTriggerBlock(row.triggerIndex));
    return line;
}

function triggeredEffectsGroup(triggered)
{
    const group = El(DomTag.Div, effects.classes.triggeredGroup);
    group.append(
        El(DomTag.Div, effects.classes.triggeredHead, effectsWords(effectWordIds.triggeredHead)),
        ...triggered.map(triggeredEffectRowNode),
    );
    return group;
}

/** Fills the Effects section: the + Add link and chrome on the label, a row per effect. */
export function FillEffectsSection(rows, label, card)
{
    if (!card)
    {
        rows.append(EmptyLine(StudioText(NO_CARD_TEXT)));
        return;
    }
    const add = AddLink(
        effectsWords(effectWordIds.add),
        effectsWords(effectWordIds.addTip),
        (anchor) => addEffectPicker(anchor, card),
    );
    if (effects.alwaysShowAdd)
    {
        add.classList.add(effects.classes.alwaysVisible);
    }
    DecorateSectionLabel(
        label,
        inspector.ids.effects,
        card,
        [add],
    );
    const list = EffectRows(card);
    list.forEach((row) => rows.append(EffectRowNode(card, row)));
    const triggered = TriggeredEffectRows(card);
    if (triggered.length)
    {
        rows.append(triggeredEffectsGroup(triggered));
    }
    if (!list.length && !triggered.length)
    {
        rows.append(MutedLine(effectsWords(effectWordIds.none)));
    }
}
