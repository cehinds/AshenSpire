// Drag-and-drop Animation Timeline for Sprite Studio: proportional duration bar, editable ms per
// frame, Contact toggle, drag-to-reorder frames, drop gallery sprite or OS image file to replace
// or append frames, plus duplicate and remove controls.
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { UploadCharacterArt } from '../character/characterArtUpload.js';
import { ReadImageFileAsDataUrl } from '../character/characterUiHelpers.js';
import { MutateActorRig, PatchSpriteUi } from './spriteStudioStore.js';
import config from './spriteStudioConfig.json' with { type: 'json' };
import textKeys from './spriteStudioTextKeys.json' with { type: 'json' };
import { FramePlacement } from './spriteGameContent.js';
import { SpriteFrameQuery } from './spriteSourceSelection.js';

const {
    attributes,
    dragMime,
    classes,
    glyphs,
    limits,
    separators,
    strings,
} = config;
const { timeline: tKeys } = textKeys;
const ZERO = config.defaults.frameIndex;

function mutateGroup(actorId, groupId, selection, mutator)
{
    if (selection.isCurrent?.() === false)
    {
        return;
    }
    MutateActorRig(mutator, actorId, {
        materializeGroupId: groupId,
        classId: selection.classId || actorId,
    });
}

function frameThumbnail(frame, index, selection)
{
    const model = FramePlacement(SpriteFrameQuery(selection, frame, index));
    if (model?.preparedDefault)
    {
        const canvas = El(DomTag.Canvas, classes.frameImg);
        const image = model.image;
        if (image?.naturalWidth && image.naturalHeight)
        {
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            canvas.getContext(config.stage.twoD)?.drawImage(image, ZERO, ZERO);
        }
        return canvas;
    }
    const image = El(DomTag.Image, classes.frameImg);
    image.src = frame.file;
    image.alt = String(index + config.defaults.combatScale);
    return image;
}

function textOf(subKey, tokens)
{
    return StudioText([config.textPrefix, subKey].join(separators.dot), tokens);
}

function btn(label, className, onClick, title = strings.empty)
{
    const node = El(DomTag.Button, className, label);
    node.type = InputType.button;
    if (title)
    {
        node.title = title;
    }
    node.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick(event);
    });
    return node;
}

function parseDroppedSprite(dataTransfer)
{
    const raw = dataTransfer?.getData(dragMime.sprite);
    if (!raw)
    {
        return null;
    }
    try
    {
        return JSON.parse(raw);
    }
    catch
    {
        return null;
    }
}

async function resolveDroppedImage(dataTransfer, actorId, slot, isCurrent)
{
    const sprite = parseDroppedSprite(dataTransfer);
    if (sprite?.file)
    {
        return {
            file: sprite.file,
            label: sprite.label || sprite.file,
        };
    }
    const file = dataTransfer?.files?.[0];
    if (!file)
    {
        return null;
    }
    const dataUrl = await ReadImageFileAsDataUrl(file);
    if (isCurrent?.() === false)
    {
        return null;
    }
    const uploaded = await UploadCharacterArt({
        characterId: actorId,
        slot,
        fileName: file.name,
        dataUrl,
    });
    return {
        file: uploaded.uploaded
            ? uploaded.file
            : (uploaded.dataUrl || uploaded.file),
        label: file.name,
    };
}

function buildDurationBar(frames, activeIndex)
{
    const bar = El(DomTag.Div, classes.timelineBar);
    const total = frames.reduce((acc, f) => acc + (Number(f.durationMs) || limits.defaultFrameMs), 0) || 1;
    frames.forEach((frame, idx) =>
    {
        const ms = Number(frame.durationMs) || limits.defaultFrameMs;
        const seg = El(
            DomTag.Button,
            classes.timelineSeg,
            [ms, strings.msSuffix].join(strings.empty),
        );
        seg.type = InputType.button;
        seg.style.flexGrow = String(ms);
        seg.title = [idx + 1, Math.round((ms / total) * limits.maxFrameMs)].join(separators.colon);
        seg.classList.toggle(classes.active, idx === activeIndex);
        seg.classList.toggle(classes.frameContact, Boolean(frame.isContact));
        seg.addEventListener(DomEvent.Click, () => PatchSpriteUi({
            frameIndex: idx,
            playing: false,
        }));
        bar.append(seg);
    });
    return bar;
}

function wireFrameDragDrop(card, actorId, groupId, index, selection)
{
    card.draggable = true;
    card.addEventListener(DomEvent.DragStart, (event) =>
    {
        event.dataTransfer?.setData(dragMime.frameIndex, String(index));
    });
    card.addEventListener(DomEvent.DragOver, (event) =>
    {
        event.preventDefault();
        card.classList.add(classes.dropHover);
    });
    card.addEventListener(DomEvent.DragLeave, () => card.classList.remove(classes.dropHover));
    card.addEventListener(DomEvent.Drop, async (event) =>
    {
        event.preventDefault();
        if (selection.isCurrent?.() === false)
        {
            return;
        }
        card.classList.remove(classes.dropHover);
        const fromRaw = event.dataTransfer?.getData(dragMime.frameIndex);
        if (fromRaw !== strings.empty && fromRaw !== undefined)
        {
            const fromIndex = Number(fromRaw);
            if (Number.isInteger(fromIndex) && fromIndex !== index)
            {
                mutateGroup(actorId, groupId, selection, (rig) =>
                {
                    const list = rig.groups[groupId]?.frames;
                    if (!list || !list[fromIndex])
                    {
                        return;
                    }
                    const [moved] = list.splice(fromIndex, 1);
                    list.splice(index, 0, moved);
                });
                PatchSpriteUi({ frameIndex: index });
                WorkspaceToast(textOf(tKeys.reorderedToast), null);
            }
            return;
        }
        const dropped = await resolveDroppedImage(
            event.dataTransfer,
            actorId,
            [groupId, index].join(separators.underscore),
            selection.isCurrent,
        );
        if (selection.isCurrent?.() === false || !dropped?.file)
        {
            return;
        }
        mutateGroup(actorId, groupId, selection, (rig) =>
        {
            const target = rig.groups[groupId]?.frames?.[index];
            if (target)
            {
                target.file = dropped.file;
            }
        });
        WorkspaceToast(
            textOf(tKeys.replacedToast, {
                index: index + 1,
                label: dropped.label,
            }),
            null,
        );
    });
}

