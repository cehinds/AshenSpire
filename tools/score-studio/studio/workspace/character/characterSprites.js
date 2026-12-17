// Resolves a character's portrait, action/trigger animations, stance sprites, reaction sprites,
// and defeated art from game configs (equipmentAnimations, actionAnimations, defeatedArt,
// selectedWeaponSequences, alternativeCardAnimations, enemyExpansion) plus character overrides.
import equipmentAnimations from '../../../../../content/config/ui/presentation/equipmentAnimations.json' with { type: 'json' };
import actionAnimations from '../../../../../content/config/ui/presentation/actionAnimations.json' with { type: 'json' };
import enemyStateArt from '../../../../../games/ashenspire/content/enemyStateArt.json' with { type: 'json' };
import defeatedArt from '../../../../../games/ashenspire/content/defeatedArt.json' with { type: 'json' };
import paintedOutfits from '../../../../../games/ashenspire/content/paintedOutfits.json' with { type: 'json' };
import { selectedWeaponSequence } from '../../../../../src/model/selectedWeaponSequences.js';
import { alternativeCardAnimations } from '../../../../../src/content/alternativeCardAnimations.js';
import { alternativeSelectedStances } from '../../../../../src/content/alternativeSelectedStances.js';
import { playerHurtFrames } from '../../../../../src/content/playerHurtFrames.js';
import editor from '../../../contentEditor/contentEditor.json' with { type: 'json' };
import { GameRootOf } from '../../../contentEditor/contentConfig.js';
import { conceptEnemyIds, enemyExpansion } from '../../../../../src/content/enemyExpansion.js';
import { enemyStanceSprites } from '../../../../../src/content/enemyStanceSprites.js';
import { FillTemplate } from '../../../../../src/model/textTemplate.js';
import boxArtConfig from '../../boxArt/boxArt.json' with { type: 'json' };
import config from './characterConfig.json' with { type: 'json' };
import spriteMap from './characterSpriteMap.json' with { type: 'json' };

const {
    codeFiles,
    assetPatterns,
    defaults,
    strings,
    triggers,
    stances,
    reactions,
} = config;
const {
    sourceKinds,
    anchors,
    numbers,
    stanceIds,
    reactionIds,
} = spriteMap;

function weaponGroupOf(weaponId)
{
    if (!weaponId)
    {
        return strings.empty;
    }
    for (const [groupId, weaponIds] of Object.entries(equipmentAnimations.weaponGroups ?? {}))
    {
        if (Array.isArray(weaponIds) && weaponIds.includes(weaponId))
        {
            return groupId;
        }
    }
    return strings.empty;
}

function findEquipmentBinding(hydrated)
{
    const classId = hydrated?.classId;
    if (!classId)
    {
        return null;
    }
    const armourId = hydrated.loadout?.armor || strings.defaultArmourId;
    const rightGroup = weaponGroupOf(hydrated.loadout?.mainHand);
    const bindings = equipmentAnimations.bindings ?? [];
    const exact = bindings.find(
        (binding) => binding.classId === classId
            && binding.armourId === armourId
            && (!rightGroup || binding.rightGroup === rightGroup),
    );
    return exact ?? bindings.find((binding) => binding.classId === classId) ?? null;
}

function frameEntry(
    file,
    weight,
    isContact,
    dataUrl = strings.empty,
    travel = 0,
)
{
    return {
        file: file ?? strings.empty,
        dataUrl: dataUrl ?? strings.empty,
        weight: Number(weight) || numbers.defaultWeight,
        isContact: Boolean(isContact),
        travel: Number(travel) || 0,
    };
}

function pilotFramesFor(triggerKey)
{
    const seqKey = spriteMap.pilotTriggers[triggerKey];
    const seq = seqKey
        ? selectedWeaponSequence(seqKey)
        : null;
    const profile = alternativeSelectedStances.weaponProfiles?.[spriteMap.pilotProfileId];
    if (!seq || !profile?.frames)
    {
        return null;
    }
    const readyPath = alternativeCardAnimations.classes?.[profile.classId]?.frames?.ready?.path;
    const frames = seq.poses.map((pose, index) =>
    {
        const clean = pose.startsWith(spriteMap.pilotPrefix)
            ? pose.slice(spriteMap.pilotPrefix.length)
            : pose;
        const path = clean === spriteMap.pilotOriginPose
            ? (readyPath ?? strings.empty)
            : (profile.frames[clean]?.path ?? strings.empty);
        return frameEntry(path, seq.durations?.[index], index === seq.impact);
    }).filter((item) => Boolean(item.file));
    return frames.length
        ? frames
        : null;
}

