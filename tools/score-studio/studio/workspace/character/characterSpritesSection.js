// Section 7 of the Character Inspector: Action/Trigger animations with Play/Pause, scrub/step,
// frame strip (timing weight & contact frame), Stance sprites, Reaction sprites, and Defeated art.
import config from './characterConfig.json' with { type: 'json' };
import spriteMap from './characterSpriteMap.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { PatchCharacter } from './characterModel.js';
import { UploadCharacterArt } from './characterArtUpload.js';
import { CreateAnimationCanvasStage } from './characterCanvasStage.js';
import { ResolveCharacterSprites } from './characterSprites.js';
import { OpenCodeLocation } from './characterCodeNav.js';
import { OpenSpriteStudioForActor } from '../sprites/spriteStudioPane.js';
import {
    ActionButton,
    BindImageDropzone,
    OpenSpriteViewerModal,
    SectionCard,
    TextOf,
    UploadCharacterArtAsset,
} from './characterUiHelpers.js';

const {
    numbers: ciNums,
    flags: ciFlags,
    attributes,
    classes,
    glyphs,
    playbackPaces,
    defaults,
    separators,
    strings,
} = config;
const { sourceKinds } = spriteMap;
const { sprites: spKeys, sections: secKeys } = textKeys;
const activeTriggerByCharacter = new Map();
let activePlaybackSpeed = ciNums.one;
let activeTimer = null;
let playbackPace = defaults.playbackPace;
let showAnchorOverlay = ciFlags.no;

function updateTriggerFrames(character, trigger, mutator)
{
    PatchCharacter(character.id, (d) =>
    {
        d.sprites.animations ??= {};
        const nextFrames = (trigger.frames ?? []).map((item) => ({ ...item }));
        mutator(nextFrames);
        d.sprites.animations[trigger.key] = {
            ...(d.sprites.animations[trigger.key] ?? {}),
            frames: nextFrames,
        };
    });
}

function stopPlaybackTimer()
{
    if (activeTimer !== null)
    {
        clearInterval(activeTimer);
        activeTimer = null;
    }
}

function sourceBadgeNode(sourceKind)
{
    const key = sourceKind === sourceKinds.override
        ? spKeys.overrideBadge
        : (sourceKind === sourceKinds.inherited
            ? spKeys.inheritedBadge
            : spKeys.missingSprite);
    const badge = El(DomTag.Span, classes.sourceBadge, TextOf(key));
    badge.classList.toggle(classes.sourceInherited, sourceKind === sourceKinds.inherited);
    badge.classList.toggle(classes.sourceOverride, sourceKind === sourceKinds.override);
    return badge;
}

function spriteSrcOf(frame)
{
    return frame?.dataUrl || frame?.file || strings.empty;
}

function buildTimingInputs(character, trigger)
{
    const row = El(DomTag.Div, classes.fieldGrid);
    const makeNum = (labelText, value, onChange) =>
    {
        const wrap = El(DomTag.Div, classes.field);
        const input = El(DomTag.Input, classes.input);
        input.type = InputType.number;
        input.step = String(defaults.timingStep);
        input.min = String(defaults.timingMin);
        input.max = String(defaults.timingMax);
        input.value = String(value);
        input.setAttribute(DomAttr.ariaLabel, labelText);
        input.addEventListener(DomEvent.Change, () =>
        {
            onChange(Number(input.value) || defaults.tempo);
        });
        wrap.append(El(DomTag.Label, classes.fieldLabel, labelText), input);
        return wrap;
    };
    row.append(
        makeNum(
            TextOf(spKeys.tempo),
            trigger.tempo,
            (val) => PatchCharacter(character.id, (d) =>
            {
                d.sprites.animations ??= {};
                d.sprites.animations[trigger.key] = {
                    ...(d.sprites.animations[trigger.key] ?? {}),
                    tempo: val,
                };
            }),
        ),
        makeNum(
            TextOf(spKeys.reach),
            trigger.reach,
            (val) => PatchCharacter(character.id, (d) =>
            {
                d.sprites.animations ??= {};
                d.sprites.animations[trigger.key] = {
                    ...(d.sprites.animations[trigger.key] ?? {}),
                    reach: val,
                };
            }),
        ),
    );
    return row;
}

