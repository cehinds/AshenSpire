import { playerPlacementRules as placementRules } from '../content/generated/playerPlacementRules.js';
import { COMBAT_BODY_LANDMARKS } from '../content/combatBodyLandmarks.js';
import { PlacePlayerFrame, PlayerFrameEnvelope } from './models/PlayerFramePlacement.js';
import { playerFrameCalibration } from '../content/playerFrameCalibration.js';
import { selectedWeaponSequence, selectedWeaponSequenceTiming } from '../model/selectedWeaponSequences.js';
import { sampleSequence, hitFlashOpacity, hitRecoilX, HURT_CLIP_MIN_MS } from '../model/alternativeCardAnimation.js';
import { alternativeArtUrl } from './alternativeArt.js';
import { auraFilter } from './combatAura.js';
import { createAlternativeAuraRenderer } from './alternativeAuraRenderer.js';
import { reducedMotionRequested } from './motion.js';
import { liteRendering, FxOff, motionOff } from './performance.js';
import { DEFEATED_ART } from '../content/defeatedArt.js';
import {
  ComputeWeightedFrameDurations,
  GetActorSpriteRig,
  GetActorTriggerOverride,
  SPRITE_VISUAL_REFRESH_EVENT,
  SpriteRigRevision,
} from '../model/spriteRigOverrides.js';
import { playerHurtFrames } from '../content/playerHurtFrames.js';
import { assetUrl } from './assetmap.js';
import { ANIM_SPEEDS, getAnimSpeed } from './animationPace.js';
import { builtInFor, ART_SOURCE_EVENT } from './highResArt.js';
import { displaySceneryTier as commonDisplayArtTier } from './artTier.js';
import { markArtPlaceholder, ART_PLACEHOLDER_ATTR } from './artFallback.js';
import { warmImageBoundsWhenIdle } from './artBounds.js';
import { createPaintGate, paintSignature } from './paintSignature.js';

import { alternativeCardAnimationFamily, cardSequenceTiming, CARD_ANIMATION_ALIASES } from '../model/cardAnimationFamily.js';
import './liveOverlayBrowserHost.js';
const cached = new Map();
function load(url) {
  if (!cached.has(url)) {
    const image = new Image();
    const ready = new Promise((resolve, reject) => {
      image.onload = () => resolve(image);
      image.onerror = () => { cached.delete(url); reject(new Error('Character artwork could not load.')); };
    });
    image.src = url;
    cached.set(url, { image, ready });
  }
  return cached.get(url);
}

