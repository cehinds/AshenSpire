import { CardTrimCatalog } from '../../../src/ui/components/cardTrim.js';
import { StudioText } from '../studioText.js';
import { MutateSelectedCard } from './cardEdit.js';
import { studioRegistries } from './studioCore.js';

function setTrim(card, trim)
{
    if (trim)
    {
        card.art = { ...card.art, trim };
        return;
    }
    if (card.art)
    {
        delete card.art.trim;
        if (!Object.keys(card.art).length)
        {
            delete card.art;
        }
    }
}

export function CardTrimPicker(def)
{
    const label = document.createElement('label');
    label.className = 'card-design-trim';
    label.textContent = StudioText('artTab.trim.label');
    const select = document.createElement('select');
    select.dataset.cardTrimPicker = '';
    select.add(new Option(StudioText('artTab.trim.default'), ''));
    for (const [id, trim] of Object.entries(CardTrimCatalog(studioRegistries)))
    {
        const text = [trim.name, ...(trim.tags || [])].join(' · ');
        select.add(new Option(text, id));
    }
    select.value = def.art?.trim || '';
    select.addEventListener('change', () =>
    {
        const trim = select.value;
        MutateSelectedCard((card) => setTrim(card, trim), { autoName: false, autoText: false });
    });
    label.append(select);
    return label;
}
