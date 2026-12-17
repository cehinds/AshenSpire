// Dropping an image file from the computer onto a deck or loadout tile makes it the box art.
// The image is shrunk and stored inside the record as a data url, so it saves, undoes and
// deploys with the record and needs no file of its own.
import boxArtConfig from './boxArt.json' with { type: 'json' };
import tileConfig from '../kit/tileActions.json' with { type: 'json' };
import dragConfig from '../tileDragDrop.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { Toast } from '../toast.js';
import { BoxArtFromImage, HoldsBoxArt } from './boxArtModel.js';
import {
    EncodeAttempts,
    FitSize,
    FitsStore,
    MaxFileMegabytes,
    RefuseDrop,
} from './boxArtImage.js';
import { SetBoxArt } from './boxArtActions.js';
import { BindControls } from '../kit/controlBinder.js';
import { DomTag } from '../kit/dom.js';

const { attributes } = tileConfig;
const { events } = dragConfig;
const { image: imageLimits, drop, textPath } = boxArtConfig;
const FILES_TYPE = 'Files';
const CONTEXT_TYPE = '2d';
const HOVER_CLASS = 'is-file-drop';

function say(key, tokens)
{
    return StudioText(`${textPath}.${key}`, tokens);
}

function targetTile(event)
{
    const tile = event.target.closest?.(attributes.kindSelector);
    const isTarget = tile
        && HoldsBoxArt(tile.dataset[attributes.kind])
        && !tile.dataset[attributes.mergeOnly];
    return isTarget
        ? tile
        : null;
}

function hasFiles(event)
{
    return Array.from(event.dataTransfer?.types ?? []).includes(FILES_TYPE);
}

function clearHover(doc)
{
    for (const node of doc.querySelectorAll(`.${HOVER_CLASS}`))
    {
        node.classList.remove(HOVER_CLASS);
    }
}

function refusalText(reason, file)
{
    const tokens = {
        file: file?.name ?? '',
        limit: MaxFileMegabytes(),
    };
    return say(`file.${reason}`, tokens);
}

function encodeAt(bitmap, attempt)
{
    const size = FitSize(bitmap.width, bitmap.height, attempt.edge);
    const canvas = document.createElement(DomTag.Canvas);
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext(CONTEXT_TYPE).drawImage(
        bitmap,
        0,
        0,
        size.width,
        size.height,
    );
    return canvas.toDataURL(imageLimits.outputType, attempt.quality);
}

// Smaller and blurrier attempts follow until one fits the record; null when none does.
async function shrink(file)
{
    const bitmap = await createImageBitmap(file);
    const size = {
        width: bitmap.width,
        height: bitmap.height,
    };
    let fitting = null;
    for (const attempt of EncodeAttempts())
    {
        const encoded = encodeAt(bitmap, attempt);
        if (FitsStore(encoded))
        {
            fitting = encoded;
            break;
        }
    }
    bitmap.close?.();
    return {
        dataUrl: fitting,
        size,
    };
}

async function applyFile(file, tile)
{
    let shrunk = null;
    try
    {
        shrunk = await shrink(file);
    }
    catch
    {
        Toast(refusalText('unreadable', file));
        return;
    }
    if (!FitsStore(shrunk.dataUrl))
    {
        Toast(refusalText('tooLarge', file));
        return;
    }
    SetBoxArt(
        {
            kind: tile.dataset[attributes.kind],
            id: tile.dataset[attributes.id],
        },
        BoxArtFromImage(shrunk.dataUrl, shrunk.size),
    );
}

function onDragOver(event)
{
    const tile = hasFiles(event) && targetTile(event);
    if (!tile)
    {
        return;
    }
    event.preventDefault();
    clearHover(tile.ownerDocument);
    tile.classList.add(HOVER_CLASS);
    tile.dataset[drop.attributes.artLabel] = StudioText(drop.textKeys.art);
}

function onDrop(event)
{
    const tile = hasFiles(event) && targetTile(event);
    if (!tile)
    {
        return;
    }
    event.preventDefault();
    clearHover(tile.ownerDocument);
    const files = Array.from(event.dataTransfer.files);
    const reason = RefuseDrop(files);
    if (reason)
    {
        Toast(refusalText(reason, files[0]));
        return;
    }
    applyFile(files[0], tile);
}

/** Lets an image file dropped on a deck or loadout tile become its box art. */
export function WireBoxArtFileDrop(doc = document)
{
    const actions = {
        dragOver: onDragOver,
        drop: onDrop,
        clearHover: () => clearHover(doc),
    };
    BindControls(
        boxArtConfig.fileDropBindings,
        actions,
        {
            ids: { events },
            targets: { doc },
        },
    );
}
