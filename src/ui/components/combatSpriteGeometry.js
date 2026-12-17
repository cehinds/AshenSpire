// Read idle artwork once, excluding transparent padding. Cache by asset URL;
// animation/stance changes must never resize the formation during a turn.
import { stageFor } from '../services/PoseAnimator.js';
import { projectBodyBounds } from '../models/CombatBodyModel.js';
import { measure, invalidateMeasures } from '../frameMeasure.js';
import { imageBounds } from '../artBounds.js';
import geometrySelectors from './combatSpriteGeometry.json' with { type: 'json' };
// Painted enemy art shares a floor at 364/384 of its canvas height. The light
// tier resizes that canvas to 120px; pixel 364 is not a floor in that image.
const PAINTED_STAGE_SELECTOR = '.painted-stage';
const paintedGround = img => img.naturalHeight * (364 / 384);
// W4c close-up (models/PortraitCropModel.js): the visible art's box inside
// `host`, in the host's local px before any transform, read from the same
// opaque bounds the formation fits by. A mirrored facing layer flips the
// bounds' horizontal centre. Null while the image is still loading (`refresh`
// runs when it lands); a host without an image, or one whose pixels cannot be
// read, is its own box.
export function visibleArtBox(host, refresh) {
  const width = host.offsetWidth, height = host.offsetHeight;
  const whole = { top: 0, height, centerX: width / 2, width };
  const hostRect = host.getBoundingClientRect();
  const zoom = hostRect.width / width || 1;
  // A painted player stage reports its idle body as ratios of the stage, whose
  // bottom edge is the frames' floor line (paintedOutfits.createPaintedStage).
  const stage = host.querySelector(PAINTED_STAGE_SELECTOR);
  if (stage && !host.querySelector('.rendered-stage')) {
    const box = stage.getBoundingClientRect();
    const stageLeft = (box.left - hostRect.left) / zoom, stageTop = (box.top - hostRect.top) / zoom;
    const stageWidth = box.width / zoom, stageHeight = box.height / zoom;
    if (!(stageHeight > 0)) return whole;
    const ratio = Number(stage.dataset.idleHeightRatio || 1);
    return {
      top: stageTop + stageHeight * (1 - ratio),
      height: Math.max(1, stageHeight * ratio),
      centerX: stageLeft + stageWidth / 2,
      width: Math.max(1, stageHeight * Number(stage.dataset.idleWidthRatio || stageWidth / stageHeight)),
    };
  }
  const img = host.querySelector('.enemy-pose-idle, .painted-presentation, .speaker-portrait-image, .facing > img');
  if (!img) return whole;
  const bounds = imageBounds(img, refresh);
  if (!bounds) return img.complete && img.naturalWidth ? whole : null;
  const rect = img.getBoundingClientRect();
  const left = (rect.left - hostRect.left) / zoom, top = (rect.top - hostRect.top) / zoom;
  const boxWidth = rect.width / zoom, boxHeight = rect.height / zoom;
  // object-fit: contain, centred; a painted enemy's box is its own ratio.
  const scale = Math.min(boxWidth / img.naturalWidth, boxHeight / img.naturalHeight);
  const contentLeft = left + (boxWidth - img.naturalWidth * scale) / 2;
  const contentTop = top + (boxHeight - img.naturalHeight * scale) / 2;
  const ground = img.dataset.artSource ? paintedGround(img) : bounds.y1 + 1;
  const middle = (bounds.x0 + bounds.x1 + 1) / 2;
  const mirrored = img.closest('.facing')?.dataset.facing === 'mirrored';
  return {
    top: contentTop + bounds.y0 * scale,
    height: Math.max(1, (ground - bounds.y0) * scale),
    centerX: contentLeft + (mirrored ? img.naturalWidth - middle : middle) * scale,
    width: Math.max(1, (bounds.x1 + 1 - bounds.x0) * scale),
  };
}

// The aim outline can be prepended during a row change. Only measure the actual figure.
export function CombatFigureHost(sprite)
{
    return sprite.querySelector?.(geometrySelectors.paintedStageSelector)
        || sprite.querySelector?.(geometrySelectors.figureHostSelector)
        || sprite.firstElementChild;
}

