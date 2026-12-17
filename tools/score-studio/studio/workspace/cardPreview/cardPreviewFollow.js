// Opens the Card preview when a Game rules section that changes the card face is shown, and
// keeps it current as the card is selected and its rules are edited.
import config from '../config/cardPreview.json' with { type: 'json' };
import { RevealPane } from '../hosted/revealPane.js';
import { CardPreviewEnabled, CardPreviewSections } from '../settings/layoutDefaults.js';
import { OnGalleryRedrawRequest } from '../gallery/galleryRedraw.js';
import { WhenThawed } from '../../fitFreeze.js';
import { DrawCardPreview } from './cardPreviewPane.js';

let redrawTimer = null;
let stopGalleryFollow = null;

/** Redraws the preview soon, so a burst of edits draws once. */
export function RedrawCardPreview()
{
    clearTimeout(redrawTimer);
    redrawTimer = setTimeout(() => WhenThawed(DrawCardPreview), config.redrawDelayMs);
}

function onSection(event)
{
    const sectionId = event?.detail?.sectionId;
    if (!CardPreviewEnabled() || !CardPreviewSections().includes(sectionId))
    {
        return;
    }
    DrawCardPreview();
    RevealPane(config.paneId);
}

/** Starts following the Game rules sections; later calls do nothing more. */
export function InstallCardPreview()
{
    window.removeEventListener(config.sectionEvent, onSection);
    window.removeEventListener(config.syncEvent, RedrawCardPreview);
    window.addEventListener(config.sectionEvent, onSection);
    window.addEventListener(config.syncEvent, RedrawCardPreview);
    stopGalleryFollow?.();
    stopGalleryFollow = OnGalleryRedrawRequest(RedrawCardPreview);
}