function playerAltTriggerFrames(classId, triggerKey)
{
    const classAnim = alternativeCardAnimations.classes?.[classId];
    const seq = classAnim?.sequences?.[spriteMap.playerAltTriggers[triggerKey]];
    if (!seq)
    {
        return null;
    }
    return seq.poses.map((pose, index) => frameEntry(
        classAnim.frames?.[pose]?.path ?? strings.empty,
        seq.durations?.[index],
        index === seq.impact,
        strings.empty,
        seq.travel?.[index],
    )).filter((item) => Boolean(item.file));
}

function enemyTriggerFrames(enemyId, triggerKey)
{
    const clip = enemyExpansion?.[enemyId]?.actions?.[spriteMap.enemyTriggers[triggerKey]];
    if (Array.isArray(clip) && clip.length)
    {
        const contactIndex = Math.max(0, Math.floor(clip.length / numbers.halfDivisor));
        return clip.map((step, index) => frameEntry(
            FillTemplate(assetPatterns.enemyExpansion, {
                id: enemyId,
                pose: step.pose,
            }),
            step.duration,
            index === contactIndex,
        ));
    }
    const fallbackPose = triggerKey === triggers[0]
        ? spriteMap.attackPose
        : spriteMap.idlePose;
    const path = FillTemplate(assetPatterns.enemyPose, {
        id: enemyId,
        pose: fallbackPose,
    });
    return [frameEntry(path, defaults.frameMs, true)];
}

function equipSetFrames(binding, triggerKey)
{
    const set = binding && equipmentAnimations.sets?.[binding.setId];
    const refFile = set?.references?.[spriteMap.equipRoles[triggerKey]];
    return refFile
        ? [frameEntry(refFile, defaults.frameMs, true)]
        : null;
}

function actorTimingOf(hydrated)
{
    const actorId = hydrated?.enemy
        ? hydrated.id
        : (hydrated?.classId || hydrated?.id);
    const actor = actionAnimations.behavior?.actors?.[actorId];
    return {
        tempo: Number(actor?.tempo) || defaults.tempo,
        reach: Number(actor?.reach) || defaults.reach,
    };
}

function triggerCodeRef(isPilot, binding)
{
    if (isPilot)
    {
        return {
            file: codeFiles.selectedWeaponSequences,
            anchor: anchors.selectedWeapon,
        };
    }
    if (binding)
    {
        return {
            file: codeFiles.equipmentAnimations,
            anchor: binding.setId,
        };
    }
    return {
        file: codeFiles.actionAnimations,
        anchor: anchors.actionActors,
    };
}

function inheritedTriggerFrames(hydrated, triggerKey, binding, isPilot)
{
    if (hydrated.enemy)
    {
        return enemyTriggerFrames(hydrated.id, triggerKey);
    }
    const pilot = isPilot
        ? pilotFramesFor(triggerKey)
        : null;
    return pilot
        ?? playerAltTriggerFrames(hydrated.classId, triggerKey)
        ?? equipSetFrames(binding, triggerKey)
        ?? [];
}

function resolveOneTrigger(hydrated, triggerKey, binding)
{
    const override = hydrated?.sprites?.animations?.[triggerKey];
    const timing = actorTimingOf(hydrated);
    const frameMs = Number(override?.frameMs) || defaults.frameMs;
    const tempo = Number(override?.tempo ?? timing.tempo);
    const reach = Number(override?.reach ?? timing.reach);
    if (Array.isArray(override?.frames) && override.frames.length > 0)
    {
        return {
            key: triggerKey,
            frames: override.frames,
            frameMs,
            tempo,
            reach,
            sourceKind: sourceKinds.override,
            sourceLabel: hydrated.id,
            codeRef: {
                file: codeFiles.characters,
                anchor: hydrated.id,
            },
        };
    }
    const pilotClass = alternativeSelectedStances.weaponProfiles?.[spriteMap.pilotProfileId]?.classId;
    const isPilot = !hydrated.enemy
        && hydrated.classId === pilotClass
        && Boolean(spriteMap.pilotTriggers[triggerKey]);
    const frames = inheritedTriggerFrames(hydrated, triggerKey, binding, isPilot);
    return {
        key: triggerKey,
        frames,
        frameMs,
        tempo,
        reach,
        sourceKind: frames.length
            ? sourceKinds.inherited
            : sourceKinds.missing,
        sourceLabel: binding?.setId || hydrated.classId || hydrated.id,
        codeRef: triggerCodeRef(isPilot, binding),
    };
}