export function combatSpriteGeometry(sprite, refresh) {
  const host = CombatFigureHost(sprite);
  const boxHeight = sprite.offsetHeight, boxWidth = sprite.offsetWidth;
  // A stage that publishes its measured body (head to feet) is sized by that
  // body, so the fit sees the same figure in every pose (owner, 2026-11-02).
  const bodied = host.matches?.('[data-body-height-ratio]') ? host : host.querySelector?.('[data-body-height-ratio]');
  const bodyRatio = Number(bodied?.dataset.bodyHeightRatio || 0);
  if (bodyRatio > 0 && !bodied.matches('.painted-stage')) {
    return { boxHeight, visibleHeight: Math.max(1, boxHeight * bodyRatio), visibleWidth: Math.max(1, bodied.offsetWidth || boxWidth), footOffset: 0 };
  }
  const stage = host.matches?.('.painted-stage') && host.dataset.maximumWidthRatio
    ? host : host.querySelector(PAINTED_STAGE_SELECTOR);
  if (stage && !host.querySelector('.rendered-stage')) {
    const maximumWidthRatio = Number(stage.dataset.maximumWidthRatio || 0);
    // A directly mounted pilot previously used its box geometry. Keep those
    // same dimensions (including DOM rounding), adding only the edge reserve.
    return { boxHeight, visibleHeight: bodyRatio > 0 ? boxHeight * bodyRatio : stage === host ? boxHeight : boxHeight * Number(stage.dataset.idleHeightRatio || 1),
      visibleWidth: stage === host ? boxWidth : boxHeight * Number(stage.dataset.idleWidthRatio || boxWidth / boxHeight), footOffset: 0,
      ...(maximumWidthRatio > 0 ? { edgeWidth: boxHeight * maximumWidthRatio } : {}) };
  }
  const img = host.querySelector('.enemy-pose-idle, .painted-presentation, .facing > img');
  const bounds = img && imageBounds(img, refresh);
  if (!bounds) return { boxHeight, visibleHeight: boxHeight, visibleWidth: boxWidth, footOffset: 0 };
  const paintedEnemy = Boolean(img.dataset.artSource);
  const scale = paintedEnemy ? boxHeight / img.naturalHeight
    : Math.min(boxWidth / img.naturalWidth, boxHeight / img.naturalHeight);
  const ground = paintedEnemy ? paintedGround(img) : bounds.y1 + 1;
  const visibleHeight = Math.max(1, (ground - bounds.y0) * scale);
  // Reserve both sides of the centered canvas, including asymmetric weapons.
  const width = 2 * Math.max(img.naturalWidth / 2 - bounds.x0, bounds.x1 + 1 - img.naturalWidth / 2) * scale;
  return { boxHeight, visibleHeight, visibleWidth: Math.max(1, width),
    footOffset: paintedEnemy ? 0 : boxHeight - ((boxHeight - img.naturalHeight * scale) / 2 + ground * scale) };
}

// Painted canvases' boxes, remembered for the rest of the current task so the
// 30-50 reads a play makes (body, art, hit badge, overhead, HUD) are one layout
// read apiece per canvas instead of one each (the cache itself is frameMeasure's,
// shared with fx.js). Any caller that writes geometry (a sprite's zoom, margin or
// position) calls invalidateSpriteRects() around the write.
export function invalidateSpriteRects() { invalidateMeasures(); }
export const cachedCanvasRect = (canvas) => measure(canvas);

// Layout freeze (owner 2026-11-05: "their position and size should be fixed after combat starts"). The ink and body
// boxes below follow whatever pose is showing, so every HUD placed from them moved with each stance, swing and lunge.
// They are now measured once per layout and returned from then on, carried by their combatant's own frame so a
// pure move of the frame (nothing else) still moves them. A new key (viewport or form factor, the combatants alive, a
// sprite or frame size) is a real layout change and measures again. A measure taken while the art is still loading,
// or while the figure is mid-action, is returned but not kept, so the freeze never captures a transient.
const frozen = new Map();
const KINDS = { y: ['top', 'bottom', 'headY', 'feetY'], x: ['left', 'right'] };
export function clearFrozenSpriteGeometry() { frozen.clear(); }
function layoutKey(sprite, frame, frameBox) {
  const root = document.documentElement;
  const ids = [...(frame.closest('.field')?.querySelectorAll('.combatant:not(.dead)') || [])].map(node => node.dataset.eid);
  return [globalThis.innerWidth, globalThis.innerHeight, root.dataset.formFactor, root.dataset.displayAppearance, root.dataset.viewPreset,
    sprite.offsetWidth, sprite.offsetHeight, Math.round(frameBox.width), Math.round(frameBox.height), frame.dataset.formationCell, ids.join(','),
    // In formation the frame fills its cell (dy is always 0), so the fit places the figure with the stack's top and the
    // sprite's zoom; offsetWidth/Height ignore that zoom. A refit that changes either is a real layout change.
    frame.querySelector?.('.combatant-stack')?.style?.top ?? '', sprite.style?.zoom ?? '',
    sprite.querySelector?.(PAINTED_STAGE_SELECTOR)?.dataset.geometryRevision ?? ''].join('|');
}
// A figure mid-action or mid-recoil: act-* lunges, the hitflash/hit-heavy/wobble recoil (up to 22px of translateX), a stage
// reporting busy, or a stage with no busy getter whose element still has a finite animation running.
const MOTION_CLASS = /\b(act-|hitflash|hit-heavy|wobble)/;
function spriteInMotion(sprite, frame, stage) {
  if (stage?.busy || MOTION_CLASS.test(sprite.className) || MOTION_CLASS.test(frame.className || '')) return true;
  if (stage && !('busy' in stage)) {
    return Boolean(frame.getAnimations?.({ subtree: true }).some(a => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity));
  }
  return false;
}
function frozenBounds(sprite, kind, measureNow) {
  const frame = sprite.closest?.('.combatant');
  const eid = frame?.dataset.eid;
  if (!frame || !eid || !frame.isConnected) return measureNow();
  const box = cachedCanvasRect(frame), key = layoutKey(sprite, frame, box), slot = `${eid}:${kind}`;
  const known = frozen.get(slot);
  if (known && known.key === key) {
    const dx = box.left - known.left, dy = box.top - known.top, value = { ...known.value };
    for (const name of KINDS.x) if (Number.isFinite(value[name])) value[name] += dx;
    for (const name of KINDS.y) if (Number.isFinite(value[name])) value[name] += dy;
    return value;
  }
  const value = measureNow();
  const stage = stageFor(sprite);
  if (value.settled !== false && !spriteInMotion(sprite, frame, stage)) frozen.set(slot, { key, left: box.left, top: box.top, value });
  else frozen.delete(slot);
  return value;
}

