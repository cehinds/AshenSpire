// Which Card basics fields changed since the section was last applied (or the card saved): the
// ones whose dot shows. Each field's words are compared before and after, so a field that shares
// a key with another (School and Target both use the tags) still shows alone.
import inspector from '../config/inspector.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { IsStudioPackCardId } from '../../../studioSaveFiles.js';
import { CardCanSave } from '../../cardSaveButton.js';
import { BasicsRows } from './cardViewModel.js';
import { SectionChanged } from './sectionMemory.js';
import { MemoryFor } from './sectionTools.js';

const sectionId = inspector.ids.basics;

// The card as the section last kept it: its keys put back, every other key as it is now.
function cardAsApplied(card, savedText)
{
    const saved = JSON.parse(savedText);
    const earlier = { ...card };
    for (const key of tools.memory.keys[sectionId])
    {
        if (key in saved)
        {
            earlier[key] = saved[key];
            continue;
        }
        delete earlier[key];
    }
    return earlier;
}

/** The ids of the fields shown whose value differs from what was last applied or saved. */
export function ChangedFieldIds(card, shownIds)
{
    const memory = MemoryFor(sectionId, card);
    const savedToFile = IsStudioPackCardId(card.id) && !CardCanSave(card.id);
    if (!SectionChanged(memory) || savedToFile)
    {
        return new Set();
    }
    const before = BasicsRows(cardAsApplied(card, memory.saved), shownIds);
    const after = BasicsRows(card, shownIds);
    return new Set(
        after
            .filter((row, at) => row.text !== before[at].text)
            .map((row) => row.id),
    );
}