function playerStanceFile(hydrated, stanceKey, binding)
{
    const classId = hydrated.classId;
    const altStances = alternativeSelectedStances.classes?.[classId]?.frames ?? {};
    const pilot = alternativeSelectedStances.weaponProfiles?.[spriteMap.pilotProfileId]?.frames ?? {};
    const altClass = alternativeCardAnimations.classes?.[classId]?.frames ?? {};
    const byKey = {
        [stanceIds.ready]: altClass[spriteMap.readyPose]?.path,
        [stanceIds.aggressive]: altStances[spriteMap.offensiveKey]?.path,
        [stanceIds.defensive]: altStances[spriteMap.defensiveKey]?.path,
        [stanceIds.defend]: pilot[spriteMap.defendPose]?.path ?? altStances[spriteMap.defensiveKey]?.path,
        [stanceIds.evade]: pilot[spriteMap.evadePose]?.path,
        [stanceIds.counter]: pilot[spriteMap.counterPose]?.path,
    };
    const set = binding && equipmentAnimations.sets?.[binding.setId];
    return byKey[stanceKey] ?? set?.references?.[spriteMap.equipStanceRoles[stanceKey]] ?? strings.empty;
}

function enemyStanceFile(enemyId, stanceKey)
{
    const family = spriteMap.enemyStanceKeys[stanceKey];
    const pose = enemyStanceSprites?.[enemyId]?.[family];
    return pose
        ? FillTemplate(assetPatterns.enemyExpansion, {
            id: enemyId,
            pose,
        })
        : strings.empty;
}

function resolveStance(hydrated, stanceKey, binding)
{
    const override = hydrated?.sprites?.stances?.[stanceKey];
    if (override?.dataUrl || override?.file)
    {
        return {
            key: stanceKey,
            file: override.file ?? strings.empty,
            dataUrl: override.dataUrl ?? strings.empty,
            sourceKind: sourceKinds.override,
            codeRef: {
                file: codeFiles.characters,
                anchor: hydrated.id,
            },
        };
    }
    const file = hydrated.enemy
        ? enemyStanceFile(hydrated.id, stanceKey)
        : playerStanceFile(hydrated, stanceKey, binding);
    return {
        key: stanceKey,
        file,
        dataUrl: strings.empty,
        sourceKind: file
            ? sourceKinds.inherited
            : sourceKinds.missing,
        codeRef: {
            file: binding
                ? codeFiles.equipmentAnimations
                : codeFiles.actionAnimations,
            anchor: binding?.setId || hydrated.id,
        },
    };
}

function playerReactionFile(hydrated, reactionKey, binding)
{
    const pilot = alternativeSelectedStances.weaponProfiles?.[spriteMap.pilotProfileId]?.frames ?? {};
    const byKey = {
        [reactionIds.hurt]: playerHurtFrames?.[hydrated.classId]?.file,
        [reactionIds.fullyDefended]: pilot[spriteMap.impactV]?.path,
        [reactionIds.guardBreak]: pilot[spriteMap.guardBreakPose]?.path,
        [reactionIds.evade]: pilot[spriteMap.evadePose]?.path,
    };
    const set = binding && equipmentAnimations.sets?.[binding.setId];
    return byKey[reactionKey] ?? set?.references?.[spriteMap.equipReactionRoles[reactionKey]] ?? strings.empty;
}

function enemyReaction(id, key)
{
    const useExpansion = conceptEnemyIds.includes(id);
    const source = useExpansion
        ? codeFiles.enemyExpansion
        : codeFiles.enemyStates;
    const action = spriteMap.expansionReactions[key];
    const pose = useExpansion
        ? enemyExpansion[id].actions?.[action]?.[0]?.pose
        : Object.hasOwn(enemyStateArt, id) && spriteMap.enemyStatePoses[key];
    const pattern = useExpansion
        ? assetPatterns.enemyExpansion
        : assetPatterns.enemyState;
    return {
        file: pose
            ? FillTemplate(pattern, { id, pose })
            : strings.empty,
        codeRef: {
            file: FillTemplate(source, { root: GameRootOf(editor) }),
            anchor: id,
        },
    };
}