/** The sprite box (physical px), frozen per layout: an action lunge or hit recoil never moves it. */
export function frozenSpriteBox(sprite) {
  return frozenBounds(sprite, 'box', () => { const r = sprite.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, settled: true }; });
}

// Current-pose ink, in physical screen pixels, frozen per layout. Formation fitting continues to
// use the stable idle envelope.
export function currentSpriteArtBounds(sprite, refresh = () => {}) {
  return frozenBounds(sprite, 'art', () => measureSpriteArtBounds(sprite, refresh));
}

function measureSpriteArtBounds(sprite, refresh) {
  const stage = stageFor(sprite);
  // A stage that publishes its neutral frame is measured by that frame in every pose.
  const painted = stage?.restArt || stage?.currentArt;
  if (painted) {
    const bounds = imageBounds(painted.image, refresh);
    if (bounds) {
      const rect = cachedCanvasRect(painted.canvas);
      const sx = rect.width / painted.canvas.width, sy = rect.height / painted.canvas.height;
      return { top: rect.top + (painted.top + bounds.y0 * painted.height / painted.image.naturalHeight) * sy,
        bottom: rect.top + (painted.top + (bounds.y1 + 1) * painted.height / painted.image.naturalHeight) * sy,
        left: rect.left + (painted.left + bounds.x0 * painted.width / painted.image.naturalWidth) * sx,
        right: rect.left + (painted.left + (bounds.x1 + 1) * painted.width / painted.image.naturalWidth) * sx, settled: true };
    }
  }
  const images = [...sprite.querySelectorAll('.pose-frame, .pose-previous, .painted-presentation, .defeated-frame, .facing > img')];
  const boxes = [];
  let settled = true;
  for (const img of images) {
    const style = getComputedStyle(img);
    const rect = img.getBoundingClientRect();
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 || !rect.width || !rect.height) continue;
    let hidden = false;
    for (let parent = img.parentElement; parent && parent !== sprite; parent = parent.parentElement) {
      const parentStyle = getComputedStyle(parent);
      if (parent.hidden || parentStyle.display === 'none' || parentStyle.visibility === 'hidden' || Number(parentStyle.opacity) === 0) { hidden = true; break; }
    }
    if (hidden) continue;
    if (img.closest('.defeated') && img.closest('.pose-stage')?.dataset.pose !== 'defeated') continue;
    const bounds = imageBounds(img, refresh);
    if (!bounds) { settled = false; boxes.push(rect); continue; }
    const scale = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
    boxes.push({ top: rect.top + (rect.height - img.naturalHeight * scale) / 2 + bounds.y0 * scale,
      bottom: rect.top + (rect.height - img.naturalHeight * scale) / 2 + (bounds.y1 + 1) * scale,
      left: rect.left + bounds.x0 * scale, right: rect.left + (bounds.x1 + 1) * scale });
  }
  if (!boxes.length) { const r = sprite.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, settled: false }; }
  return { top: Math.min(...boxes.map(box => box.top)), bottom: Math.max(...boxes.map(box => box.bottom)),
    left: Math.min(...boxes.map(box => box.left)), right: Math.max(...boxes.map(box => box.right)), settled };
}


// Semantic body geometry follows the displayed frame and its physical motion.
// Callers can distinguish assets awaiting landmarks from authored head/feet.
export function currentSpriteBodyBounds(sprite, refresh = () => {}) {
  return frozenBounds(sprite, 'body', () => measureSpriteBodyBounds(sprite, refresh));
}

function measureSpriteBodyBounds(sprite, refresh) {
  const stage = stageFor(sprite);
  // The getter reads a box: ask once, not twice.
  const authored = stage?.currentBody;
  if (authored) return authored;
  const current = stage?.restArt || stage?.currentArt;
  if (current?.body) return { ...projectBodyBounds(current.body, cachedCanvasRect(current.canvas), current.canvas.width, current.canvas.height), settled: true };
  const bounds = measureSpriteArtBounds(sprite, refresh);
  return { ...bounds, headY: bounds.top, feetY: bounds.bottom,
    bodyHeight: bounds.bottom - bounds.top, source: 'unregistered' };
}
