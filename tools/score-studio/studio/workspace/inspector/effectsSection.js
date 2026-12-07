// Effects (E3): the card's effects, one row each, as the mockup's effectsSection draws them.
// + Add opens Studio's own Add feature list narrowed to effects and statuses. Every change goes
// to Studio as one undoable edit, so the card face and its score follow.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { EffectRowNode } from './effectRow.js';
import { EffectRows } from './effectsViewModel.js';
import { FeatureEdits } from './featureEdits.js';
import { AddLink, EmptyLine, MutedLine, ToastWithUndo } from './inspectorUi.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { CardEffectChoices } from './triggerEffectChoices.js';

const { effects, triggersSection } = inspector;
const { wordIds: effectWordIds } = effects;
const EFFECTS_TEXT = effects.textPath;
const NO_CARD_TEXT = effects.noCardText;
const PATH_SEP = triggersSection.pathSeparator;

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
    if (!list.length)
    {
        rows.append(MutedLine(effectsWords(effectWordIds.none)));
    }
}