function buildFrameStrip(
    character,
    trigger,
    activeIndex,
    onPickIndex,
)
{
    const strip = El(DomTag.Div, classes.spriteStrip);
    const frames = trigger.frames ?? [];
    frames.forEach((frame, index) =>
    {
        const card = El(DomTag.Div, classes.frameCard);
        card.classList.toggle(classes.frameActive, index === activeIndex);
        card.classList.toggle(classes.frameContact, Boolean(frame.isContact));
        const img = El(DomTag.Image, classes.frameImg);
        img.src = spriteSrcOf(frame);
        img.alt = String(index + ciNums.one);
        const fallback = El(DomTag.Span, classes.muted, String(index + ciNums.one));
        fallback.hidden = ciFlags.yes;
        img.addEventListener(DomEvent.Error, () =>
        {
            img.hidden = ciFlags.yes;
            fallback.hidden = ciFlags.no;
        });
        const meta = El(DomTag.Div, classes.frameMeta);
        const weightInput = El(DomTag.Input, classes.frameWeight);
        weightInput.type = InputType.number;
        weightInput.min = String(defaults.frameWeightMin);
        weightInput.max = String(defaults.frameWeightMax);
        weightInput.step = String(defaults.frameWeightStep);
        weightInput.title = TextOf(spKeys.frameWeightTip);
        weightInput.value = String(frame.weight ?? defaults.frameWeightMin);
        weightInput.addEventListener(DomEvent.Click, (e) => e.stopPropagation());
        weightInput.addEventListener(DomEvent.Change, (e) =>
        {
            e.stopPropagation();
            const nextWeight = Math.max(
                defaults.frameWeightMin,
                Math.round(Number(weightInput.value) || defaults.frameWeightMin),
            );
            updateTriggerFrames(character, trigger, (list) =>
            {
                if (list[index])
                {
                    list[index].weight = nextWeight;
                }
            });
        });
        meta.append(weightInput);
        if (frame.isContact)
        {
            meta.append(El(DomTag.Span, classes.slotBadge, TextOf(spKeys.contactBadge)));
        }
        const tools = El(DomTag.Div, classes.frameTools);
        tools.append(
            ActionButton(
                frame.isContact ? glyphs.starFilled : glyphs.starEmpty,
                classes.ctlBtn,
                () =>
                {
                    updateTriggerFrames(character, trigger, (list) =>
                    {
                        list.forEach((item, i) =>
                        {
                            item.isContact = i === index;
                        });
                    });
                },
                TextOf(spKeys.setContactTip),
            ),
            ActionButton(glyphs.arrowLeft, classes.ctlBtn, () =>
            {
                if (index <= ciNums.zero)
                {
                    return;
                }
                updateTriggerFrames(character, trigger, (list) =>
                {
                    const [moved] = list.splice(index, ciNums.one);
                    list.splice(index - ciNums.one, ciNums.zero, moved);
                });
            }, TextOf(spKeys.moveFrameLeftTip)),
            ActionButton(glyphs.arrowRight, classes.ctlBtn, () =>
            {
                if (index >= frames.length - ciNums.one)
                {
                    return;
                }
                updateTriggerFrames(character, trigger, (list) =>
                {
                    const [moved] = list.splice(index, ciNums.one);
                    list.splice(index + ciNums.one, ciNums.zero, moved);
                });
            }, TextOf(spKeys.moveFrameRightTip)),
            ActionButton(glyphs.remove, classes.ctlBtn, () =>
            {
                updateTriggerFrames(character, trigger, (list) =>
                {
                    list.splice(index, ciNums.one);
                });
            }, TextOf(spKeys.removeFrameTip)),
        );
        card.append(
            img,
            fallback,
            meta,
            tools,
        );
        card.addEventListener(DomEvent.Click, () => onPickIndex(index));
        BindImageDropzone(card, async ({ dataUrl, name }) =>
        {
            const uploaded = await UploadCharacterArt({
                characterId: character.id,
                slot: trigger.key,
                fileName: name,
                dataUrl,
            });
            updateTriggerFrames(character, trigger, (list) =>
            {
                list[index] = {
                    ...list[index],
                    file: uploaded.file || list[index].file,
                    dataUrl: uploaded.dataUrl,
                };
            });
            WorkspaceToast(TextOf(spKeys.spriteAssigned, { label: trigger.key }), null);
        });
        strip.append(card);
    });
    return strip;
}

