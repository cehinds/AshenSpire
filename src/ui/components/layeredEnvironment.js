import { LAYERED_CANVAS, LAYERED_SOURCES } from '../../content/layeredEnvironments.js';
import { backdropRules } from '../../content/generated/backdropRules.js';
import { ApplySceneBackdropOverride, BACKDROP_VISUAL_REFRESH_EVENT } from '../../model/combatBackdropOverrides.js';
import { layeredArtUrl } from '../layeredArt.js';
import { reducedMotionRequested } from '../motion.js';
import { ART_SOURCE_EVENT } from '../highResArt.js';
import '../liveOverlayBrowserHost.js';

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const recipes = new Map();
let sequence = 0;

/** Alpha bounds, rather than transparent image dimensions, own prop placement. */
export function layeredEnvironmentGeometry(scene, { width, height, groundY = height * .63, skyScaleFactor = 0.5, propScaleFactor = 0.5, skyLiftFraction = 0.05, groundScaleFactor = 0.6 }, sources = LAYERED_SOURCES) {
  if (!(width > 0 && height > 0)) return [];
  groundY = Math.max(1, Math.min(height - 1, groundY));
  const ground = sources[scene.layers.find(layer => layer.role === 'ground')?.asset];
  const horizon = ground?.medianCenterHorizonY * LAYERED_CANVAS.height / ground?.height;
  const line = Number.isFinite(horizon) ? horizon : LAYERED_CANVAS.height * .6;
  const scale = Math.max(width / LAYERED_CANVAS.width, groundY / line, (height - groundY) / (LAYERED_CANVAS.height - line));
  const origin = { x: (width - LAYERED_CANVAS.width * scale) / 2, y: groundY - line * scale };
  // Owner 2026-11-13: the ground's scale is set by covering the floor (75% of
  // the screen), which blew the sky and side props up with it. They now draw
  // at skyScaleFactor of the ground's scale (never below what covers the width
  // and the sky), standing on a horizon lifted by skyLiftFraction of the height.
  const skyHorizon = Math.max(1, groundY - height * skyLiftFraction);
  const skyScale = Math.max(width / LAYERED_CANVAS.width, skyHorizon / line, scale * skyScaleFactor);
  const skyOrigin = { x: (width - LAYERED_CANVAS.width * skyScale) / 2, y: skyHorizon - line * skyScale };
  // The ground keeps its horizon at groundY but is drawn at groundScaleFactor
  // of the cover scale (less upscaling, less blur). A vertically mirrored copy
  // continues it below its bottom edge, so the two together must still reach
  // the bottom of the screen and the plate must still span the width.
  const groundScale = Math.max(width / LAYERED_CANVAS.width,
    (height - groundY) / (2 * (LAYERED_CANVAS.height - line)), scale * groundScaleFactor);
  const groundOrigin = { x: (width - LAYERED_CANVAS.width * groundScale) / 2, y: groundY - line * groundScale };
  return scene.layers.map(layer => {
    const source = sources[layer.asset];
    const isLoop = layer.role === 'particles' || layer.motionMode === 'loop';
    if (layer.role === 'filter') return { layer, x: 0, y: 0, width, height };
    if (isLoop) {
      const dx = layer.loop?.speedX ?? layer.motion?.deltaSourcePixels?.x ?? 0;
      const dy = layer.loop?.speedY ?? layer.motion?.deltaSourcePixels?.y ?? 0;
      return {
        layer,
        x: -Math.max(0, dx) + (Number(layer.offsetX) || 0),
        y: -Math.max(0, dy) + (Number(layer.offsetY) || 0),
        width: width + Math.abs(dx),
        height: height + Math.abs(dy),
      };
    }
    if (layer.motionMode === 'fixed' && !source && layer.asset) {
      const s = Number(layer.scale) || 1;
      return {
        layer,
        x: (width * (1 - s)) / 2 + (Number(layer.offsetX) || 0),
        y: (height * (1 - s)) / 2 + (Number(layer.offsetY) || 0),
        width: width * s,
        height: height * s,
      };
    }
    if (layer.role === 'backdrop') return { layer, x: skyOrigin.x, y: skyOrigin.y, width: LAYERED_CANVAS.width * skyScale, height: LAYERED_CANVAS.height * skyScale };
    if (layer.role === 'ground') {
      const w = LAYERED_CANVAS.width * groundScale, h = LAYERED_CANVAS.height * groundScale;
      return { layer, x: groundOrigin.x, y: groundOrigin.y, width: w, height: h, mirror: { x: groundOrigin.x, y: groundOrigin.y + h, width: w, height: h } };
    }
    if (layer.role !== 'prop' || !source?.visibleBoundsAt32) return { layer, x: origin.x, y: origin.y, width: LAYERED_CANVAS.width * scale, height: LAYERED_CANVAS.height * scale };
    const [left, top, right, bottom] = source.visibleBoundsAt32;
    const p = layer.placement, w = right - left, h = bottom - top;
    const occlusion = (p.baseOcclusionPixels || 0) * (p.mode === 'side-framing' ? skyScale : scale);
    let s = height * p.heightFraction / h, x, y;
    if (p.mode === 'side-framing') {
      s *= propScaleFactor;
      x = width * p.innerEdgeU - (p.side === 'left' ? right : left) * s;
    }
    else {
      s = Math.min(s, width * p.visibleWidthFraction / w);
      if (p.mode !== 'floor-surface') s = Math.min(s, Math.max(1, groundY + occlusion - 12) / h);
      else s = Math.min(s, (height - groundY) / h);
      x = width * p.anchorU - (left + right) / 2 * s;
    }
    y = p.mode === 'floor-surface' ? height * p.anchorV - (top + bottom) / 2 * s
      : (p.mode === 'side-framing' ? skyHorizon : groundY) + occlusion - bottom * s;
    if (!p.intentionalViewportCrop) {
      x = Math.max(-left * s, Math.min(width - right * s, x));
      y = Math.max((p.mode === 'floor-surface' ? groundY : 0) - top * s, Math.min(height - bottom * s, y));
    }
    return { layer, x, y, width: source.width * s, height: source.height * s };
  });
}

