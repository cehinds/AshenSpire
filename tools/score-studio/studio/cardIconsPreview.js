// The Card icons view's preview strip: real cards drawn by the Studio's own card renderer.
import viewTable from './cardIconsView.json' with { type: 'json' };
import { state } from './studioState.js';
import { RenderCardWithLayers } from './cardFace.js';
import {
    Make,
    Section,
} from './cardIconsParts.js';
import { StudioText } from '../studioText.js';

const { classes } = viewTable;

function previewCards()
{
    const wanted = viewTable.previewCardIds
        .map(id => state.cards.find(card => card.id === id))
        .filter(Boolean);
    const spares = state.cards.filter(card => !viewTable.previewCardIds.includes(card.id));
    return [...wanted, ...spares].slice(0, viewTable.previewCardCount);
}

export class CardIconsPreview
{
    constructor()
    {
        this.strip = Make('div', classes.preview);
        this.element = Section(
            StudioText('cardIcons.view.preview'),
            StudioText('cardIcons.view.previewTip'),
        );
        this.element.append(this.strip);
    }

    /** Draws the cards again; the rail they show is whatever the preview config now says. */
    Refresh()
    {
        const cards = previewCards();
        this.strip.replaceChildren();
        if (cards.length === 0)
        {
            this.strip.textContent = StudioText('cardIcons.view.empty');
            return;
        }
        for (const card of cards)
        {
            const slot = Make('div', classes.previewCard);
            this.strip.append(slot);
            RenderCardWithLayers(card, slot);
        }
    }
}