function buildSpeedButtons(onSpeedChanged)
{
    const group = El(DomTag.Div, classes.speedGroup);
    for (const speed of config.playbackSpeeds)
    {
        const btn = ActionButton(
            TextOf(spKeys.speedLabel, { speed }),
            classes.segBtn,
            () =>
            {
                activePlaybackSpeed = speed;
                [...group.children].forEach((child, idx) =>
                {
                    child.classList.toggle(classes.segActive, config.playbackSpeeds[idx] === speed);
                });
                onSpeedChanged();
            },
        );
        btn.classList.toggle(classes.segActive, activePlaybackSpeed === speed);
        group.append(btn);
    }
    return group;
}

function buildAnimationPlayer(character, trigger)
{
    const stage = El(DomTag.Div, classes.spriteStage);
    stage.dataset[attributes.triggerData] = trigger.key;
    const frames = trigger.frames ?? [];
    let frameIndex = ciNums.zero;
    let playing = ciFlags.no;
    const previewWrap = El(DomTag.Div, classes.spritePreviewWrap);
    const canvasStage = CreateAnimationCanvasStage();
    const overlay = El(DomTag.Div, classes.anchorOverlay);
    const hLine = El(DomTag.Div, classes.anchorLineH);
    hLine.style.top = defaults.anchorMidPct;
    const vLine = El(DomTag.Div, classes.anchorLineV);
    const footLine = El(DomTag.Div, classes.anchorFoot);
    const footPx = Number(character.presentation?.footAnchor) || defaults.footAnchor;
    const scaleVal = Number(character.presentation?.spriteScale) || defaults.spriteScale;
    const footBottomPx = Math.max(
        defaults.anchorFootMinPx,
        Math.min(defaults.anchorFootMaxPx, defaults.anchorFootBasePx + footPx),
    );
    footLine.style.bottom = `${footBottomPx}px`;
    const anchorBadge = El(
        DomTag.Span,
        classes.anchorBadge,
        TextOf(spKeys.anchorBadge, { scale: scaleVal, foot: footPx }),
    );
    overlay.append(
        hLine,
        vLine,
        footLine,
        anchorBadge,
    );
    overlay.hidden = !showAnchorOverlay;
    previewWrap.append(canvasStage.canvas, overlay);
    const readout = El(DomTag.Span, classes.muted, strings.empty);
    const scrubber = El(DomTag.Input, classes.input);
    scrubber.type = InputType.range;
    scrubber.min = strings.zeroText;
    scrubber.max = String(Math.max(ciNums.zero, frames.length - ciNums.one));
    const stripHost = El(DomTag.Div, strings.empty);
    const syncFrame = () =>
    {
        const frame = frames[frameIndex];
        const src = spriteSrcOf(frame);
        const label = TextOf(spKeys.frameReadout, {
            current: frames.length ? frameIndex + ciNums.one : ciNums.zero,
            total: frames.length,
        });
        canvasStage.render({
            src,
            frameIndex,
            totalFrames: frames.length,
            travel: frame?.travel || ciNums.zero,
            isContact: Boolean(frame?.isContact),
            scale: character.presentation?.spriteScale || defaults.spriteScale,
            footAnchor: character.presentation?.footAnchor || defaults.footAnchor,
            facingLeft: character.presentation?.artFaces === config.facings[ciNums.zero],
            fallbackLabel: frame?.isContact
                ? [label, TextOf(spKeys.contactBadge)].join(separators.space)
                : label,
        });
        scrubber.value = String(frameIndex);
        readout.textContent = label;
        stripHost.replaceChildren(buildFrameStrip(
            character,
            trigger,
            frameIndex,
            (idx) =>
            {
                frameIndex = idx;
                syncFrame();
            },
        ));
    };
    const startLoop = () =>
    {
        stopPlaybackTimer();
        const effectiveTempo = Math.max(defaults.tempo, trigger.tempo);
        const interval = Math.max(
            defaults.frameMs / config.playbackSpeeds[config.playbackSpeeds.length - ciNums.one],
            Math.round(trigger.frameMs / effectiveTempo / activePlaybackSpeed),
        );
        activeTimer = setInterval(() =>
        {
            if (!stage.isConnected)
            {
                stopPlaybackTimer();
                return;
            }
            frameIndex = (frameIndex + ciNums.one) % frames.length;
            syncFrame();
        }, interval);
    };
    const playBtn = ActionButton(TextOf(spKeys.play), classes.ctlBtn, () =>
    {
        if (playing)
        {
            stopPlaybackTimer();
            playing = ciFlags.no;
            playBtn.textContent = TextOf(spKeys.play);
            return;
        }
        if (frames.length <= ciNums.one)
        {
            return;
        }
        playing = ciFlags.yes;
        playBtn.textContent = TextOf(spKeys.pause);
        startLoop();
    });
    const prevBtn = ActionButton(glyphs.prev, classes.ctlBtn, () =>
    {
        if (!frames.length)
        {
            return;
        }
        frameIndex = (frameIndex - ciNums.one + frames.length) % frames.length;
        syncFrame();
    }, TextOf(spKeys.prevFrame));
    const nextBtn = ActionButton(glyphs.next, classes.ctlBtn, () =>
    {
        if (!frames.length)
        {
            return;
        }
        frameIndex = (frameIndex + ciNums.one) % frames.length;
        syncFrame();
    }, TextOf(spKeys.nextFrame));
    scrubber.addEventListener(DomEvent.Input, () =>
    {
        frameIndex = Number(scrubber.value) || ciNums.zero;
        syncFrame();
    });
    const openSpriteBtn = ActionButton(TextOf(spKeys.openSprite), classes.ctlBtn, () =>
    {
        const frame = frames[frameIndex];
        OpenSpriteViewerModal({
            label: TextOf([spKeys.triggersPrefix, trigger.key].join(separators.dot)),
            src: spriteSrcOf(frame),
            file: frame?.file || strings.empty,
            sourceLabel: trigger.sourceLabel,
        });
    });
    const openCodeBtn = ActionButton(
        TextOf(spKeys.openCode),
        classes.ctlBtn,
        () => OpenCodeLocation(trigger.codeRef, character.id),
    );
    const paceSelect = El(DomTag.Select, classes.select);
    paceSelect.style.width = strings.autoWidth;
    paceSelect.setAttribute(DomAttr.ariaLabel, TextOf(spKeys.playbackPaceLabel));
    for (const preset of playbackPaces)
    {
        const opt = El(DomTag.Option, strings.empty, preset.label);
        opt.value = String(preset.mult);
        opt.selected = preset.mult === playbackPace;
        paceSelect.append(opt);
    }
    paceSelect.addEventListener(DomEvent.Change, () =>
    {
        playbackPace = Number(paceSelect.value) || defaults.playbackPace;
    });
    const anchorBtn = ActionButton(
        TextOf(spKeys.anchorToggle),
        classes.ctlBtn,
        () =>
        {
            showAnchorOverlay = !showAnchorOverlay;
            overlay.hidden = !showAnchorOverlay;
            anchorBtn.classList.toggle(classes.segActive, showAnchorOverlay);
        },
        TextOf(spKeys.anchorToggleTip),
    );
    anchorBtn.classList.toggle(classes.segActive, showAnchorOverlay);
    const addFrameBtn = ActionButton(TextOf(spKeys.addFrame), classes.ctlBtn, () =>
    {
        updateTriggerFrames(character, trigger, (list) =>
        {
            const last = list[list.length - ciNums.one];
            list.push({
                file: last?.file || strings.empty,
                dataUrl: last?.dataUrl || strings.empty,
                weight: defaults.frameWeightMin,
                isContact: list.length === ciNums.zero,
            });
        });
    }, TextOf(spKeys.addFrameTip));
    const transport = El(DomTag.Div, classes.transportBar);
    transport.append(
        prevBtn,
        playBtn,
        nextBtn,
        buildSpeedButtons(() =>
        {
            if (playing)
            {
                startLoop();
            }
        }),
        scrubber,
        readout,
    );
    const spriteMetaBar = El(DomTag.Div, classes.spriteMetaBar);
    spriteMetaBar.append(
        sourceBadgeNode(trigger.sourceKind),
        anchorBtn,
        addFrameBtn,
        openSpriteBtn,
        openCodeBtn,
    );
    if (trigger.sourceKind === sourceKinds.override)
    {
        spriteMetaBar.append(ActionButton(glyphs.reset, classes.ctlBtn, () =>
        {
            PatchCharacter(character.id, (d) =>
            {
                if (d.sprites?.animations)
                {
                    delete d.sprites.animations[trigger.key];
                }
            });
            WorkspaceToast(TextOf(spKeys.spriteReset, { label: trigger.key }), null);
        }, TextOf(spKeys.resetOverride)));
    }
    const controls = El(DomTag.Div, classes.spriteBars);
    controls.append(transport, spriteMetaBar);
    BindImageDropzone(previewWrap, async ({ dataUrl, name }) =>
    {
        const uploaded = await UploadCharacterArt({
            characterId: character.id,
            slot: trigger.key,
            fileName: name,
            dataUrl,
        });
        PatchCharacter(character.id, (d) =>
        {
            d.sprites.animations ??= {};
            const base = frames.length ? frames.map((item) => ({ ...item })) : [];
            if (base.length)
            {
                base[frameIndex] = {
                    ...base[frameIndex],
                    file: uploaded.file || base[frameIndex].file,
                    dataUrl: uploaded.dataUrl,
                };
            }
            else
            {
                base.push({
                    file: uploaded.file,
                    dataUrl: uploaded.dataUrl,
                    weight: ciNums.one,
                    isContact: ciFlags.yes,
                });
            }
            d.sprites.animations[trigger.key] = {
                ...(d.sprites.animations[trigger.key] ?? {}),
                frames: base,
            };
        });
        WorkspaceToast(TextOf(spKeys.spriteAssigned, { label: trigger.key }), null);
    });
    syncFrame();
    stage.append(
        previewWrap,
        controls,
        stripHost,
        buildTimingInputs(character, trigger),
    );
    return stage;
}

