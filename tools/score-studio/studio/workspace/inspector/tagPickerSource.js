// What every tag picker shares: the active tags it lists, and the Create row it offers when a
// typed name matches none, so the card Tags picker and the condition picker act alike.
import { StudioText } from '../../../studioText.js';
import words from './tagPickerSource.json' with { type: 'json' };
import { CreateMasterTag } from './tagCreateFlow.js';
import { TagChoices } from './triggerTagChoices.js';

/** { value, label, hint } per active tag, the one list the condition pickers draw from. */
export function TagPickerChoices()
{
    return TagChoices();
}

/** Opens the Create tag dialog for the typed text, worded for `context`; resolves to the new tag's id, or null. */
export async function CreateTagFromText(text, context)
{
    const created = await CreateMasterTag(text, context);
    return created?.id ?? null;
}

/** The ValuePicker `create` option: a row for a typed name no tag has; onCreated gets the id. */
export function TagCreateRow(onCreated, context)
{
    return {
        label: (text) => StudioText(words.createTextKey, { text }),
        tip: StudioText(words.createTipKey),
        run: async (text) =>
        {
            const id = await CreateTagFromText(text, context);
            if (id)
            {
                onCreated(id);
            }
        },
    };
}
