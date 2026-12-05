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
const HALF = 0.5;

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteOr(value, fallback)
{
    const number = Number(value);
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

/**
 * The focus held where the box stays covered at this zoom: at zoom 2 only the art's middle
 * half can sit at the middle of the box.
 */
export function ClampFocus(rawFocus, zoom)
{
    const reach = HALF / ClampZoom(zoom);
    const low = Math.max(focusLimits.min, reach);
    const high = Math.min(focusLimits.max, focusLimits.max - reach);
    const pick = (value) => clamp(
        finiteOr(value, focusLimits.default),
        low,
        high,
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
    return isStored
        ? {
            [keys.source]: sources.image,
            [keys.asset]: asset,
        }
        : null;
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
        [keys.focus]: ClampFocus(raw[keys.focus], zoom),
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

/** A clean box art made from a stored image, or null when it is not one. */
export function BoxArtFromImage(asset)
{
    return NormalizeBoxArt({
        [keys.source]: sources.image,
        [keys.asset]: asset,
    });
}

/** The same art with a new focus or zoom, held to the limits. */
export function WithView(boxArt, view = {})
{
    const zoom = ClampZoom(view.zoom ?? boxArt[keys.zoom]);
    return {
        ...boxArt,
        [keys.focus]: ClampFocus(view.focus ?? boxArt[keys.focus], zoom),
        [keys.zoom]: zoom,
    };
}

/**
 * The css placement of the art inside its box: scale about the top left, then a shift in
 * percent of the box, so the focus point is the middle of the box.
 */
export function CropPlacement(boxArt)
{
    const zoom = ClampZoom(boxArt?.[keys.zoom]);
    const focus = ClampFocus(boxArt?.[keys.focus], zoom);
    return {
        scale: zoom,
        shiftX: (HALF - focus.x * zoom) * FULL,
        shiftY: (HALF - focus.y * zoom) * FULL,
    };
}

/**
 * The art after the pointer moved by delta pixels over a box of boxSize: the art follows the
 * pointer, so the focus moves the other way by the move over the enlarged box.
 */
export function MoveFocus(boxArt, delta, boxSize)
{
    const zoom = ClampZoom(boxArt[keys.zoom]);
    const focus = ClampFocus(boxArt[keys.focus], zoom);
    const shift = (move, size) => size
        ? move / (size * zoom)
        : 0;
    return WithView(
        boxArt,
        {
            focus: {
                x: focus.x - shift(delta.x, boxSize.width),
                y: focus.y - shift(delta.y, boxSize.height),
            },
        },
    );
}

/**
 * Where a card face goes in a box so its cropped art covers it. crop: the art part of the face
 * as fractions of the face (x, y, w, h). boxAspect: box height over box width. Returns percent of
 * the box: the face's width, and the left and top that put the crop's middle at the box's.
 */
export function FacePlacement(crop, boxAspect)
{
    const cropHeightInWidths = crop.h * faceFraction.heightOverWidth;
    const widthInBoxes = Math.max(1 / crop.w, boxAspect / cropHeightInWidths);
    const middleX = crop.x + crop.w * HALF;
    const middleY = crop.y + crop.h * HALF;
    const faceHeightInBoxHeights = widthInBoxes * faceFraction.heightOverWidth / boxAspect;
    return {
        width: widthInBoxes * FULL,
        left: (HALF - middleX * widthInBoxes) * FULL,
        top: (HALF - middleY * faceHeightInBoxHeights) * FULL,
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