function buildTriggersBlock(character, resolvedTriggers)
{
    const wrap = El(DomTag.Div, classes.statGroup);
    wrap.append(El(DomTag.Div, classes.fieldLabel, TextOf(spKeys.triggersTitle)));
    const tabs = El(DomTag.Div, classes.spriteTabs);
    const playerHost = El(DomTag.Div, strings.empty);
    let currentKey = activeTriggerByCharacter.get(character.id)
        || resolvedTriggers[ciNums.zero]?.key;
    const renderTrigger = () =>
    {
        stopPlaybackTimer();
        const found = resolvedTriggers.find((item) => item.key === currentKey)
            ?? resolvedTriggers[ciNums.zero];
        if (!found)
        {
            return;
        }
        [...tabs.children].forEach((btn) =>
        {
            const isSelected = btn.dataset[attributes.triggerData] === found.key;
            btn.classList.toggle(classes.segActive, isSelected);
        });
        playerHost.replaceChildren(buildAnimationPlayer(character, found));
    };
    for (const trig of resolvedTriggers)
    {
        const label = TextOf([spKeys.triggersPrefix, trig.key].join(separators.dot));
        const tab = ActionButton(label, classes.spriteTab, () =>
        {
            currentKey = trig.key;
            activeTriggerByCharacter.set(character.id, trig.key);
            renderTrigger();
        });
        tab.dataset[attributes.triggerData] = trig.key;
        tabs.append(tab);
    }
    renderTrigger();
    wrap.append(tabs, playerHost);
    return wrap;
}

