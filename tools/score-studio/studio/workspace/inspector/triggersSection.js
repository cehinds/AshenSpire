// Triggers (E6): the card's own triggers. The rows are the generic Triggers editor (a custom
// tag's editor draws the same one); this binds it to the card, so each change goes to Studio as
// one undoable edit, like the Effects section.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { MutateSelectedCard } from '../../cardEdit.js';
import { WithCardSelected } from './cardFieldEdits.js';
import { EmptyLine, ToastWithUndo } from './inspectorUi.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { TagChoices } from './triggerTagChoices.js';
import { TriggerRowNodes, TriggersAddLink } from './triggersEditor.js';

function cardBinding(card)
{
    return {
        record: card,
        edit: (change) => WithCardSelected(card.id, () => MutateSelectedCard(change)),
        announce: ToastWithUndo,
        tagChoices: TagChoices,
    };
}

/** Fills the Triggers section: the + Add link and chrome on the label, a row per trigger. */
export function FillTriggersSection(rows, label, card)
{
    if (!card)
    {
        rows.append(EmptyLine(StudioText(inspector.triggersSection.noCardText)));
        return;
    }
    const binding = cardBinding(card);
    DecorateSectionLabel(label, inspector.ids.triggers, card, [TriggersAddLink(binding)]);
    rows.append(...TriggerRowNodes(binding));
}
