// The box art of a deck or loadout: what a record may hold, how it is cleaned, and where the
// art sits in its box. Pure; nothing here touches the page or the stores.
import boxArtConfig from './boxArt.json' with { type: 'json' };

const {
    field,
    sources,
    keys,
    focus: focusLimits,
    zoom: zoomLimits,
    image: imageLimits,
    faceFraction,
} = boxArtConfig;
const FULL = 100;
const NO_SHRINK = 1;
const MIN_SIDE_PX = 1;

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteOr(value, fallback)
{
    const isBlank = value === null || value === undefined || value === '';
    const number = isBlank
        ? Number.NaN
        : Number(value);
    return Number.isFinite(number)
        ? number
        : fallback;
}

function clamp(value, low, high)
{
    return Math.min(high, Math.max(low, value));
}

/** The zoom held to its limits; a missing or bad zoom is the plain cover fit. */
export function ClampZoom(zoom)
{
    return clamp(
        finiteOr(zoom, zoomLimits.default),
        zoomLimits.min,
        zoomLimits.max,
    );
}

/** The focus held to 0 through 1: how far across the overflow the art is moved. */
export function ClampFocus(rawFocus)
{
    const pick = (value) => clamp(
        finiteOr(value, focusLimits.default),
        focusLimits.min,
        focusLimits.max,
    );
    return {
        x: pick(rawFocus?.x),
        y: pick(rawFocus?.y),
    };
}

function cardPart(raw)
{
    const cardId = String(raw[keys.cardId] ?? '').trim();
    return cardId
        ? {
            [keys.source]: sources.card,
            [keys.cardId]: cardId,
        }
        : null;
}

/** True for a data url of an allowed image type (no svg), as `data:image/webp;base64,...`. */
export function IsAllowedDataUrl(text)
{
    return typeof text === 'string'
        && imageLimits.dataUrlTypes.some((type) => text.startsWith(`${type};`));
}

function imagePart(raw)
{
    const asset = raw[keys.asset];
    const isStored = typeof asset === 'string'
        && IsAllowedDataUrl(asset)
        && asset.length <= imageLimits.maxStoredChars;
    if (!isStored)
    {
        return null;
    }
    const hasSize = [raw[keys.width], raw[keys.height]]
        .every((side) => Number.isFinite(side) && side > 0);
    return {
        [keys.source]: sources.image,
        [keys.asset]: asset,
        ...(hasSize
            ? cappedSize(raw[keys.width], raw[keys.height])
            : {}),
    };
}

// Both sides shrink by one factor, so a very large image keeps its aspect.
function cappedSize(width, height)
{
    const scale = shrinkToFit(Math.max(width, height), imageLimits.maxNaturalSidePx);
    const side = (value) => Math.max(MIN_SIDE_PX, Math.round(value * scale));
    return {
        [keys.width]: side(width),
        [keys.height]: side(height),
    };
}

function shrinkToFit(largest, limit)
{
    return Math.min(NO_SHRINK, limit / largest);
}

function sourcePart(raw)
{
    if (raw[keys.source] === sources.card)
    {
        return cardPart(raw);
    }
    return raw[keys.source] === sources.image
        ? imagePart(raw)
        : null;
}

/** A clean box art from whatever a record holds, or null when it holds none that can work. */
export function NormalizeBoxArt(raw)
{
    const part = isPlainObject(raw)
        ? sourcePart(raw)
        : null;
    if (!part)
    {
        return null;
    }
    const zoom = ClampZoom(raw[keys.zoom]);
    return {
        ...part,
        [keys.focus]: ClampFocus(raw[keys.focus]),
        [keys.zoom]: zoom,
    };
}

/**
 * The box art a tile draws: the clean art plus the card it names, or null when the art cannot
 * show (no art, an unknown card), so the tile keeps its icon.
 */
export function ResolveBoxArt(raw, cards)
{
    const clean = NormalizeBoxArt(raw);
    if (!clean || clean[keys.source] !== sources.card)
    {
        return clean;
    }
    const card = (cards || []).find((candidate) => candidate.id === clean[keys.cardId]);
    return card
        ? {
            ...clean,
            card,
        }
        : null;
}

/** A clean box art made from a card, with the focus in the middle at the plain fit. */
export function BoxArtFromCard(cardId)
{
    return NormalizeBoxArt({
        [keys.source]: sources.card,
        [keys.cardId]: cardId,
    });
}

/** The art with the natural size of a loaded image (width and height) written in. */
export function BoxArtWithSize(boxArt, size)
{
    return NormalizeBoxArt({
        ...boxArt,
        [keys.width]: size.naturalWidth ?? size.width,
        [keys.height]: size.naturalHeight ?? size.height,
    });
}

/** A clean box art made from a stored image and its natural size, or null when not an image. */
export function BoxArtFromImage(asset, size = {})
{
    return NormalizeBoxArt({
        [keys.source]: sources.image,
        [keys.asset]: asset,
        [keys.width]: size.width,
        [keys.height]: size.height,
    });
}