function buildSpriteTile({
    label,
    dataAttr,
    dataVal,
    entry,
    characterId,
    onAssign,
    onReset,
})
{
    const tile = El(DomTag.Div, classes.spriteTile);
    tile.dataset[dataAttr] = dataVal;
    const head = El(DomTag.Div, classes.spriteTileHead);
    head.append(El(DomTag.Span, classes.slotName, label), sourceBadgeNode(entry.sourceKind));
    const src = spriteSrcOf(entry);
    const box = El(DomTag.Div, classes.spriteTileImg);
    const missing = El(DomTag.Span, classes.portraitMissing, TextOf(spKeys.dropSprite));
    if (src)
    {
        const img = El(DomTag.Image, strings.empty);
        img.src = src;
        img.alt = label;
        img.addEventListener(DomEvent.Error, () =>
        {
            img.hidden = ciFlags.yes;
            missing.hidden = ciFlags.no;
        });
        missing.hidden = ciFlags.yes;
        box.append(img);
    }
    box.append(missing);
    BindImageDropzone(box, onAssign);
    const actions = El(DomTag.Div, classes.spriteTileActions);
    actions.append(
        ActionButton(
            glyphs.art,
            classes.iconBtn,
            () => OpenSpriteViewerModal({
                label,
                src,
                file: entry.file,
                sourceLabel: entry.sourceKind,
            }),
            TextOf(spKeys.openSprite),
        ),
        ActionButton(
            glyphs.code,
            classes.iconBtn,
            () => OpenCodeLocation(entry.codeRef, characterId),
            TextOf(spKeys.openCode),
        ),
    );
    if (entry.sourceKind === sourceKinds.override && onReset)
    {
        actions.append(
            ActionButton(
                glyphs.reset,
                classes.iconBtn,
                onReset,
                TextOf(spKeys.resetOverride),
            ),
        );
    }
    tile.append(head, box, actions);
    return tile;
}

