// The faces of the Card preview, kept by slot. A draw only changes what changed: a slot whose
// card is the same keeps its face and has it refitted; a card that changed gets a new face that
// replaces the old one only once its images are decoded, so nothing blinks.
import config from '../config/cardPreview.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    CurrentTextBox,
    FitIllustratedCards,
    FooterMarkSignature,
    gameBalance,
} from '../../../engineAdapter.js';
import { CardFaceStage } from '../../cardGalleryTiles.js';
import { ScoreCardEntry } from '../../cardModel.js';
import { state } from '../../studioState.js';
import { DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { El } from '../kit/el.js';

const { classes, text, structure, sizing } = config;
const slots = new Map();
let deferred = [];

function structureSettings()
{
    const skip = new Set(structure.skipKeys);
    return structure.settingsPaths.map((key) => JSON.stringify(
        gameBalance[key],
        (name, value) => (skip.has(name)
            ? undefined
            : value),
    ));
}

/** What a face is built from; the same signature means the same face. */
export function FaceSignature(card, extra = String())
{
    return JSON.stringify([
        card,
        ScoreCardEntry(card),
        state.artLayers,
        structureSettings(),
        CurrentTextBox(),
        FooterMarkSignature(),
        extra,
    ]);
}

function pause(milliseconds)
{
    return new Promise((done) => setTimeout(done, milliseconds));
}

/** Resolves once the images in a node are decoded, or after the decode timeout. */
export function StageDecoded(stage)
{
    const pictures = [...stage.querySelectorAll(DomTag.Image)];
    const done = Promise.all(pictures.map((picture) => picture.decode?.().catch(() => undefined)));
    return Promise.race([done, pause(sizing.decodeTimeoutMs)]);
}

function newEntry(spec)
{
    const slot = El(DomTag.Div, classes.slot);
    const title = El(DomTag.Div, classes.title);
    const face = El(DomTag.Div, classes.face);
    face.dataset[config.faceKeyDataset] = config.faceKeyPrefix + spec.card.id;
    slot.append(title, face);
    return {
        slot,
        title,
        face,
        remove: null,
        onRemove: null,
        signature: null,
        token: 0,
    };
}

function syncRemove(entry, spec)
{
    if (!spec.onRemove)
    {
        entry.remove?.remove();
        entry.remove = null;
        entry.onRemove = null;
        return;
    }
    entry.onRemove = spec.onRemove;
    if (entry.remove)
    {
        return;
    }
    entry.remove = El(DomTag.Button, classes.remove, StudioText(text.remove));
    entry.remove.type = InputType.button;
    entry.remove.addEventListener(DomEvent.Click, () => entry.onRemove());
    entry.slot.append(entry.remove);
}

function putStage(entry, stage, spec)
{
    entry.face.replaceChildren(stage);
    entry.face.toggleAttribute(config.frozenAttribute, Boolean(spec.frozen));
    entry.signature = spec.signature;
    if (entry.slot.isConnected)
    {
        spec.onFace?.(entry.face);
        return;
    }
    deferred.push(() => spec.onFace?.(entry.face));
}

// A first face is put in at once; a changed one waits for its images, and a later draw wins.
async function buildFace(entry, spec)
{
    const stage = CardFaceStage(spec.card);
    const token = ++entry.token;
    if (!entry.signature)
    {
        putStage(entry, stage, spec);
        return;
    }
    await StageDecoded(stage);
    if (token === entry.token)
    {
        putStage(entry, stage, spec);
    }
}

function syncEntry(entry, spec)
{
    if (entry.title.textContent !== spec.caption)
    {
        entry.title.textContent = spec.caption;
    }
    syncRemove(entry, spec);
    if (entry.signature === spec.signature)
    {
        entry.token += 1;
        return;
    }
    buildFace(entry, spec);
}

function entryFor(spec)
{
    if (!slots.has(spec.key))
    {
        slots.set(spec.key, newEntry(spec));
    }
    return slots.get(spec.key);
}

function dropGone(wanted)
{
    for (const [key, entry] of slots)
    {
        if (!wanted.has(key))
        {
            entry.token += 1;
            entry.slot.remove();
            slots.delete(key);
        }
    }
}

function placeInOrder(container, entries)
{
    entries.forEach((entry, index) =>
    {
        if (container.children[index] !== entry.slot)
        {
            container.insertBefore(entry.slot, container.children[index] ?? null);
        }
    });
}

/**
 * Brings the faces in `container` to the slots wanted. A spec is { key, card, caption, signature,
 * onRemove, onFace, frozen }; faces already there are reused, and `onFace` runs for each face put in.
 */
export function ReconcileFaces(container, specs)
{
    deferred = [];
    dropGone(new Set(specs.map((spec) => spec.key)));
    const entries = specs.map((spec) =>
    {
        const entry = entryFor(spec);
        syncEntry(entry, spec);
        return entry;
    });
    placeInOrder(container, entries);
    deferred.forEach((run) => run());
    deferred = [];
}

/** Refits the faces where they stand, after the rules changed; unchanged faces are skipped. */
export function RefitFaces(container)
{
    const cards = [...container.querySelectorAll(config.selectors.card)]
        .filter((card) => !card.closest(`[${config.frozenAttribute}]`));
    if (cards.length)
    {
        FitIllustratedCards(cards);
    }
}

/** Forgets every slot, as when the pane is rebuilt. */
export function ForgetFaces()
{
    slots.clear();
}