function resolveReaction(hydrated, reactionKey, binding)
{
    const override = hydrated?.sprites?.reactions?.[reactionKey];
    if (override?.dataUrl || override?.file)
    {
        return {
            key: reactionKey,
            file: override.file ?? strings.empty,
            dataUrl: override.dataUrl ?? strings.empty,
            sourceKind: sourceKinds.override,
            codeRef: {
                file: codeFiles.characters,
                anchor: hydrated.id,
            },
        };
    }
    const enemy = hydrated.enemy && enemyReaction(hydrated.id, reactionKey);
    const file = enemy
        ? enemy.file
        : playerReactionFile(hydrated, reactionKey, binding);
    return {
        key: reactionKey,
        file,
        dataUrl: strings.empty,
        sourceKind: file
            ? sourceKinds.inherited
            : sourceKinds.missing,
        codeRef: enemy?.codeRef ?? {
            file: codeFiles.selectedWeaponSequences,
            anchor: anchors.selectedWeapon,
        },
    };
}

function resolveDefeated(hydrated)
{
    const override = hydrated?.sprites?.defeated;
    const stock = defeatedArt[hydrated.id] ?? defeatedArt[hydrated.classId] ?? null;
    const file = override?.file || stock?.file || strings.empty;
    const dataUrl = override?.dataUrl || strings.empty;
    const isOverride = Boolean(override?.dataUrl || override?.file);
    let sourceKind = sourceKinds.missing;
    if (isOverride)
    {
        sourceKind = sourceKinds.override;
    }
    else if (file)
    {
        sourceKind = sourceKinds.inherited;
    }
    return {
        file,
        dataUrl,
        scale: Number(override?.scale ?? stock?.scale ?? defaults.defeatedScale),
        anchorX: Number(override?.anchorX ?? defaults.defeatedAnchor),
        anchorY: Number(override?.anchorY ?? defaults.defeatedAnchor),
        sourceKind,
        codeRef: {
            file: codeFiles.defeatedArt,
            anchor: stock
                ? hydrated.id
                : anchors.defeatedRoot,
        },
    };
}

function playerPortrait(hydrated, art)
{
    const classId = hydrated.classId || art;
    const ready = alternativeCardAnimations.classes?.[classId]?.frames?.ready?.path;
    const outfit = paintedOutfits?.[classId]?.[strings.defaultArmourId]?.menu?.stand;
    const fallback = classId
        ? FillTemplate(assetPatterns.classSprite, { id: classId })
        : strings.empty;
    const src = ready || outfit || fallback;
    return {
        src,
        file: src,
        missing: !src,
    };
}

/** Gallery and Game Rules use the same idle pose when an animation set declares one. */
export function EnemyIdleArt(id)
{
    const pose = spriteMap.idlePose;
    return enemyExpansion[id]?.poses?.includes(pose)
        ? FillTemplate(assetPatterns.enemyExpansion, { id, pose })
        : null;
}

/** Resolves the character's primary portrait image URL (custom data URL, art path, or stock sprite). */
export function ResolveCharacterPortrait(hydrated)
{
    if (!hydrated)
    {
        return {
            src: strings.empty,
            file: strings.empty,
            missing: true,
        };
    }
    const pres = hydrated.presentation ?? {};
    if (pres.portraitDataUrl)
    {
        return {
            src: pres.portraitDataUrl,
            file: pres.art || hydrated.id,
            missing: false,
        };
    }
    const art = pres.art || hydrated.art || strings.empty;
    if (art.startsWith(strings.dataUrlPrefix) || art.includes(config.separators.slash))
    {
        return {
            src: art,
            file: art,
            missing: false,
        };
    }
    if (!hydrated.enemy)
    {
        return playerPortrait(hydrated, art);
    }
    const id = art || hydrated.id;
    const src = id
        ? EnemyIdleArt(id) ?? FillTemplate(assetPatterns.enemyUnity, { id })
        : strings.empty;
    return {
        src,
        file: src,
        missing: !src,
    };
}

/** Returns a BoxArt image object for gallery tiles, or null when no portrait exists. */
export function CharacterBoxArt(record)
{
    const portrait = ResolveCharacterPortrait(record);
    if (portrait.missing || !portrait.src)
    {
        return null;
    }
    return {
        [boxArtConfig.keys.source]: boxArtConfig.sources.image,
        [boxArtConfig.keys.asset]: portrait.src,
    };
}

/** Resolves all trigger animations, stance sprites, reaction sprites, and defeated art for a character. */
export function ResolveCharacterSprites(hydrated)
{
    const binding = findEquipmentBinding(hydrated);
    return {
        binding,
        triggers: triggers.map((key) => resolveOneTrigger(hydrated, key, binding)),
        stances: stances.map((key) => resolveStance(hydrated, key, binding)),
        reactions: reactions.map((key) => resolveReaction(hydrated, key, binding)),
        defeated: resolveDefeated(hydrated),
    };
}