function buildSpriteGridBlock(
    character,
    titleKey,
    prefixKey,
    entries,
    dataAttr,
    bucketKey,
)
{
    const wrap = El(DomTag.Div, classes.statGroup);
    wrap.append(El(DomTag.Div, classes.fieldLabel, TextOf(titleKey)));
    const grid = El(DomTag.Div, classes.spriteGrid);
    for (const entry of entries)
    {
        const label = TextOf([prefixKey, entry.key].join(separators.dot));
        grid.append(buildSpriteTile({
            label,
            dataAttr,
            dataVal: entry.key,
            entry,
            characterId: character.id,
            onAssign: async ({ dataUrl, name }) =>
            {
                const uploaded = await UploadCharacterArt({
                    characterId: character.id,
                    slot: [bucketKey, entry.key].join(separators.underscore),
                    fileName: name,
                    dataUrl,
                });
                PatchCharacter(character.id, (d) =>
                {
                    d.sprites[bucketKey] ??= {};
                    d.sprites[bucketKey][entry.key] = {
                        file: uploaded.file,
                        dataUrl: uploaded.dataUrl,
                    };
                });
                WorkspaceToast(TextOf(spKeys.spriteAssigned, { label }), null);
            },
            onReset: () =>
            {
                PatchCharacter(character.id, (d) =>
                {
                    if (d.sprites?.[bucketKey])
                    {
                        delete d.sprites[bucketKey][entry.key];
                    }
                });
                WorkspaceToast(TextOf(spKeys.spriteReset, { label }), null);
            },
        }));
    }
    wrap.append(grid);
    return wrap;
}