export function layeredEnvironmentHtml(scene) {
  const key = String(++sequence);
  recipes.set(key, scene);
  // Bound cached recipes across repeated combat mounts; live nodes retain their recipe below.
  if (recipes.size > 64) recipes.delete(recipes.keys().next().value);
  const isLoopLayer = (layer) => layer.role === 'particles' || layer.motionMode === 'loop';
  const isForegroundLayer = (layer) => layer.stack === 'foreground'
    || (layer.stack !== 'rear' && ['filter', 'particles'].includes(layer.role));
  const resolveAsset = (asset) => (String(asset || '').startsWith('data:') ? asset : layeredArtUrl(asset));
  const image = (layer, index) => {
    const loop = isLoopLayer(layer);
    const cls = `layered-environment-layer${loop ? ' layered-particles layered-loop' : ''}${layer.motionMode === 'parallax' ? ' layered-parallax' : ''}`;
    const url = resolveAsset(layer.asset);
    return `<${loop ? 'div' : 'img'} class="${cls}" data-layer-index="${index}" data-role="${escape(layer.role)}" data-motion="${escape(layer.motionMode || '')}" data-placement="${escape(layer.placement?.mode || '')}" ${loop ? `data-layer-asset="${escape(layer.asset)}" style="background-image:url('${escape(url)}')"` : `src="${escape(url)}" alt="" draggable="false" onerror="this.hidden=true"`}>${loop ? '</div>' : ''}`;
  };
  const mirror = (layer, i) => image(layer, i).replace('class="layered-environment-layer', 'data-mirror="true" class="layered-environment-layer');
  const rear = scene.layers.map((layer, i) => !isForegroundLayer(layer)
    ? image(layer, i) + (layer.role === 'ground' && !isLoopLayer(layer) ? mirror(layer, i) : '') : '').join('');
  const effects = scene.layers.map((layer, i) => isForegroundLayer(layer) ? image(layer, i) : '').join('');
  return `<div class="backdrop environment-backdrop layered-environment" data-layered-key="${key}" data-scene="${escape(scene.id)}" aria-hidden="true">${rear}</div><div class="layered-environment-effects" data-layered-effects="${key}" aria-hidden="true">${effects}</div>`;
}