/** Base armour actions with explicitly selected reviewed weapon attacks. */
export function createAlternativeCardStage(classId, { still = false, weaponProfile = null, smashProfile = null } = {}) {
  const assembled = alternativeCardAnimationFamily(classId, { weaponProfile, smashProfile });
  if (!assembled) return null;
  const { family, selected, pilotFrames, classSmash, heldFrames, frames } = assembled;
  const el = document.createElement('div');
  el.className = 'pose-stage painted-stage alternative-card-stage';
  // A still (Rendered-style) stage paints no canvas reaction; CSS tints it instead.
  if (still) el.dataset.still = '';
  el.dataset.animationSet = 'class-cards-'+classId;
  el.dataset.poseCoverage = 'card-actions';
  el.dataset.idleHeightRatio = '1';
  const height = placementRules.stageRoot[1]-family.frames.ready.bounds[1], scale = 190/height;
  const readyBody = COMBAT_BODY_LANDMARKS[family.frames.ready.path];
  const readyDrawHeight = family.frames.ready.size?.[1] || placementRules.logicalSize[0];
  const bodyHeight = (readyBody ? (readyBody.feetY - readyBody.headY) * readyDrawHeight / readyBody.height : height)
    * (playerFrameCalibration(frames.ready.path)?.scale || 1);
  // The ready body's share of the 190 px stage: the battlefield sizes the player
  // by this head-to-feet body (combatSpriteGeometry), like every enemy.
  if (readyBody) el.dataset.bodyHeightRatio = String(bodyHeight * scale / 190);
  el.dataset.maximumHeightRatio = String((placementRules.stageRoot[1]-Math.min(...Object.values(frames).map(frame=>(frame.stageBounds || frame.bounds)[1])))/height);
  const width = Math.max(256-family.frames.ready.bounds[0], family.frames.ready.bounds[2]-256)*2*scale;
  el.dataset.idleWidthRatio = String(width/190);
  // Selected poses share one canvas scale and floor. Reserve their full reach
  // for the viewport edge clamp without shrinking the readable idle body.
  if (pilotFrames || classSmash) el.dataset.maximumWidthRatio = String(Math.max(...Object.values(pilotFrames || classSmash.frames)
    .map(frame => {const b=frame.stageBounds || frame.bounds,center=frame.stageBounds?placementRules.stageRoot[0]:256;return Math.max(center-b[0],b[2]-center)*2;}))/height);
  el.style.cssText = `position:relative;width:${width}px;height:190px;flex:none;overflow:visible;`;
  // Room to either side keeps the authored dash and aura inside the canvas.
  const canvas = document.createElement('canvas');
  let topPadding=Math.max(0,-Math.min(...Object.values(frames).map(frame=>(frame.stageBounds || frame.bounds)[1])));
  const horizontalMargin=pilotFrames?.['sweep-contact']?16:0;
  let leftPadding=Math.max(0,horizontalMargin-Math.min(...Object.values(frames).map(frame=>(frame.stageBounds || frame.bounds)[0])));
  let rightPadding=Math.max(0,Math.max(...Object.values(frames).map(frame=>(frame.stageBounds || frame.bounds)[2]))-(768-horizontalMargin));
  canvas.width = 768+leftPadding+rightPadding; canvas.height = 544+topPadding;
  canvas.setAttribute('aria-label', classId+' base armour character');
  canvas.style.cssText = `position:absolute;max-width:none;width:${canvas.width*scale}px;height:${canvas.height*scale}px;left:calc(50% - ${(placementRules.stageRoot[0]+leftPadding)*scale}px);top:${190-(placementRules.stageFloor+topPadding)*scale}px;pointer-events:none;`;
  el.append(canvas);
  if (typeof canvas.getContext !== 'function') return null;
  // Action preparation deliberately materializes visible pixels before its clock.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const mask = document.createElement('canvas'); mask.width = mask.height = placementRules.logicalSize[0];
  const maskCtx = mask.getContext('2d');
  const images = new Map();
  let auraRenderer = createAlternativeAuraRenderer({canvasWidth:canvas.width,canvasHeight:canvas.height});
  const placeholder=document.createElement('span');placeholder.textContent='';placeholder.hidden=true;
  placeholder.setAttribute('role','img');placeholder.setAttribute('aria-label',classId+' character');
  placeholder.style.cssText='position:absolute;inset:0;pointer-events:none;';el.append(placeholder);
  const overrideImages = new Map();
  const overrideSources = new Map();
  const overrideRasters = new Map();
  const preparedActions=new Map();
  const preparedReactions=new Map();
  let hudHeadY=null, hudKeepout=null, hudHeadCoverage=null;
  let geometryRevision=0,geometrySignature=null;

  const overridePending = new Map();
  const frameForPath = path =>
  {
      const known = Object.values(frames).find(frame => frame.path === path);
      if (known)
      {
          return known;
      }
      // Static export bounds reserve painted reach; they never choose anatomical scale.
      const authored = playerFrameCalibration(path)?.authoredFrame;
      if (authored)
      {
          return { ...authored, path };
      }
      const image = overrideImages.get(path);
      const width = image?.naturalHeight > 0
          ? placementRules.logicalSize[0] * image.naturalWidth / image.naturalHeight
          : placementRules.logicalSize[0];
      return {
          path,
          size: [width, placementRules.logicalSize[0]],
          drawOffset: [placementRules.stageRoot[0] - width / 2, 0],
      };
  };
  function placeFrame(frame, image, movement = [0, 0], group = null, overrideFrame = null)
  {
      return PlacePlayerFrame({
          frame,
          calibration: playerFrameCalibration(frame.path),
          nativeSize: [
              image?.naturalWidth || frame.rasterSize?.[0] || frame.size?.[0]
              || placementRules.logicalSize[0],
              image?.naturalHeight || frame.rasterSize?.[1] || frame.size?.[1]
              || placementRules.logicalSize[0],
          ],
          floor: [leftPadding + placementRules.stageRoot[0], topPadding + placementRules.stageFloor],
          rig: GetActorSpriteRig(classId),
          group,
          overrideFrame,
          movement,
          referenceBodyHeight: bodyHeight,
          idleCalibrationScale: playerFrameCalibration(frames.ready.path)?.scale || 1,
      });
  }
  function restOverride()
  {
      const trigger = rest === placementRules.defeatedTrigger
          ? rest : stance || (rest === 'idle' ? 'ready' : rest);
      const group = GetActorTriggerOverride(classId, trigger, classId);
      return group?.frames.every(frame => overrideImages.has(frame.file)) ? group : null;
  }
  async function preloadOverrides()
  {
      const rig = GetActorSpriteRig(classId);
      const rasterUrl = path => path.startsWith('data:') ? path : alternativeArtUrl(path);
      const paths = [
          ...new Set(
              Object.values(rig?.groups || {}).flatMap(group =>
                  (group.frames || []).map(frame => frame.file).filter(Boolean)
              ),
          ),
      ];
      await Promise.allSettled(paths.map(path =>
      {
          const calibration = playerFrameCalibration(path);
          const lite = calibration?.authoredFrame?.lite;
          const rasterPath = commonDisplayArtTier() === placementRules.lightArtTier && lite
              ? lite : path;
          const url = rasterUrl(rasterPath);
          const fullUrl = rasterUrl(path);
          if (!overridePending.has(path) || overrideSources.get(path) !== url)
          {
              overrideSources.set(path, url);
              const pending = (async () =>
              {
                  let image, loadedPath = rasterPath;
                  try { image = await load(url).ready; }
                  catch (error)
                  {
                      if (url === fullUrl) throw error;
                      image = await load(fullUrl).ready;
                      loadedPath = path;
                  }
                  if (disposed || overrideSources.get(path) !== url) return;
                  overrideImages.set(path, image);
                  if (calibration?.authoredFrame)
                  {
                      overrideRasters.set(path, {
                          canonicalPath: path, requestedPath: rasterPath, path: loadedPath,
                          url: image.currentSrc || image.src || (loadedPath === path ? fullUrl : url),
                          sha256: loadedPath === lite
                              ? calibration.rasterVariants?.lite?.sha256 : calibration.exportSha256,
                          fallback: loadedPath !== rasterPath,
                      });
                  }
              })()
                  .catch(() =>
                  {
                      if (overrideSources.get(path) === url)
                      {
                          overridePending.delete(path);
                          overrideSources.delete(path);
                      }
                  });
              overridePending.set(path, pending);
          }
          return overridePending.get(path);
      }));
  }
  function overrideSequence(action, totalMs = placementRules.defaultActionMs, minFrameMs = 0)
  {
      const group = GetActorTriggerOverride(classId, action, classId);
      if (!group?.frames.every(frame => overrideImages.has(frame.file)))
      {
          return null;
      }
      const durations = ComputeWeightedFrameDurations(group.frames, totalMs, minFrameMs);
      const impact = group.frames.findIndex(frame => frame.isContact);
      return {
          poses: group.frames.map(frame => frame.file),
          durations,
          impact: Math.max(0, impact),
          travel: group.frames.map(() => 0),
          hold: false,
          contactCue: true,
          overrideGroup: group,
          action,
      };
  }
  function refreshGeometry()
  {
      const rig = GetActorSpriteRig(classId);
      const keys = new Set([
          'ready',
          'guard-brace',
          ...Object.keys(heldFrames).map(stance => 'stance-' + stance),
          ...Object.values(family.sequences).flatMap(sequence => sequence.poses),
          ...['evade', 'guard-break', 'fully-defended', 'defend'].flatMap(kind =>
              selectedWeaponSequence(kind)?.poses || []
          ),
      ]);
      const entries = [...keys].filter(key => frames[key]).map(key => ({ frame: frames[key] }));
      for (const sequence of Object.values(family.sequences))
      {
          sequence.poses.forEach((key, index) =>
          {
              const frame = frames[key];
              if (!frame)
              {
                  return;
              }
              for (const travel of [sequence.travel?.[index] || 0, sequence.travel?.[index + 1] || 0])
              {
                  entries.push({ frame, movement: [travel, 0] });
              }
          });
      }
      for (const raw of Object.values(rig?.groups || {}))
      {
          const trigger = raw.triggers?.[0];
          const group = GetActorTriggerOverride(classId, trigger, classId);
          if(!group?.frames.every(frame=>overrideImages.has(frame.file)))continue;
          for (const overrideFrame of group.frames)
          {
              entries.push({ frame: frameForPath(overrideFrame.file), group, overrideFrame });
          }
      }
      const reservedGroups=[playing?.sequence.overrideGroup,bodyReaction?.sequence.overrideGroup,
        ...[...preparedActions.values(),...preparedReactions.values()].map(sequence=>sequence?.overrideGroup)];
      for(const group of reservedGroups.filter(Boolean))for(const overrideFrame of group.frames)
        entries.push({frame:frameForPath(overrideFrame.file),group,overrideFrame});
      const presentations=entries.map(({frame,group,overrideFrame,movement})=>({frame,
        placement:PlacePlayerFrame({frame,calibration:playerFrameCalibration(frame.path),
          floor:[placementRules.stageRoot[0],placementRules.stageFloor],rig,group,overrideFrame,
          movement,referenceBodyHeight:bodyHeight,
          idleCalibrationScale:playerFrameCalibration(frames.ready.path)?.scale||1})}));
      const envelopes=presentations.map(({frame,placement})=>PlayerFrameEnvelope(frame,placement));
      const headPoints=presentations.map(entry=>entry.placement.head).filter(Boolean);
      const selectedPaths=[...new Set(entries.map(entry=>entry.frame.path))];
      const annotatedPaths=new Set(presentations.filter(entry=>entry.placement.head)
        .map(entry=>entry.frame.path));
      hudHeadCoverage={paths:selectedPaths.length,annotated:annotatedPaths.size,
        missing:selectedPaths.filter(path=>!annotatedPaths.has(path))};
      topPadding = Math.max(0, Math.ceil(-Math.min(...envelopes.map(box => box.top))));
      leftPadding = Math.max(
          0,
          Math.ceil(horizontalMargin - Math.min(...envelopes.map(box => box.left))),
      );
      rightPadding = Math.max(
          0,
          Math.ceil(Math.max(...envelopes.map(box => box.right)) - 768 + horizontalMargin),
      );
      const nextWidth = 768 + leftPadding + rightPadding;
      const nextHeight = Math.ceil(Math.max(544, ...envelopes.map(box => box.bottom))) + topPadding;
      if (canvas.width !== nextWidth || canvas.height !== nextHeight)
      {
          canvas.width = nextWidth;
          canvas.height = nextHeight;
          auraRenderer.dispose();
          auraRenderer = createAlternativeAuraRenderer({
              canvasWidth: nextWidth,
              canvasHeight: nextHeight,
          });
      }
      canvas.style.cssText = `position:absolute;max-width:none;width:${
          canvas.width * scale
      }px;height:${canvas.height * scale}px;left:calc(50% - ${
          (placementRules.stageRoot[0] + leftPadding) * scale
      }px);top:${190 - (placementRules.stageFloor + topPadding) * scale}px;pointer-events:none;`;
      const reach = Math.max(
          ...envelopes.flatMap(
              box => [
                  placementRules.stageRoot[0] - box.left,
                  box.right - placementRules.stageRoot[0],
              ],
          ),
      );
      hudHeadY=headPoints.length?Math.min(...headPoints.map(head=>head.y-(head.uncertainty||0)))+topPadding:null;
      hudKeepout={left:Math.min(...envelopes.map(box=>box.left))+leftPadding,
        right:Math.max(...envelopes.map(box=>box.right))+leftPadding,
        top:Math.min(...envelopes.map(box=>box.top))+topPadding,
        bottom:Math.max(...envelopes.map(box=>box.bottom))+topPadding};
      el.dataset.hudHeadAnnotated=String(hudHeadCoverage.annotated);
      el.dataset.hudHeadMissing=String(hudHeadCoverage.missing.length);
      el.dataset.maximumWidthRatio = String(reach * 2 / height);
      const geometryKey=JSON.stringify([hudHeadY,hudKeepout,hudHeadCoverage,canvas.width,canvas.height,SpriteRigRevision()]);
      if(geometrySignature!==geometryKey){
        geometrySignature=geometryKey;geometryRevision+=1;
        el.dataset.geometryRevision=String(geometryRevision);
        if(globalThis.CustomEvent)el.dispatchEvent(new CustomEvent(placementRules.stageGeometryEvent,{bubbles:true}));
      }
  }
  async function preload(){
    const results=await Promise.allSettled(Object.entries({ ...frames, ...selected.effects }).map(async([name,frame])=>{
      // Keep the foreground body sharp at its fixed display scale on phones too.
      const image = await load(alternativeArtUrl(frame.path)).ready;
      if (!disposed) images.set(name, image);
    }));
    if(disposed)return false;
    const failed=results.some(result=>result.status==='rejected');
    if(failed){el.dataset.artError='Character artwork could not load.';markArtPlaceholder(el,preload);}
    else{delete el.dataset.artError;el.removeAttribute(ART_PLACEHOLDER_ATTR);delete el.ashenRestoreArt;}
    await preloadOverrides();
    placeholder.hidden=images.has('ready');refreshGeometry();paint(performance.now(),true);warmBounds();return !failed;
  }
  // The opaque box of each pose is read once per image and kept (artBounds). Reading them one per
  // idle slot after the artwork lands keeps those readbacks out of the first card play.
  const warmBounds=()=>{for(const name of Object.keys(frames))warmImageBoundsWhenIdle(images.get(name));};
  let down = null;
  // The hurt clip draws its own registered outfit art; until it loads the clip keeps the current pose.
  let hurt = null;
  const preserveHitPose=placementRules.hitReactionPolicies?.[classId]===placementRules.preserveCurrentPosePolicy;
  const hurtPlacement = preserveHitPose?null:playerHurtFrames[classId] || null;
  // A detached loader must retry the built-in copy itself when a high-res file fails (highResArt.js).
  const hurtUrl = hurtPlacement ? assetUrl(hurtPlacement.file) : null;
  if (hurtUrl) load(hurtUrl).ready.catch(error => { const fallback=builtInFor(hurtUrl); if (!fallback) throw error; return load(fallback).ready; })
    .then(image => { if (!disposed) { hurt=image; paint(); } }).catch(()=>{});
  if (DEFEATED_ART[classId]?.file) load(assetUrl(DEFEATED_ART[classId].file)).ready.then(image => { if (!disposed) { down=image; paint(); } }).catch(()=>{});
  // A hit reaction (red tint + knock-back) has its own clock: flashElapsed ms of
  // flashMs, advanced only outside hold-stop. flashAt is non-null while it runs.
  let pose='ready', rest='idle', stance=null, playing=null, elapsed=0, last=0, request=null, holdUntil=0, flashAt=null, flashMs=220, flashElapsed=0, disposed=false;
  // A selected target reaction shares the RAF, but starts its own finite clock.
  // It overlays the body without replacing the action or last confirmed stance.
  let resources=[], reactionTimer=null, currentArt=null, bodyReaction=null, paintedLite=null;
  function describeArt(art,group=null,frame=null,index=0,actionTravel=0,recoil=0){
    const rig=GetActorSpriteRig(classId);
    const raster=overrideRasters.get(art.receipt.path);
    if(raster)art.receipt.raster={...raster,native:[art.image.naturalWidth,art.image.naturalHeight]};
    Object.assign(art.receipt.override,{actorId:classId,classId:rig?.classId||classId,
      inheritedFromClass:Boolean(rig?.inheritedFromClass),hasActorOverride:Boolean(rig?.hasActorOverride),
      groupInherited:group?.inherited??null,frameIndex:frame?index:null,durationMs:frame?.durationMs??null,
      effectiveFrameDurationMs:(bodyReaction?.sequence.overrideGroup||playing?.sequence.overrideGroup)
        ?(bodyReaction?.sequence||playing?.sequence)?.durations[index]:null});
    art.receipt.hud={headY:hudHeadY,coverage:hudHeadCoverage,keepout:hudKeepout};
    art.receipt.motion={actionTravel:[actionTravel,0],hitRecoil:[recoil,0],combined:[actionTravel+recoil,0]};
    art.receipt.reaction={hitActive:flashAt!==null,kind:bodyReaction?.kind,elapsed:flashElapsed,
      poseElapsed:bodyReaction?.elapsed,holdUntil,hitDurationMs:flashMs,
      poseDurationMs:bodyReaction?.duration,playingAction:playing?.action};
    return art;
  }
  const restPose = () => rest === 'defeated' ? 'defeated' : stance ? 'stance-'+stance : rest === 'counter' ? (pilotFrames ? 'pilot-counter' : selected.stances.counter) : ['defend','guard','evade'].includes(rest) ? 'guard-brace' : 'ready';
  // Effects off keeps the stance glow but holds it still: the resting glow of the held stance or
  // status, never the casting pulse (the action and its payment colours only tint while Effects is on).
  const filterFor = (frame, action, paid = resources, active = !!action) =>
    FxOff('glow') ? auraFilter('ready', ['defend','counter'].includes(rest) ? 'guard' : rest, [], false)
    : auraFilter(action === 'spell' ? 'power2' : frame, ['defend','counter'].includes(rest) ? 'guard' : rest, paid, active);
  function notifyPaint(){
    if(globalThis.CustomEvent)el.dispatchEvent(new CustomEvent(placementRules.stagePaintEvent));
  }
  const paintGate=createPaintGate();
  function paint(now=performance.now(), materialize=false) {
    if (disposed) return;
    paintedLite=liteRendering()+'/'+FxOff('glow');
    let x=0, effect=null, sampledIndex=0, heldBookend=false;
    if (playing) {
      const sampled=sampleSequence(playing.sequence,elapsed,playing.duration,{reduced:reducedMotionRequested()});
      sampledIndex=sampled.index;
      pose=playing.sequence.poses[sampled.index];
      heldBookend=pose==='origin'||(pose==='ready'&&!!stance);
      // A swing leaves from and returns to the held stance, not the neutral ready frame.
      if(pose==='origin')pose=restPose();
      if (pose==='ready' && stance) pose='stance-'+stance;
      effect=playing.sequence.effects?.[sampled.index];
      x=['attack','smash','sweep'].includes(playing.action)&&!motionOff('attack')?sampled.x:0;
    }
    if (rest !== 'defeated' && bodyReaction) {
      const sampled=sampleSequence(bodyReaction.sequence,bodyReaction.elapsed,bodyReaction.duration,{reduced:still||reducedMotionRequested()||!ANIM_SPEEDS[getAnimSpeed()]});
      sampledIndex=sampled.index;
      pose=bodyReaction.sequence.poses[sampled.index];
    }
    if(el.dataset.pose!==pose)el.dataset.pose=pose;
    // Static until something it shows changes (owner, 2026-11-06: the figure flickered because it was
    // redrawn). The same pixels are never cleared and drawn again; a clear plus a filtered draw can show
    // a blank frame on a phone GPU. Animations change this signature every frame, so they still paint.
    const lite=liteRendering(),off=FxOff('glow'),noFlash=FxOff('flash')||document.body.classList.contains('reduce-flashes');
    const flashing=flashAt!==null?flashElapsed:-1;
    const rig = GetActorSpriteRig(classId);
    const rigRev = SpriteRigRevision();
    const customSequence = bodyReaction ? bodyReaction.sequence : playing?.sequence;
    const sequenceFrame = customSequence?.overrideGroup?.frames[sampledIndex];
    const transform = sequenceFrame
      ? [
          sequenceFrame.scale,
          sequenceFrame.offsetX,
          sequenceFrame.offsetY,
        ]
      : undefined;
    const sig=paintSignature({pose,x,effect,rest,stance,lite,off,reduced:reducedMotionRequested(),noFlash,flashing,
      action:playing?.sequence.action||playing?.action||'',resources:resources.join(','),loaded:images.size,hurt:!!hurt,down:!!down,clip:!bodyReaction&&flashAt!==null&&!!hurt,rigRev,transform});const fresh=paintGate.changed(sig);
    if(!fresh&&!materialize)return;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    currentArt=null;
    if(el.dataset.effect!=='')el.dataset.effect='';
    const defeatedOverride=pose==='defeated'?restOverride():null;
    const defeatedOverrideFrame=defeatedOverride?.frames[0];
    const defeatedImage=overrideImages.get(defeatedOverrideFrame?.file);
    if (pose==='defeated' && (down||defeatedImage)) {
      const definition=DEFEATED_ART[classId];
      const authoredScale=Number(definition.scale)||1;
      const defeatedFrame={path:definition.file,size:[placementRules.logicalSize[0],placementRules.logicalSize[0]],placementScale:authoredScale,
        drawOffset:[placementRules.stageRoot[0]-256*authoredScale,placementRules.stageRoot[1]-placementRules.stageRoot[1]*authoredScale]};
      const image=defeatedImage||down;
      const frame=defeatedImage?frameForPath(defeatedOverrideFrame.file):defeatedFrame;
      currentArt={canvas,image,...placeFrame(frame,image,[0,0],
        defeatedImage?defeatedOverride:null,defeatedImage?defeatedOverrideFrame:null)};
      currentArt.receipt.override.groupId=defeatedImage?defeatedOverride.groupId:null;
      currentArt.receipt.override.selection=defeatedImage?placementRules.status.custom:placementRules.status.stock;
      describeArt(currentArt,defeatedImage?defeatedOverride:null,defeatedImage?defeatedOverrideFrame:null);
      const {left,top,width,height}=currentArt;
      ctx.drawImage(image,left,top,width,height);
      notifyPaint();
      return;
    }
    const reduced=reducedMotionRequested();
    const reacting=flashAt!==null && !reduced;
    const clipping=!bodyReaction && reacting && hurt && hurtPlacement;
    const stockFrame=images.has(pose)?frames[pose]:frames.ready;
    const heldOverride=restOverride();
    const heldPath=heldOverride?.frames[0]?.file||frames[restPose()]?.path;
    const sameHeldImage=stockFrame?.path===heldPath;
    const activeOverride=bodyReaction?bodyReaction.sequence.overrideGroup:playing?.sequence.overrideGroup
      || (!playing||heldBookend||sameHeldImage?heldOverride:null);
    const overrideFrame=activeOverride&&(bodyReaction?.sequence.overrideGroup||playing?.sequence.overrideGroup)
      ? activeOverride.frames[sampledIndex] : activeOverride?.frames[0];
    const custom=overrideFrame && overrideImages.get(overrideFrame.file);
    const frame=custom ? frameForPath(overrideFrame.file) : stockFrame;
    const image=custom || images.get(pose) || images.get('ready');
    const source=clipping?hurt:image;
    if (!source) return;
    const recoilX=reacting?hitRecoilX(flashElapsed/flashMs):0;
    const bodyX=x+recoilX;
    const hurtFrame=clipping?{path:hurtPlacement.file,
      size:[placementRules.logicalSize[0],placementRules.logicalSize[0]],placementScale:hurtPlacement.scale,
      drawOffset:[128+hurtPlacement.dx,hurtPlacement.dy]}:null;
    const normalized=placeFrame(hurtFrame||frame,source,[bodyX,0],
      clipping?null:activeOverride,clipping?null:overrideFrame);
    const {left,top,width,height}=normalized;
    const dimensions=frame.size||[placementRules.logicalSize[0],placementRules.logicalSize[0]];
    currentArt={canvas,image:source,...normalized};
    describeArt(currentArt,activeOverride,overrideFrame,activeOverride&&(bodyReaction?.sequence.overrideGroup||playing?.sequence.overrideGroup)?sampledIndex:0,x,recoilX);
    currentArt.receipt.override.groupId=activeOverride?.groupId||null;
    currentArt.receipt.override.selection=custom?placementRules.status.custom:placementRules.status.stock;
    currentArt.receipt.override.requestedGroup=playing?.action
      ? GetActorTriggerOverride(classId,playing.action,classId)?.groupId||null:null;
    ctx.save();
    // Loaded outfit and hurt images never change their pixels after decoding.
    auraRenderer.draw(ctx,source,filterFor(pose,playing?.sequence.action || playing?.action),left,top,width,height,{materialize:materialize&&!FxOff('glow'),still:FxOff('glow'),immutable:true,reuse:!!classSmash&&playing?.action==='smash'&&!clipping&&!reacting});ctx.restore();
    // Trails share body registration, but never enter its aura or hit mask.
    if(effect && !still && !FxOff('sparks') &&!reducedMotionRequested() && !document.body.classList.contains('reduce-flashes')) {
      const overlay=images.get(effect);
      if(overlay){ctx.drawImage(overlay,128+leftPadding+x,16+topPadding,placementRules.logicalSize[0],placementRules.logicalSize[0]);if(el.dataset.effect!==effect)el.dataset.effect=effect;}
    }
    // Reduce flashes suppresses the red tint (SPEC §7.4); the knock-back stays.
    const flash=flashAt===null||FxOff('flash')||document.body.classList.contains('reduce-flashes')?0:hitFlashOpacity('hurt',flashElapsed,{reduced,duration:flashMs});
    if (flash) {
      if(mask.width!==dimensions[0])mask.width=dimensions[0];
      if(mask.height!==dimensions[1])mask.height=dimensions[1];
      maskCtx.clearRect(0,0,mask.width,mask.height);maskCtx.globalCompositeOperation='source-over';
      maskCtx.drawImage(source,0,0,mask.width,mask.height);maskCtx.globalCompositeOperation='source-in';
      maskCtx.fillStyle='#ff2424';maskCtx.fillRect(0,0,mask.width,mask.height);
      ctx.save();ctx.globalAlpha=flash;ctx.drawImage(mask,left,top,width,height);ctx.restore();
    }
    notifyPaint();
  }
  function tick(now) {
    request=null;
    if (disposed) return;
    if (playing) {
      elapsed=Math.min(playing.duration,elapsed+Math.max(0,now-Math.max(last,holdUntil)));
      if(playing.awaitContact&&!reducedMotionRequested())elapsed=Math.min(elapsed,playing.contactMs);
      if (elapsed>=playing.duration || reducedMotionRequested()) { playing=null;resources=[];pose=restPose(); }
    }
    if (flashAt!==null) {
      // Hold-stop freezes the reaction at its start, exactly like the action clock.
      flashElapsed+=Math.max(0,now-Math.max(last,holdUntil));
      if (flashElapsed>=flashMs) flashAt=null;
    }
    if (bodyReaction) {
      bodyReaction.elapsed += Math.max(0,now-Math.max(bodyReaction.last,holdUntil));
      bodyReaction.last=Math.max(bodyReaction.last,now);
      if (bodyReaction.elapsed >= bodyReaction.duration) { bodyReaction=null; if (!playing) pose=restPose(); }
    }
    // A queued RAF can carry a timestamp from before synchronous first-paint
    // work. Never move the action clock backwards and count that work twice.
    last=Math.max(last,now);paint(now);
    if (playing || flashAt!==null || bodyReaction) request=requestAnimationFrame(tick);
  }
  const wake=()=>{ if (request===null && !disposed) {last=performance.now();request=requestAnimationFrame(tick);} };
  function settle() { playing=null;resources=[];elapsed=0;pose=restPose();paint(); }
  // Routine renders (setRestPose) settle the action only; a running hit reaction
  // keeps its own clock. A click-skip passes { reaction:true } to end it too.
  function endReaction() { if(flashAt===null&&!bodyReaction)return false;flashAt=null;bodyReaction=null;flashElapsed=0;holdUntil=0;if(!playing)pose=restPose();paint();return true; }
  function settleStage({reaction=false}={}) { if(reaction){flashAt=null;bodyReaction=null;flashElapsed=0;holdUntil=0;} settle(); }
  // Instant drops pacing and hit-stop but keeps fixed-duration effects, so the hurt clip still plays.
  function hit(ms=220,action='hit') {
    if (reducedMotionRequested() || still || motionOff('hit')) return false;
    const sequence=preparedActions.has(action)?preparedActions.get(action)
      :overrideSequence('hit',ms)||overrideSequence('hurt',ms);
    preparedActions.delete(action);
    const now=performance.now();
    if(sequence){
      const duration=sequence.durations.reduce((sum,duration)=>sum+duration,0);
      bodyReaction={kind:'hit',sequence,elapsed:0,last:now,duration};
    }
    flashAt=now;flashMs=Math.max(HURT_CLIP_MIN_MS,ms>0?ms:220);flashElapsed=0;
    if(sequence)paint();
    wake();return true;
  }
  const ready=preload();
  // Registered before the return below, so dispose can always remove it.
  const onVisualRefresh = () => {
    if(disposed)return;
    refreshGeometry();
    paint(performance.now(),true);
    void preloadOverrides().then(()=>{if(!disposed){refreshGeometry();paint(performance.now(),true);}});
  };
  globalThis.window?.addEventListener?.(SPRITE_VISUAL_REFRESH_EVENT, onVisualRefresh);
  globalThis.document?.addEventListener?.(ART_SOURCE_EVENT, onVisualRefresh);
  return Object.freeze({ el, ready, ownsMotion:true, animationSetId:'class-cards-'+classId,
    poses:[...Object.keys(family.frames),...Object.keys(family.sequences),'idle','guard','hit','defeated','cast','power'],
    // True while an action, reaction or hit-stop hold is running: the body may be paused yet about to move again.
    get busy(){return !!playing||flashAt!==null||!!bodyReaction||holdUntil>performance.now();},
    get pose(){return pose;},
    get currentArt(){return currentArt;},
    get hudHead(){return Number.isFinite(hudHeadY)?{canvas,y:hudHeadY,coverage:hudHeadCoverage}:null;},
    get hudKeepout(){return hudKeepout?{canvas,...hudKeepout}:null;},
    // The neutral ready frame's placement, whatever pose is showing: the pose-independent box the battlefield
    // anchors the player's HUD to (owner 2026-11-05: layout is fixed once combat starts, poses never move it).
    get restArt(){
      const group=GetActorTriggerOverride(classId,'ready',classId);
      const overrideFrame=group?.frames[0];
      const custom=overrideImages.get(overrideFrame?.file);
      const image=custom||images.get('ready');
      const frame=custom?frameForPath(overrideFrame.file):frames.ready;
      return image&&frame?{canvas,image,...placeFrame(frame,image,[0,0],
        custom?group:null,custom?overrideFrame:null)}:null;
    },
    get rest(){return rest;},
    get stance(){return stance;},
    // Capability belongs to the selected profile, not transient bitmap readiness.
    // The receipt callback is chosen before its paced reaction runs, so an image
    // that finishes loading during the wind-up must still be eligible to play.
    get reactionPoses(){return ['evade','guard-break','fully-defended','defend'].filter(kind=>
      GetActorTriggerOverride(classId,kind,classId)||
      (pilotFrames&&selectedWeaponSequence(kind).poses.every(pose=>frames[pose])));},
    reactionTiming(kind,speed=ANIM_SPEEDS.normal){
      const sequence=overrideSequence(kind,speed?.reactionMs,speed?.minFrameMs);
      preparedReactions.set(kind,sequence);
      if(sequence){const totalMs=sequence.durations.reduce((sum,ms)=>sum+ms,0);
        return {totalMs,impactMs:sequence.durations.slice(0,sequence.impact).reduce((sum,ms)=>sum+ms,0)};}
      return selectedWeaponSequenceTiming(selectedWeaponSequence(kind),speed);
    },
    reactPose(kind, ms=placementRules.defaultReactionMs){
      if(disposed || rest==='defeated' || !['evade','guard-break','fully-defended','defend'].includes(kind))return false;
      const custom=preparedReactions.has(kind)?preparedReactions.get(kind):overrideSequence(kind,ms);
      preparedReactions.delete(kind);
      const sequence=custom||(pilotFrames?selectedWeaponSequence(kind):null);
      if(!sequence||(!custom&&!sequence.poses.every(pose=>images.has(pose))))return false;
      const duration=custom?custom.durations.reduce((sum,ms)=>sum+ms,0):Number.isFinite(ms)&&ms>0?ms:placementRules.defaultReactionMs;
      bodyReaction={kind,sequence,elapsed:0,last:performance.now(),duration};
      paint();bodyReaction.last=performance.now();wake();return true;
    },
    get presentation(){return {rest,pose,stance,action:playing?.action,elapsed,duration:playing?.duration,resources,savedAt:Date.now()};},
    setStance(next){
      if(disposed)return false;
      const normalized=Object.hasOwn(heldFrames,next)?next:null;
      // Re-selecting an already held stance cannot change its pixels. Loading
      // artwork has its own paint callback; action/reaction clocks stay owned.
      if(normalized===stance && el.dataset.stance!==undefined && (playing || pose===restPose()))return !!stance;
      stance=normalized;
      el.dataset.stance=stance||'neutral';
      if(!playing){pose=restPose();paint();}
      return !!stance;
    },
    setPose(next){if(family.frames[next]){playing=null;pose=next;paint();return true;}return false;},
    seek(action, time, duration=placementRules.defaultActionMs){
      const sequence=family.sequences[action];if(!sequence||disposed)return false;
      if(request!==null)cancelAnimationFrame(request);request=null;
      playing={action,sequence,duration};elapsed=time;paint();return true;
    },
    setRestPose(next='idle',{resume,immediate=false}={}){
      if(next===rest&&playing&&!resume)return;
      // A settled canvas already owns these exact rest pixels. A HUD receipt
      // must not rasterize it again; initial/failed loads have no currentArt,
      // and action, reaction and asset-load paths still paint themselves.
      if(next===rest&&!resume&&!playing&&flashAt===null&&!bodyReaction
        &&currentArt&&paintedLite===liteRendering()+'/'+FxOff('glow')&&el.dataset.rest===next&&pose===restPose()){resources=[];elapsed=0;return;}
      rest=next;el.dataset.rest=next;if(next==='defeated'){bodyReaction=null;flashAt=null;}
      if(resume?.action&&resume.rest===next&&!immediate&&!still&&!reducedMotionRequested()){
        const sequence=family.sequences[resume.action];
        // A saved action remains wall-clock based: render work may legitimately
        // expire an already stale presentation, and never extends its lifetime.
        elapsed=resume.elapsed+Math.max(0,Date.now()-resume.savedAt);
        if(sequence&&elapsed<resume.duration){
          playing={action:resume.action,sequence,duration:resume.duration};resources=resume.resources||[];
          paint(performance.now(),true);
          elapsed=resume.elapsed+Math.max(0,Date.now()-resume.savedAt);
          if(elapsed<resume.duration){last=performance.now();wake();return;}
        }
      }
      settle();
    },
    actionTiming(action,speed=ANIM_SPEEDS.normal){
      const key=CARD_ANIMATION_ALIASES[action]||action;
      const override=overrideSequence(key,speed?.lungeMs,speed?.minFrameMs);
      const sequence=override||family.sequences[key];
      preparedActions.set(key,sequence);
      if(!sequence)return null;
      if(override){const totalMs=override.durations.reduce((sum,ms)=>sum+ms,0);
        return {totalMs,impactMs:override.durations.slice(0,override.impact).reduce((sum,ms)=>sum+ms,0)};}
      return cardSequenceTiming(sequence, speed);
    },
    play(action,ms,aura=[]){
      if(disposed || (rest==='defeated'&&action!=='defeated'))return false;
      if(action==='hit'||action==='hurt')return hit(ms,action);
      ms??=placementRules.defaultActionMs;
      if(action==='defeated'){rest='defeated';bodyReaction=null;flashAt=null;settle();return true;}
      const key=CARD_ANIMATION_ALIASES[action]||action;
      let sequence=preparedActions.has(key)?preparedActions.get(key)
        :overrideSequence(key,ms)||family.sequences[key];
      preparedActions.delete(key);
      if(!sequence)return false;
      if (pilotFrames && !sequence.overrideGroup && key === 'counterPrepare' && stance === 'evade')
      {
          sequence = { ...sequence, poses: ['pilot-evade'] };
      }
      bodyReaction=null;
      if(still||reducedMotionRequested()||ms<=0){settle();return true;}
      // Materialize the first independent aura before the unchanged action clock,
      // even when a preceding hurt effect already has a queued animation frame.
      if(sequence.overrideGroup)ms=sequence.durations.reduce((sum,duration)=>sum+duration,0);
      resources=aura||[];elapsed=0;holdUntil=0;playing={action:key,sequence,duration:ms};
      paint(performance.now(),true);last=performance.now();wake();return true;
    },
    contactCue(){
      if(!playing?.sequence.contactCue||still||reducedMotionRequested())return null;
      const action=playing;
      const sequence=action.sequence;
      action.contactMs=sequence.durations.slice(0,sequence.impact).reduce((a,b)=>a+b,0)
        /sequence.durations.reduce((a,b)=>a+b,0)*action.duration;
      action.awaitContact=true;
      return {
        contact(){
          if(disposed||rest==='defeated'||playing!==action||!action.awaitContact)return false;
          action.awaitContact=false;elapsed=Math.max(elapsed,action.contactMs);
          paint(performance.now(),true);last=performance.now();wake();return true;
        },
        remainingMs(){
          if(disposed||playing!==action)return 0;
          return Math.max(0,action.duration-elapsed)+Math.max(0,holdUntil-performance.now());
        },
      };
    },
    hold(ms){
      if(!(playing||flashAt!==null||bodyReaction)||!(ms>0))return false;
      // Contact is cued by the timeline timer; a delayed RAF may still show
      // the preceding wind-up. Paint the reviewed contact before hit-stop.
      if((playing?.sequence.pilot || playing?.sequence.contactCue)&&!bodyReaction){
        const sequence=playing.sequence;
        const contact=sequence.durations.slice(0,sequence.impact).reduce((a,b)=>a+b,0)
          /sequence.durations.reduce((a,b)=>a+b,0)*playing.duration;
        if(elapsed<contact){elapsed=contact;paint();}
      }
      holdUntil=Math.max(performance.now(),holdUntil)+ms;return true;
    },
    react(resource){clearTimeout(reactionTimer);el.dataset.poseReaction=resource;reactionTimer=setTimeout(()=>{el.dataset.poseReaction='';},180);},settle:settleStage,endReaction,
    dispose(){if(globalThis.CustomEvent)el.dispatchEvent(new CustomEvent(placementRules.stageDisposeEvent));disposed=true;globalThis.window?.removeEventListener?.(SPRITE_VISUAL_REFRESH_EVENT,onVisualRefresh);globalThis.document?.removeEventListener?.(ART_SOURCE_EVENT,onVisualRefresh);clearTimeout(reactionTimer);if(request!==null)cancelAnimationFrame(request);request=null;playing=null;bodyReaction=null;images.clear();down=null;hurt=null;auraRenderer.dispose();}
  });
}
