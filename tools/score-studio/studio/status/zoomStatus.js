// The card gallery's zoom: the percent its zoom control already shows, and a way to set it from
// the status bar by moving that control's slider.
import { DEFAULT_GALLERY_SIZE } from '../../galleryZoom.js';

const PERCENT_SCALE = 100;
const SLIDER_EVENT = 'input';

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
        slider.value = String(Math.round(percent / PERCENT_SCALE * DEFAULT_GALLERY_SIZE));
        slider.dispatchEvent(new document.defaultView.Event(SLIDER_EVENT, { bubbles: true }));
    };
    return read;
}