export function fitLayeredEnvironment(backdrop, options) {
  // Hidden screens report zero client dimensions during transitions. Keep the
  // last painted geometry until the existing resize lifecycle supplies a box.
  if (!Number.isFinite(options?.width) || !Number.isFinite(options?.height)
    || options.width <= 0 || options.height <= 0) return null;
  const scene = backdrop.layeredRecipe || recipes.get(backdrop.dataset.layeredKey);
  if (!scene) return null;
  backdrop.layeredRecipe = scene;
  const effects = backdrop.parentElement?.querySelector(`[data-layered-effects="${backdrop.dataset.layeredKey}"]`);
  const vp = scene.viewport;
  const effectiveOptions = vp
    ? { ...options, groundY: options.height * (1 - (Number(vp.floorPercent) || 75) / 100) }
    : options;
  const geometry = layeredEnvironmentGeometry(scene, effectiveOptions);
  if (vp) {
    const topPct = (vp.y * 100).toFixed(2);
    const leftPct = (vp.x * 100).toFixed(2);
    const rightPct = (Math.max(0, 1 - vp.x - vp.width) * 100).toFixed(2);
    const bottomPct = (Math.max(0, 1 - vp.y - vp.height) * 100).toFixed(2);
    const clip = `inset(${topPct}% ${rightPct}% ${bottomPct}% ${leftPct}%)`;
    backdrop.style.clipPath = clip;
    if (effects) effects.style.clipPath = clip;
  }
  for (const root of [backdrop, effects].filter(Boolean)) {
    for (const node of root.querySelectorAll('[data-layer-index]')) {
      const box = geometry[Number(node.dataset.layerIndex)];
      if (!box) continue;
      const grade = box.layer.previewAmbientGrade;
      const isLoop = box.layer.role === 'particles' || box.layer.motionMode === 'loop';
      if (isLoop) {
        const motion = box.layer.motion;
        const loop = box.layer.loop;
        node.style.setProperty('--layered-weather-duration', `${loop?.durationMs ?? motion?.durationMs ?? 24000}ms`);
        node.style.setProperty('--layered-weather-dx', `${loop?.speedX ?? motion?.deltaSourcePixels?.x ?? 0}px`);
        node.style.setProperty('--layered-weather-dy', `${loop?.speedY ?? motion?.deltaSourcePixels?.y ?? 0}px`);
        node.style.setProperty('--layered-weather-tile', `${loop?.tileSize ?? box.layer.tileSizeSourcePixels ?? 1024}px`);
        const repeatMode = loop
          ? (loop.repeatX && loop.repeatY ? 'repeat' : loop.repeatX ? 'repeat-x' : loop.repeatY ? 'repeat-y' : 'no-repeat')
          : 'repeat';
        node.style.backgroundRepeat = repeatMode;
      }
      const place = node.dataset.mirror === 'true' && box.mirror ? box.mirror : box;
      const extraX = Number(box.layer.offsetX) || 0;
      const extraY = Number(box.layer.offsetY) || 0;
      const layerScale = Number(box.layer.scale) || 1;
      const zoomScale = (vp?.zoom || 1) * layerScale;
      const isParallax = box.layer.motionMode === backdropRules.motionModes.parallax;
      if (isParallax) {
        node.dataset.parallaxDepth = String(Number(box.layer.parallaxDepth) || 0);
      } else {
        delete node.dataset.parallaxDepth;
      }
      const parallaxTx = isParallax
        ? `translate3d(var(${backdropRules.parallax.cssVarX}, 0px), var(${backdropRules.parallax.cssVarY}, 0px), 0)`
        : '';
      const mirrorTx = place === box ? '' : 'scaleY(-1)';
      Object.assign(node.style, {
        left: `${place.x + (isLoop ? 0 : extraX)}px`,
        top: `${place.y + (isLoop ? 0 : extraY)}px`,
        width: `${place.width * (isLoop ? 1 : zoomScale)}px`,
        height: `${place.height * (isLoop ? 1 : zoomScale)}px`,
        opacity: String(box.layer.opacity ?? 1),
        filter: grade ? `brightness(${grade.brightness}) saturate(${grade.saturation})` : '',
        transform: [parallaxTx, mirrorTx].filter(Boolean).join(' '),
      });
    }
  }
  backdrop.dataset.sceneFit = 'layered';
  backdrop.dataset.floorTop = String(options.groundY);
  return geometry;
}