function buildDefeatedBlock(character, defeated)
{
    const wrap = El(DomTag.Div, classes.statGroup);
    wrap.append(El(DomTag.Div, classes.fieldLabel, TextOf(spKeys.defeatedTitle)));
    const label = TextOf(spKeys.defeatedTitle);
    const tile = buildSpriteTile({
        label,
        dataAttr: attributes.reactionData,
        dataVal: spKeys.defeatedTitle,
        entry: defeated,
        characterId: character.id,
        onAssign: async ({ dataUrl, name }) =>
        {
            const uploaded = await UploadCharacterArt({
                characterId: character.id,
                slot: spKeys.defeatedTitle,
                fileName: name,
                dataUrl,
            });
            PatchCharacter(character.id, (d) =>
            {
                d.sprites.defeated = {
                    ...(d.sprites.defeated ?? {}),
                    file: uploaded.file,
                    dataUrl: uploaded.dataUrl,
                };
            });
            WorkspaceToast(TextOf(spKeys.spriteAssigned, { label }), null);
        },
        onReset: () =>
        {
            PatchCharacter(character.id, (d) =>
            {
                if (d.sprites)
                {
                    delete d.sprites.defeated;
                }
            });
            WorkspaceToast(TextOf(spKeys.spriteReset, { label }), null);
        },
    });
    const nums = El(DomTag.Div, classes.fieldGrid);
    const makeNum = (labelKey, value, apply) =>
    {
        const field = El(DomTag.Div, classes.field);
        const input = El(DomTag.Input, classes.input);
        input.type = InputType.number;
        input.value = String(value);
        input.setAttribute(DomAttr.ariaLabel, TextOf(labelKey));
        input.addEventListener(DomEvent.Change, () => PatchCharacter(character.id, (d) =>
        {
            d.sprites.defeated = {
                ...(d.sprites.defeated ?? {}),
                ...apply(Number(input.value) || ciNums.zero),
            };
        }));
        field.append(El(DomTag.Label, classes.fieldLabel, TextOf(labelKey)), input);
        return field;
    };
    nums.append(
        makeNum(spKeys.defeatedScale, defeated.scale, (scale) => ({ scale })),
        makeNum(spKeys.defeatedAnchorX, defeated.anchorX, (anchorX) => ({ anchorX })),
        makeNum(spKeys.defeatedAnchorY, defeated.anchorY, (anchorY) => ({ anchorY })),
    );
    wrap.append(tile, nums);
    return wrap;
}

/** Builds Section 7 (Animations, Stances, Reactions & Defeated Art) for the Character Inspector. */
export function BuildSpritesSection(character)
{
    const resolved = ResolveCharacterSprites(character);
    const meta = resolved.binding?.setId || character.classId || character.kind;
    const actorKey = character.enemy
        ? character.id
        : (character.classId || character.id);
    return SectionCard(
        secKeys.sprites,
        TextOf(secKeys.sprites),
        meta,
        [
        ActionButton(
            TextOf(spKeys.openSpriteStudio),
            classes.primaryBtn,
            () => OpenSpriteStudioForActor(actorKey),
        ),
        buildTriggersBlock(character, resolved.triggers),
        buildSpriteGridBlock(
            character,
            spKeys.stancesTitle,
            spKeys.stancesPrefix,
            resolved.stances,
            attributes.stanceData,
            spriteMap.spriteBuckets.stances,
        ),
        buildSpriteGridBlock(
            character,
            spKeys.reactionsTitle,
            spKeys.reactionsPrefix,
            resolved.reactions,
            attributes.reactionData,
            spriteMap.spriteBuckets.reactions,
        ),
        buildDefeatedBlock(character, resolved.defeated),
    ]);
}
