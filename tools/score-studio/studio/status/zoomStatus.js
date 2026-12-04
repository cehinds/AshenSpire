// The card gallery's zoom: the percent its zoom control already shows, and a way to set it from
// the status bar by moving that control's slider.
import table from './statusItems.json' with { type: 'json' };
import { DEFAULT_GALLERY_SIZE } from '../../galleryZoom.js';

const settings = table.zoom;

/**
 * options.outputId: the element that holds the percent text.
 * options.sliderId: the zoom slider; a step moves it, and the gallery follows.
 */
export function Create({ document, options })
{
    const read = () => document.getElementById(options.outputId)?.textContent;
    read.Choose = (percent) =>
    {
        const slider = document.getElementById(options.sliderId);
        if (!slider)
        {
            return;
        }
        const size = Math.round(percent / settings.percentScale * DEFAULT_GALLERY_SIZE);
        slider.value = String(size);
        const moved = new document.defaultView.Event(settings.sliderEvent, { bubbles: true });
        slider.dispatchEvent(moved);
    };
    return read;
}