/** Art, active combat parallax sway, live Studio hot-reload, and reduced-motion listeners. */
export function wireLayeredEnvironment(combat) {
  const effects = combat?.querySelector('.layered-environment-effects');
  const backdrop = combat?.querySelector('.layered-environment');
  if (!effects) return () => {};
  const parallaxCfg = backdropRules.parallax;
  const resetParallax = () => {
    for (const root of [backdrop, effects].filter(Boolean)) {
      for (const node of root.querySelectorAll('[data-parallax-depth]')) {
        node.style.setProperty(parallaxCfg.cssVarX, '0px');
        node.style.setProperty(parallaxCfg.cssVarY, '0px');
      }
    }
  };
  const onPointerMove = (event) => {
    if (reducedMotionRequested() || document.body?.dataset?.effects === parallaxCfg.effectsOffValue) {
      resetParallax();
      return;
    }
    const rect = combat.getBoundingClientRect?.();
    if (!rect || !rect.width || !rect.height) return;
    const normX = ((event.clientX - rect.left) / rect.width) * parallaxCfg.pointerScale - parallaxCfg.centerOffset;
    const normY = ((event.clientY - rect.top) / rect.height) * parallaxCfg.pointerScale - parallaxCfg.centerOffset;
    for (const root of [backdrop, effects].filter(Boolean)) {
      for (const node of root.querySelectorAll('[data-parallax-depth]')) {
        const depth = Number(node.dataset.parallaxDepth) || 0;
        const dx = (normX * depth * parallaxCfg.maxShiftPx).toFixed(2);
        const dy = (normY * depth * parallaxCfg.maxShiftPx * parallaxCfg.verticalRatio).toFixed(2);
        node.style.setProperty(parallaxCfg.cssVarX, `${dx}px`);
        node.style.setProperty(parallaxCfg.cssVarY, `${dy}px`);
      }
    }
  };
  const onVisualRefresh = () => {
    if (!backdrop?.layeredRecipe) return;
    const baseScene = backdrop.layeredBaseRecipe || backdrop.layeredRecipe;
    backdrop.layeredBaseRecipe = baseScene;
    backdrop.layeredRecipe = ApplySceneBackdropOverride(baseScene);
    const rect = combat.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0) {
      fitLayeredEnvironment(backdrop, { width: rect.width, height: rect.height });
    }
  };
  const reconcile = () => {
    const reduced = reducedMotionRequested();
    effects.dataset.reducedMotion = String(reduced);
    if (reduced) resetParallax();
  };
  const refreshArt = () => {
    for (const node of effects.querySelectorAll('[data-layer-asset]')) {
      node.style.backgroundImage = `url(${JSON.stringify(layeredArtUrl(node.dataset.layerAsset))})`;
    }
  };
  const media = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const observer = new MutationObserver(reconcile);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-effects'] });
  media?.addEventListener('change', reconcile);
  document.addEventListener(ART_SOURCE_EVENT, refreshArt);
  combat.addEventListener?.('pointermove', onPointerMove);
  combat.addEventListener?.('pointerleave', resetParallax);
  globalThis.window?.addEventListener?.(BACKDROP_VISUAL_REFRESH_EVENT, onVisualRefresh);
  reconcile();
  refreshArt();
  return () => {
    observer.disconnect();
    media?.removeEventListener('change', reconcile);
    document.removeEventListener(ART_SOURCE_EVENT, refreshArt);
    combat.removeEventListener?.('pointermove', onPointerMove);
    combat.removeEventListener?.('pointerleave', resetParallax);
    globalThis.window?.removeEventListener?.(BACKDROP_VISUAL_REFRESH_EVENT, onVisualRefresh);
  };
}
