// Effects (E3): the card's effects, one row each, as the mockup's effectsSection draws them.
// + Add opens Studio's own Add feature list narrowed to effects and statuses. Every change goes
// to Studio as one undoable edit, so the card face and its score follow.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { EffectRowNode } from './effectRow.js';
import { EffectRows, StatusChoices, StatusName } from './effectsViewModel.js';
import { FeatureChoices } from './featureChoices.js';
import { FeatureEdits } from './featureEdits.js';
import { AddLink, EmptyLine, MutedLine, ToastWithUndo } from './inspectorUi.js';
import { DecorateSectionLabel } from './sectionChrome.js';

const { effects } = inspector;
const EFFECTS_TEXT = 'workspaceInspector.effects';
const NO_CARD_TEXT = 'workspaceInspector.basics.noCard';

function effectsWords(key, tokens)
{
    return StudioText(`${EFFECTS_TEXT}.${key}`, tokens);
}

function addFeature(card, choices, value)
{
    const picked = choices.find((choice) => choice.value === value);
    FeatureEdits.addFeature(card.id, value);
    ToastWithUndo(effectsWords('added', { name: picked?.label ?? value }));
}

// A status entry reads as the status's own name with its per-stack weight; Studio's raw label
// stays as the tip, so searching for the id still finds it.
function readableChoices(choices)
{
    const hints = new Map(StatusChoices().map((status) => [status.value, status.hint]));
    return choices.map((choice) =>
    {
        if (!choice.value.startsWith(effects.statusAddPrefix))
        {
            return choice;
        }
        const status = choice.value.slice(effects.statusAddPrefix.length);
        return {
            ...choice,
            label: StatusName(status),
            tip: choice.label,
            hint: choice.hint || hints.get(status) || '',
        };
    });
}

function addEffectPicker(anchor, card)
{
    const choices = readableChoices(FeatureChoices(effects.addPrefixes));
    ValuePicker(
        anchor,
        choices,
        null,
        (value) => addFeature(card, choices, value),
        {
            placeholder: effectsWords('searchAdd'),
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
        effectsWords('add'),
        effectsWords('addTip'),
        (anchor) => addEffectPicker(anchor, card),
    );
    DecorateSectionLabel(label, inspector.ids.effects, card, [add]);
    const list = EffectRows(card);
    list.forEach((row) => rows.append(EffectRowNode(card, row)));
    if (!list.length)
    {
        rows.append(MutedLine(effectsWords('none')));
    }
}
