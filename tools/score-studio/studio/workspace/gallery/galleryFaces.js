// The card and equipment faces of the gallery tiles. A face is drawn once, when its tile nears the
// viewport, and kept while the record and the history revision stay the same, so a redraw of the
// dock does not rebuild every face.
import gallery from '../config/galleryConfig.js';
import { DomTag } from '../../kit/dom.js';
import { HistoryRevision } from '../../history.js';
import { CreateLazyRenderer } from '../../kit/lazyRender.js';
import { CardFaceStage } from '../../cardGalleryTiles.js';
import { RenderItemCardPreview } from '../../itemsGallery.js';
import { El } from '../kit/el.js';
import {
    FooterMarkSignature,
    RulesTextBoxSignature,
    TextRulesSignature,
} from '../../../engineAdapter.js';

const { classes, kinds, limits, revisionSeparator } = gallery;
const GLANCE_LEVEL = 'glance';
const faces = new Map();
const observerOptions = { rootMargin: limits.faceMargin };
const lazyFaces = CreateLazyRenderer(
    typeof IntersectionObserver === 'function'
        ? callback => new IntersectionObserver(callback, observerOptions)
        : null,
);

function faceKey(entry)
{
    return `${entry.kind}${revisionSeparator}${entry.id}`;
}

function faceSignature(entry)
{
    return `${HistoryRevision()}${revisionSeparator}${RulesTextBoxSignature()}`
        + `${revisionSeparator}${TextRulesSignature()}`
        + `${revisionSeparator}${FooterMarkSignature()}`
        + `${revisionSeparator}${JSON.stringify(entry.def)}`;
}

function drawFace(entry, art)
{
    if (entry.kind === kinds.card)
    {
        art.append(CardFaceStage(entry.def));
        return;
    }
    RenderItemCardPreview(
        entry.def,
        art,
        GLANCE_LEVEL,
    );
}

function newFace(entry, signature)
{
    const art = El(DomTag.Div, classes.faceArt);
    const face = {
        signature,
        art,
        drawn: false,
    };
    face.raw = null;
    face.draw = () =>
    {
        face.drawn = true;
        drawFace(entry, art);
        face.raw = art.innerHTML;
    };
    return face;
}

// A drawn face whose new drawing is the same markup is kept as it is, so a change that does not
// reach the face (a history step, another card's edit) leaves its images alone.
function sameDrawing(face, entry, signature)
{
    if (!face?.drawn)
    {
        return null;
    }
    const candidate = newFace(entry, signature);
    candidate.draw();
    if (candidate.raw !== face.raw)
    {
        return candidate;
    }
    face.signature = signature;
    return face;
}

/** The face node of a card or equipment row; drawn when it nears the viewport. */
export function FaceFor(entry)
{
    const key = faceKey(entry);
    const signature = faceSignature(entry);
    let face = faces.get(key);
    if (!face || face.signature !== signature)
    {
        face = sameDrawing(face, entry, signature) ?? newFace(entry, signature);
        faces.set(key, face);
    }
    if (!face.drawn)
    {
        lazyFaces.Watch(face.art, face.draw);
    }
    return face.art;
}

/**
 * Forgets the faces still waiting inside a holder about to be redrawn; the tiles that keep them
 * watch them again, and the waiting faces of other sections are left alone.
 */
export function ForgetFacesIn(holder)
{
    lazyFaces.ForgetWithin(holder);
}

/** Forgets the waiting faces no longer in the page; a tile that keeps one watches it again. */
export function ForgetDetachedFaces()
{
    lazyFaces.ForgetDetached();
}

/** Starts a redraw of the whole gallery: faces still waiting are watched again by their tiles. */
export function BeginFaces()
{
    lazyFaces.Reset();
}

/** Forgets the faces of rows that are gone. */
export function KeepFaces(entries)
{
    const live = new Set(entries.map(faceKey));
    for (const key of [...faces.keys()])
    {
        if (!live.has(key))
        {
            faces.delete(key);
        }
    }
}