/** The same art with a new focus or zoom, held to the limits. */
export function WithView(boxArt, view = {})
{
    const zoom = ClampZoom(view.zoom ?? boxArt[keys.zoom]);
    return {
        ...boxArt,
        [keys.focus]: ClampFocus(view.focus ?? boxArt[keys.focus]),
        [keys.zoom]: zoom,
    };
}

/**
 * How the art lies in its box, in box widths: the art is cover-fitted (its short side meets the
 * box) and enlarged by the zoom. imageAspect: art width over height, null when unknown (then the
 * art is taken to match the box). boxAspect: box height over width.
 */
export function FitPlacement(imageAspect, boxAspect, zoom)
{
    const aspect = imageAspect > 0
        ? imageAspect
        : 1 / boxAspect;
    const cover = Math.max(1 / aspect, boxAspect);
    const enlarge = ClampZoom(zoom);
    const width = aspect * cover * enlarge;
    const height = cover * enlarge;
    return {
        width,
        height,
        overflowX: width - 1,
        overflowY: height - boxAspect,
    };
}

/** The art's width over height: a card's art part, or the stored size of an image (or null). */
export function ArtAspect(boxArt, cropAspect)
{
    if (boxArt?.[keys.source] === sources.card)
    {
        return cropAspect;
    }
    const width = boxArt?.[keys.width];
    const height = boxArt?.[keys.height];
    if (!(width > 0 && height > 0))
    {
        return null;
    }
    return clamp(
        width / height,
        1 / imageLimits.maxAspect,
        imageLimits.maxAspect,
    );
}

/**
 * The css of an image art: its background size as percent of the box and its position as the
 * focus in percent (background-position's own meaning: 0 at one edge, 100 at the other). Null when
 * the image's size is not known, so the caller draws it cover-fitted and centred.
 */
export function ImagePlacement(boxArt, boxAspect)
{
    const aspect = ArtAspect(boxArt);
    if (!aspect)
    {
        return null;
    }
    const fit = FitPlacement(aspect, boxAspect, boxArt[keys.zoom]);
    const focus = ClampFocus(boxArt[keys.focus]);
    const sizeX = fit.width * FULL;
    const sizeY = fit.height / boxAspect * FULL;
    // One factor for both axes, so the cap never squashes the art.
    const scale = shrinkToFit(Math.max(sizeX, sizeY), imageLimits.maxSizePercent);
    return {
        sizeX: sizeX * scale,
        sizeY: sizeY * scale,
        positionX: focus.x * FULL,
        positionY: focus.y * FULL,
    };
}

/**
 * The art after the pointer moved by delta pixels over a box of boxSize: the art follows the
 * pointer, so the focus moves the other way by the move over the overflow. Where the art does not
 * overflow on an axis there is nothing to move.
 */
export function MoveFocus(boxArt, delta, boxSize, cropAspect)
{
    const boxAspect = boxSize.height / boxSize.width;
    const fit = FitPlacement(ArtAspect(boxArt, cropAspect), boxAspect, boxArt[keys.zoom]);
    const focus = ClampFocus(boxArt[keys.focus]);
    const shift = (move, overflowInBoxWidths, size) => overflowInBoxWidths > 0
        ? move / (overflowInBoxWidths * size)
        : 0;
    return WithView(
        boxArt,
        {
            focus: {
                x: focus.x - shift(delta.x, fit.overflowX, boxSize.width),
                y: focus.y - shift(delta.y, fit.overflowY, boxSize.width),
            },
        },
    );
}

/**
 * Where a card face goes in a box so its art part lies as FitPlacement says. crop: the art part
 * of the face as fractions of the face (x, y, w, h). Returns percent of the box: the face's
 * width, and the left and top of the face.
 */
export function FacePlacement(crop, boxAspect, boxArt)
{
    const faceRatio = faceFraction.heightOverWidth;
    const fit = FitPlacement(crop.w / (crop.h * faceRatio), boxAspect, boxArt[keys.zoom]);
    const focus = ClampFocus(boxArt[keys.focus]);
    const faceWidth = fit.width / crop.w;
    const faceHeight = faceWidth * faceRatio;
    const left = -fit.overflowX * focus.x - crop.x * faceWidth;
    const top = -fit.overflowY * focus.y - crop.y * faceHeight;
    return {
        width: faceWidth * FULL,
        left: left * FULL,
        top: top / boxAspect * FULL,
    };
}

/** The record with its box art set; a null or unusable art leaves the field out. */
export function WithBoxArt(record, boxArt)
{
    const { [field]: removed, ...rest } = record;
    const clean = NormalizeBoxArt(boxArt);
    return clean
        ? {
            ...rest,
            [field]: clean,
        }
        : rest;
}

/**
 * Like WithBoxArt, but a cleared art stays as an explicit null, so an override of a built-in
 * record hides the built-in's default art instead of letting it show through.
 */
export function WithBoxArtOrCleared(record, boxArt)
{
    return {
        ...WithBoxArt(record, boxArt),
        [field]: NormalizeBoxArt(boxArt),
    };
}

/** The box art a record holds, cleaned, or null. */
export function BoxArtOf(record)
{
    return NormalizeBoxArt(record?.[field]);
}

/** True for the record kinds that can hold box art. */
export function HoldsBoxArt(kind)
{
    return Object.values(boxArtConfig.recordKinds).includes(kind);
}