function buildFrameCard(actorId, groupId, frame, index, activeIndex, selection)
{
    const card = El(DomTag.Div, classes.frameCard);
    card.dataset[attributes.frameIndex] = String(index);
    card.classList.toggle(classes.active, index === activeIndex);
    card.classList.toggle(classes.frameContact, Boolean(frame.isContact));
    card.addEventListener(DomEvent.Click, () => PatchSpriteUi({
        frameIndex: index,
        playing: false,
    }));
    const img = frameThumbnail(frame, index, selection);
    const msInput = El(DomTag.Input, classes.input);
    msInput.type = InputType.number;
    msInput.min = String(limits.minFrameMs);
    msInput.max = String(limits.maxFrameMs);
    msInput.step = String(limits.frameStepMs);
    msInput.value = String(Number(frame.durationMs) || limits.defaultFrameMs);
    msInput.setAttribute(DomAttr.ariaLabel, textOf(tKeys.durationLabel));
    msInput.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    msInput.addEventListener(DomEvent.Change, () =>
    {
        const nextMs = Math.max(
            limits.minFrameMs,
            Math.min(limits.maxFrameMs, Number(msInput.value) || limits.defaultFrameMs),
        );
        mutateGroup(actorId, groupId, selection, (rig) =>
        {
            const target = rig.groups[groupId]?.frames?.[index];
            if (target)
            {
                target.durationMs = nextMs;
            }
        });
    });
    const tools = El(DomTag.Div, classes.frameTools);
    const contactBtn = btn(glyphs.contact, classes.iconBtn, () =>
    {
        mutateGroup(actorId, groupId, selection, (rig) =>
        {
            const target = rig.groups[groupId]?.frames?.[index];
            if (target)
            {
                target.isContact = !target.isContact;
            }
        });
    }, textOf(tKeys.contactTip));
    contactBtn.classList.toggle(classes.active, Boolean(frame.isContact));
    const dupBtn = btn(glyphs.copy, classes.iconBtn, () =>
    {
        mutateGroup(actorId, groupId, selection, (rig) =>
        {
            const list = rig.groups[groupId]?.frames;
            if (list?.[index])
            {
                list.splice(index + 1, 0, { ...list[index] });
            }
        });
    }, textOf(tKeys.duplicateTip));
    const rmBtn = btn(glyphs.remove, classes.iconBtn, () =>
    {
        mutateGroup(actorId, groupId, selection, (rig) =>
        {
            const list = rig.groups[groupId]?.frames;
            if (list && list.length > 1)
            {
                list.splice(index, 1);
            }
        });
    }, textOf(tKeys.removeTip));
    tools.append(contactBtn, dupBtn, rmBtn);
    card.append(img, msInput, tools);
    wireFrameDragDrop(card, actorId, groupId, index, selection);
    return card;
}

/** Builds the complete interactive Drag-and-Drop Timeline for the active animation group. */
export function BuildSpriteTimeline(actorId, groupId, group, activeIndex, selection = {})
{
    let disposed = false;
    const originalCurrent = selection.isCurrent;
    selection = { ...selection, isCurrent: () => !disposed && originalCurrent?.() !== false };
    const wrap = El(DomTag.Div, classes.timelineWrap);
    wrap.Dispose = () =>
    {
        disposed = true;
    };
    const head = El(DomTag.Div, classes.panelHead);
    head.append(El(DomTag.Span, classes.panelTitle, textOf(tKeys.title)));
    const frames = group?.frames ?? [];
    const strip = El(DomTag.Div, classes.timelineStrip);
    frames.forEach((frame, idx) =>
    {
        strip.append(
            buildFrameCard(actorId, groupId, frame, idx, activeIndex, {
                ...selection,
                groupId,
                group,
            }),
        );
    });
    const addZone = El(DomTag.Div, classes.frameDropZone, textOf(tKeys.dropAdd));
    addZone.addEventListener(DomEvent.DragOver, (event) =>
    {
        event.preventDefault();
        addZone.classList.add(classes.dropHover);
    });
    addZone.addEventListener(DomEvent.DragLeave, () => addZone.classList.remove(classes.dropHover));
    addZone.addEventListener(DomEvent.Drop, async (event) =>
    {
        event.preventDefault();
        if (!selection.isCurrent())
        {
            return;
        }
        addZone.classList.remove(classes.dropHover);
        const dropped = await resolveDroppedImage(
            event.dataTransfer,
            actorId,
            [groupId, frames.length].join(separators.underscore),
            selection.isCurrent,
        );
        if (!selection.isCurrent() || !dropped?.file)
        {
            return;
        }
        mutateGroup(actorId, groupId, selection, (rig) =>
        {
            rig.groups[groupId]?.frames?.push({
                file: dropped.file,
                durationMs: limits.defaultFrameMs,
                weight: 1,
                scale: 1,
                offsetX: 0,
                offsetY: 0,
                isContact: false,
            });
        });
        WorkspaceToast(textOf(tKeys.addedToast, { label: dropped.label }), null);
    });
    strip.append(addZone);
    wrap.append(head, buildDurationBar(frames, activeIndex), strip);
    return wrap;
}
