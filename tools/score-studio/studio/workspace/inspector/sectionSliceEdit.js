// Puts a section's saved keys back on the card through Studio's edit function, so history, the
// draft, the card's tile and its score follow and the step is one undoable change.
import tools from '../config/sectionTools.json' with { type: 'json' };
import { MutateSelectedCard } from '../../cardEdit.js';
import { WithCardSelected } from './cardFieldEdits.js';

const { memory } = tools;
const KEEP_NAMES = {
    autoName: false,
    autoText: false,
};

function restoreKeys(sectionId, data)
{
    return (def) =>
    {
        for (const key of memory.keys[sectionId])
        {
            if (key in data)
            {
                def[key] = structuredClone(data[key]);
                continue;
            }
            delete def[key];
        }
    };
}

/** Writes the slice text (from sectionMemory.js) onto the card as one edit. */
export function WriteSlice(sectionId, cardId, sliceText)
{
    const data = JSON.parse(sliceText);
    WithCardSelected(
        cardId,
        () => MutateSelectedCard(restoreKeys(sectionId, data), KEEP_NAMES),
    );
}
