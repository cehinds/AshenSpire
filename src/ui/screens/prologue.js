import { UiPaint } from '../../content/uiPaint.js';
import { matchViewMedia } from '../viewViewport.js';
import { prologueSceneMs, prologueTransitionMs } from '../../model/prologueTiming.js';
import { paintPrologueCharacter, placePrologueCharacter } from '../prologueCharacter.js';
import { el, button, openModal } from '../kit/index.js';
import { prologueArtwork } from '../assets.js';
import { builtInFor, currentArtUrl, refreshMountedArt, ART_SOURCE_EVENT } from '../highResArt.js';
import { topVeil } from '../components/veil.js';
import { prologueConfig, prologueCopy, prologueTint, prologueDestination, prologueSequence, prologueResumePosition, prologueSceneArt, prologueBoxBackground, prologueStaging, PROLOGUE_DEFAULTS, PROLOGUE_LAYOUT, PROLOGUE_LAYOUTS } from '../../model/prologue.js';
import { t } from '../strings.js';

/**
 * cameraFrames(stage, scene) → the drift a scene holds on, or null for still.
 *
 * `auto` is the rule the opening shipped with — a slow push zooms in, and
 * nothing else moves — kept as a value rather than as the absence of one, so a
 * scene can say "held still" and mean it while the opening still pushes.
 */
function cameraFrames(stage, scene) {
  const amount = Number(stage.cameraAmount) || 0;
  const move = stage.camera === 'auto' ? (scene.effect === 'push' ? 'in' : 'none') : stage.camera;
  if (!amount || !move || move === 'none') return null;
  const zoom = 1 + amount / 100;
  // A pan has to zoom a little first, or it drags the plate's edge into frame.
  const pan = (x, y) => [
    { transform: `scale(${zoom}) translate(${-x / 2}%, ${-y / 2}%)` },
    { transform: `scale(${zoom}) translate(${x / 2}%, ${y / 2}%)` },
  ];
  if (move === 'in') return [{ transform: 'scale(1)' }, { transform: `scale(${zoom})` }];
  if (move === 'out') return [{ transform: `scale(${zoom})` }, { transform: 'scale(1)' }];
  if (move === 'left') return pan(amount, 0);
  if (move === 'right') return pan(-amount, 0);
  if (move === 'up') return pan(0, amount);
  if (move === 'down') return pan(0, -amount);
  return null;
}

/**
 * The reveal is a CLIP OVER FINISHED TEXT, not text typed into the DOM.
 *
 * The narration is written once and in full; the part not yet reached is drawn
 * in transparent ink. It stays in the document and in the accessibility tree,
 * so a screen reader is never made to wait for a typewriter; the paragraph never
 * reflows as words arrive; a pause, a rotation or a tab switch resumes mid-word
 * without re-typing; and reduced motion is one branch: show everything.
 */
function revealSteps(text, stage) {
  const speed = Math.max(1, Number(stage.revealSpeed) || 45);
  if (stage.reveal === 'typewriter') return { total: text.length, msPer: 1000 / speed };
  if (stage.reveal === 'lines') return { total: text.split('\n').length, msPer: 10000 / speed, lines: true };
  return null;
}

// The dials that change how much room a caption's words take: written on the
// frame for the scene on screen, and on the fit's probe for every other scene.
const CAPTION_DIALS = [
  ['--prologue-title-scale', 'titleScale'],
  ['--prologue-speaker-scale', 'speakerScale'],
  ['--prologue-line-height', 'lineHeight'],
  ['--prologue-letter-spacing', 'letterSpacing', value => `${value}em`],
  ['--prologue-measure', 'textMaxWidth', value => `${value}ch`],
  ['--prologue-font', 'textFont', value => `var(--font-${value === 'display' ? 'display' : 'body'})`],
  ['--prologue-box-padding', 'boxPadding', value => `${value}rem`],
  ['--prologue-box-border', 'boxBorderWidth', value => `${value}px`],
];

// One renderer serves both the real opening and the settings preview. Its only
// writes are explicit callbacks; previewing cannot create a run or consume RNG.
export function mountPrologue(host, {settings = {}, run = {}, startScene = 0, preview = false, editorPreview = false, forceLayout = null, audio = null, onScene = () => {}, onFinish = () => {}, onSettings} = {}) {
  const config = prologueConfig(settings), p = config.presentation;
  const classId = run.class || p.previewClass;
  const destination = prologueDestination(run);
  const portrait = matchViewMedia(`(max-width: ${PROLOGUE_LAYOUT.sizing.mobileBreakpoint}px) and (orientation: portrait)`);
  const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
  const root = el('section',{class:'prologue-screen', 'aria-label':t('prologue.aria')});
  const stage = el('div',{class:'prologue-stage','aria-hidden':'true'});
  const title = el('h1',{class:'prologue-title'});
  const speaker = el('p',{class:'prologue-speaker'});
  const dialogue = el('p',{class:'prologue-dialogue'});
  const location = el('p',{class:'prologue-location'});
  const progress = el('p',{class:'prologue-progress','aria-live':'off'});
  const next = button({label:config.labels.continue,weight:'primary'});
  const pause = button({label:config.labels.pause});
  const skip = button({label:preview ? config.labels.close : config.labels.skip});
  next.dataset.prologueAction = 'continue';
  pause.dataset.prologueAction = 'pause';
  skip.dataset.prologueAction = 'skip';
  // Pause and Skip share one slot so Continue can stand alone in the middle
  // of the band, whatever the counter beside it measures (owner, 2026-11-02).
  const aux = el('div',{class:'prologue-controls-aux'},[pause,skip]);
  const controls = el('div',{class:'prologue-controls'},[aux,next]);
  const caption = el('div',{class:'prologue-caption'},[title,speaker,dialogue,location]);
  // THE BUTTONS BELONG TO THE FRAME. They used to live inside the caption, so a
  // wireframe that floats the words into the middle of the picture floated
  // Continue into the middle with them (owner, with a screenshot). They stand
  // in a band along the bottom of the screen — under the words, but not part of
  // them — unless the owner asks for them back under the text.
  const inText = p.controlsPosition === 'text';
  const bar = el('div',{class:'prologue-bar'},[progress,controls]);
  if (inText) caption.append(progress,controls);
  root.append(stage,caption); if (!inText) root.append(bar);
  root.classList.toggle('prologue-controls-text',inText);
  bar.classList.toggle('prologue-bar-centered',!inText && !['left','right'].includes(p.controlsAlign));
  root.classList.add(`prologue-controls-${['compact','normal','large'].includes(p.controlsSize) ? p.controlsSize : 'normal'}`);
  root.style.setProperty('--prologue-controls-align',{left:'flex-start',right:'flex-end'}[p.controlsAlign] || 'center');
  pause.hidden = p.showPause === false;
  // `skip` doubles as the preview's Close, which is not the player-facing skip
  // the setting is about.
  skip.hidden = !preview && p.showSkip === false;
  if (editorPreview) {
    root.classList.add('prologue-editor-still');
    controls.hidden = true;
    progress.hidden = true;
  }
  host.replaceChildren(root);
  // THE STAGING IS WRITTEN AS CSS CUSTOM PROPERTIES, and written again for each
  // scene: a scene that keeps its own staging (prologueStaging) answers every
  // one of these for itself, so one scene may letterbox while the rest fill the
  // frame. The classes say which wireframe is standing; the properties fill it
  // in; both are re-applied on entry rather than once at mount.
  // A DIAL IS WRITTEN ONLY WHEN IT IS TURNED. Writing every property on every
  // scene made the stylesheet's own defaults unreachable — and some of those
  // defaults are the player's, not ours: `.prologue-title{color:var(--gold)}`
  // follows the accent theme, and a hex the owner never chose was overwriting
  // crimson with gold. It also forced a filter and a backdrop pipeline on a
  // full-viewport plate for a profile that had touched nothing.
  const shipped = PROLOGUE_DEFAULTS.presentation;
  const dial = (node, name, value, key, format = String) => {
    if (value === undefined || value === shipped[key]) node.style.removeProperty(name);
    else node.style.setProperty(name, format(value));
  };
  // THE WORDS FIT THE BAND (owner, 2026-10-02). A fixed-height caption used to
  // scroll its longest narration on a short frame, and a scene that advances on
  // its own leaves no time to scroll it. So every scene in this opening is set
  // in a hidden copy of the caption, and the text takes the largest size, one
  // size for every scene and never above the chosen one, at which the longest
  // still fits. It is measured again whenever the frame changes size. Smaller
  // than MIN_DIALOGUE_PX on the glass the words stop being readable, so a frame
  // too short for that (a phone on its side) keeps that size and scrolls.
  const MIN_DIALOGUE_PX = 12;
  const SKIP_AFTER_MS = 600;
  let currentStage = null, fit = 1, fitKey = '';
  // On a short landscape screen the caption layout is a side panel (the
  // stylesheet's max-height:500px fallback): it fills its column, so there is
  // no band to fit. The editor's phone preview stays one column in any window.
  const shortLandscape = matchViewMedia('(max-height:500px) and (orientation:landscape)');
  const fixedCaption = stage => stage.captionFixedHeight === true
    && (stage.layout === 'letterbox' || (stage.layout === 'caption' && !(shortLandscape.matches && !root.closest('.pse-phone'))));
  function measureFit() {
    const scenes = order.map(index => config.scenes[index])
      .map((scene, at) => ({at, stage: prologueStaging(config,scene), copy: prologueCopy(scene,config,{classId,name:run.customization?.name,location:destination.name})}))
      .filter(({stage}) => fixedCaption(stage));
    if (!scenes.length) return 1;
    // The probe stands in a hidden copy of the FRAME, so each scene's wireframe
    // classes (the box, which takes the side padding and the border with it)
    // reach it the way they reach the real caption. The copy is the frame's
    // SIBLING, the same size, not its child: inside it, the live scene's own
    // classes would reach the probe too.
    const frame = el('div',{class:root.className,'aria-hidden':'true'});
    Object.assign(frame.style,{position:'fixed',left:'0',top:'0',width:`${root.offsetWidth}px`,height:`${root.offsetHeight}px`,minHeight:'0',visibility:'hidden',pointerEvents:'none',zIndex:'-1'});
    const probe = caption.cloneNode(true);
    frame.append(probe);
    root.after(frame);
    const [t,sp,d,l,pr] = ['.prologue-title','.prologue-speaker','.prologue-dialogue','.prologue-location','.prologue-progress'].map(selector => probe.querySelector(selector));
    // Continue is the last control, and on the last scene it reads Set forth.
    const forward = probe.querySelector('.prologue-controls')?.lastElementChild;
    const fits = factor => scenes.every(({at,stage,copy}) => {
      // Each scene in its OWN staging: a scene may keep a taller band, more
      // padding or no title, and the frame holds only the one on screen.
      probe.style.setProperty('--prologue-text-scale', String((stage.textScale ?? 1) * factor));
      probe.style.setProperty('--prologue-caption-vh', String(Number(stage.captionHeightVh) || 18));
      // A dial at its shipped value is the stylesheet's own default, which
      // `initial` reaches past whatever the frame carries for the scene on screen.
      for (const [name, key, format = String] of CAPTION_DIALS) {
        probe.style.setProperty(name, stage[key] === undefined || stage[key] === shipped[key] ? 'initial' : format(stage[key]));
      }
      for (const name of Object.keys(PROLOGUE_LAYOUTS)) frame.classList.toggle(`prologue-layout-${name}`, name === stage.layout);
      frame.classList.toggle('prologue-fixed-caption', true);
      frame.classList.toggle('prologue-has-box', stage.textBox !== false);
      frame.classList.toggle('prologue-box-hidden', stage.textBox !== false && stage.textBoxVisible === false);
      t.hidden = stage.titleVisible === false; sp.hidden = stage.speakerVisible === false;
      t.textContent = copy.title; sp.textContent = copy.speaker; d.textContent = copy.text; l.textContent = copy.location;
      l.hidden = !copy.location || stage.locationVisible === false;
      // With the controls under the words, the counter is in the band too.
      if (pr) {
        pr.hidden = editorPreview || stage.progressStyle === 'hidden';
        if (stage.progressStyle === 'dots') pr.replaceChildren(...order.map(() => el('span',{class:'prologue-dot'})));
        else pr.textContent = `${order.length} / ${order.length}`;
      }
      if (forward) forward.textContent = at === order.length - 1 ? config.labels.setForth : config.labels.continue;
      return probe.scrollHeight <= probe.clientHeight;
    });
    // On-screen pixels, not CSS ones: the page may be zoomed.
    probe.style.setProperty('--prologue-text-scale', '1');
    const glass = probe.getBoundingClientRect().height / (probe.offsetHeight || 1);
    const base = (parseFloat(getComputedStyle(d).fontSize) || 18) * (glass || 1);
    // The floor is the size ON SCREEN, so a scene set smaller stops sooner.
    const floor = Math.min(1, Math.max(...scenes.map(({stage}) => MIN_DIALOGUE_PX / (base * (Number(stage.textScale) || 1)))));
    let best = 1;
    if (!fits(1)) {
      let lo = floor, hi = 1;
      for (let step = 0; step < 8; step++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
      best = lo;
    }
    frame.remove();
    return best;
  }
  // What the fit depends on: the frame's size (offset sizes count a scrollbar
  // in, so one appearing after a refit is not itself a resize that refits
  // again) and the player's text size, which moves every rem without moving
  // the frame — and every other display setting written on <html> or <body>
  // (readable headings swap the typeface by a class), named by their classes
  // and inline style.
  const fitMetrics = () => [`${root.offsetWidth}x${root.offsetHeight}`, getComputedStyle(document.documentElement).fontSize,
    ...[document.documentElement, document.body].flatMap(node => [node.className, node.style.cssText])].join('|');
  function captionFit() {
    if (!root.isConnected || !root.offsetWidth || !root.offsetHeight) return 1;
    const key = fitMetrics();
    if (key !== fitKey) { fit = measureFit(); fitKey = key; }
    return fit;
  }
  const refit = () => { fitKey = ''; if (currentStage && !stopped) applyStaging(currentStage); };
  // Fixed height, not fixedCaption(): turning a phone onto its side swaps the
  // band for a panel, and the words must leave the fitted size behind.
  // It compares against what it last saw, not against fitKey: a panel stage is
  // never measured, so fitKey would never catch up and every callback would
  // re-stage the scene.
  let seen = '';
  const changed = () => {
    if (currentStage?.captionFixedHeight !== true) return;
    const key = fitMetrics();
    if (key !== seen) { seen = key; refit(); }
  };
  const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(changed) : null;
  resized?.observe(root);
  // Text size is written on <html> (UI size and readable headings on <body>)
  // from Settings, which the opening can open over itself; none resizes the frame.
  const restyled = typeof MutationObserver === 'function' ? new MutationObserver(changed) : null;
  for (const node of [document.documentElement, document.body]) restyled?.observe(node,{attributes:true,attributeFilter:['style','class']});
  document.fonts?.ready?.then(refit);
  function applyStaging(stage) {
    for (const name of Object.keys(PROLOGUE_LAYOUTS)) root.classList.toggle(`prologue-layout-${name}`, name === stage.layout);
    caption.dataset.position = String(stage.textPosition || 'bottom-center');
    root.classList.toggle('prologue-has-box', stage.textBox !== false);
    root.classList.toggle('prologue-box-hidden', stage.textBox !== false && stage.textBoxVisible === false);
    root.classList.toggle('prologue-fixed-caption', stage.captionFixedHeight === true);
    root.classList.toggle('prologue-banner-box', stage.bannerBox !== false);
    root.classList.toggle('prologue-outlined', stage.textOutline === true && Number(stage.textOutlineWidth) > 0);
    currentStage = stage;
    root.style.setProperty('--prologue-text-scale', String((stage.textScale ?? 1) * (fixedCaption(stage) ? captionFit() : 1)));
    root.style.setProperty('--prologue-text-align', stage.textAlign || 'center');
    root.style.setProperty('--prologue-box', prologueBoxBackground(stage));
    root.style.setProperty('--prologue-caption-vh', String(Number(stage.captionHeightVh) || 18));
    const bannerHex = /^#([0-9a-f]{6})$/i.exec(stage.bannerBoxColor || UiPaint.prologue.bannerHex)?.[1] || UiPaint.prologue.bannerHex.slice(1);
    const bannerRgb = [0, 2, 4].map(index => parseInt(bannerHex.slice(index, index + 2), 16));
    root.style.setProperty('--prologue-banner-box', `rgba(${bannerRgb.join(',')},${Math.max(0, Math.min(1, Number(stage.bannerBoxOpacity ?? 1)))})`);
    root.style.setProperty('--prologue-outline-color', stage.textOutlineColor || UiPaint.prologue.textOutlineColor);
    root.style.setProperty('--prologue-outline-width', `${Number(stage.textOutlineWidth) || 0}px`);
    // BARE NUMBERS, because a percentage margin measures the container's WIDTH
    // on both axes — 40% "top and bottom" was 40% of the width, which pushed
    // the plate off a wide screen. The stylesheet multiplies them by container
    // query units, so each axis measures the axis it names.
    root.style.setProperty('--prologue-inset-x', String(Number(stage.textInsetX) || 0));
    root.style.setProperty('--prologue-inset-y', String(Number(stage.textInsetY) || 0));
    // Fit, focus and scale go through custom properties rather than inline style
    // on the image, so a wireframe that must letterbox (which is a fact about the
    // frame, not about this setting) can still override the fit in CSS.
    // The words, part by part.
    dial(root, '--prologue-title-color', stage.titleColor, 'titleColor');
    dial(root, '--prologue-speaker-color', stage.speakerColor, 'speakerColor');
    dial(root, '--prologue-dialogue-color', stage.dialogueColor, 'dialogueColor');
    dial(root, '--prologue-location-color', stage.locationColor, 'locationColor');
    for (const [name, key, format] of CAPTION_DIALS) dial(root, name, stage[key], key, format);
    // The container, in detail.
    dial(root, '--prologue-box-radius', stage.boxRadius, 'boxRadius', value => `${value}px`);
    dial(root, '--prologue-box-border-color', stage.boxBorderColor, 'boxBorderColor');
    // A backdrop filter is a compositing pipeline; at zero it is written away
    // entirely rather than left as a no-op blur over the whole caption.
    dial(root, '--prologue-box-backdrop', stage.boxBlur, 'boxBlur', value => `blur(${value}px)`);
    title.hidden = stage.titleVisible === false;
    speaker.hidden = stage.speakerVisible === false;
    progress.hidden = editorPreview || stage.progressStyle === 'hidden';
  }
  // THE PICTURE IS THE PLATE'S, and it is written on the plate rather than on
  // the frame: the two plates overlap for the length of a crossfade, and a
  // property on the frame reached the OUTGOING one too — so a scene that
  // mirrors or blurs its artwork flipped the scene before it in a single frame
  // and then faded over the result.
  function applyPlate(plate, stage) {
    const picture = ['imageBrightness','imageContrast','imageSaturation','imageBlur'];
    const filtered = picture.some(key => stage[key] !== shipped[key]);
    if (filtered) plate.style.setProperty('--prologue-filter', `brightness(${stage.imageBrightness ?? 1}) contrast(${stage.imageContrast ?? 1}) saturate(${stage.imageSaturation ?? 1}) blur(${Number(stage.imageBlur) || 0}px)`);
    dial(plate, '--prologue-flip', stage.imageFlip, 'imageFlip', value => value === true ? '-1' : '1');
    dial(plate, '--prologue-vignette', stage.vignette, 'vignette');
    dial(plate, '--prologue-backdrop', stage.backdropColor, 'backdropColor');
    dial(plate, '--prologue-letterbox', stage.letterboxColor, 'letterboxColor');
    // Fit, focus and scale go through custom properties rather than inline style
    // on the image, so a wireframe that must letterbox (which is a fact about the
    // frame, not about this setting) can still override the fit in CSS.
    dial(plate, '--prologue-fit', stage.imageFit, 'imageFit');
    if (stage.imageFocusX !== shipped.imageFocusX || stage.imageFocusY !== shipped.imageFocusY) {
      plate.style.setProperty('--prologue-focus', `${stage.imageFocusX ?? 50}% ${stage.imageFocusY ?? 50}%`);
    }
    dial(plate, '--prologue-scale', stage.imageScale, 'imageScale');
  }
  // The scenes play in the configured ORDER, over the configured SUBSET; the
  // numbers below stay indices into the authored list, which is what a paused
  // run recorded and what every setting key is named for.
  const order = editorPreview ? [Math.max(0, Math.min(config.scenes.length - 1, startScene))] : prologueSequence(config);
  // A run paused on a scene since switched off resumes on the next scene still
  // in the opening (prologueResumePosition), rather than on one it has watched.
  let position = editorPreview ? 0 : prologueResumePosition(config,Math.max(0,Math.min(config.scenes.length-1,startScene)));
  let sceneIndex = order[position], elapsed = 0;
  let skipOpenAt = 0, stopped = false, paused = false, loading = false, serial = 0, last = 0, raf = 0;
  let animations = [], previous = null, reveal = null, delayMs = 0;
  const reduced = () => editorPreview || p.reduceMotion || settings.reducedMotion === true || document.body.classList.contains('reduced-motion') || prefersStill.matches;
  const ownerVeil = root.closest('.modal-veil');
  const blocked = () => document.hidden || (topVeil() && topVeil() !== ownerVeil);
  const transitionMs = (scene,stage) => prologueTransitionMs(scene,stage,reduced());
  function cleanup() {
    if (stopped) return;
    stopped = true; serial++; cancelAnimationFrame(raf);
    resized?.disconnect(); restyled?.disconnect();
    animations.forEach(a=>a.cancel());
    portrait.removeEventListener('change',rotate);
    document.removeEventListener('visibilitychange',visibility);
    document.removeEventListener(ART_SOURCE_EVENT,repaintActor);
    document.removeEventListener('keydown',anyKeySkips,true);
    root.removeEventListener('click',anyClickSkips,true);
  }
  // ANY KEY, CLICK OR TAP LEAVES THE OPENING once its first scene has been on
  // screen for SKIP_AFTER_MS (way-in brief W2-D): the Skip button is still
  // there, but the player no longer has to find it. Pause keeps
  // its own meaning; the real opening only (never the settings preview).
  function skipReady() { return !preview && !editorPreview && !stopped && skipOpenAt > 0 && performance.now() >= skipOpenAt && !blocked(); }
  function anyKeySkips(event) {
    if (!skipReady() || event.repeat || ['Shift','Control','Alt','Meta','Tab','CapsLock','Escape'].includes(event.key)) return;
    if (event.target === pause) return;
    event.preventDefault(); event.stopPropagation();
    finish('skipped');
  }
  function anyClickSkips(event) {
    if (!skipReady() || event.target === pause) return;
    event.preventDefault(); event.stopPropagation();
    finish('skipped');
  }
  function finish(reason) { if (stopped) return; cleanup(); onFinish(reason); }
  // The character painting, at whatever tier assetUrl() names now (ready()
  // retries a missing high-res painting with the built-in art).
  async function characterSource() {
    const source = new Image(); source.src = prologueArtwork(classId);
    await ready(source);
    return source;
  }
  // Art quality changed while this scene is up (Settings opened from the
  // pause): the canvas holds pixels, not a URL, so repaint it.
  let mountedActor = null, repaints = 0;
  async function repaintActor() {
    const mounted = mountedActor, request = ++repaints;
    if (!mounted || stopped || mounted.token !== serial) return;
    const source = await characterSource();
    // A later change (Local, then back to Built-in) owns the canvas now.
    if (request !== repaints) return;
    if (stopped || mountedActor !== mounted || mounted.token !== serial || !source.naturalWidth) return;
    paintPrologueCharacter(mounted.actor,source,p.shadowStrength);
  }
  function togglePause() { paused = !paused; last = 0; pause.textContent = paused ? config.labels.resume : config.labels.pause; }
  function visibility() { last = 0; }
  function rotate() { showScene(position,{resumeAt:elapsed,notify:false}); }
  function paintDelay(at) { caption.classList.toggle('prologue-text-waiting', at < delayMs && !reduced()); }
  function startReveal(text, stage) {
    const steps = revealSteps(text, stage);
    if (!steps || reduced()) { dialogue.textContent = text; return null; }
    const said = el('span',{class:'prologue-said'});
    const unsaid = el('span',{class:'prologue-unsaid'});
    dialogue.replaceChildren(said,unsaid);
    const split = count => {
      if (!steps.lines) return count;
      const lines = text.split('\n');
      return lines.slice(0,count).join('\n').length + (count && count < lines.length ? 1 : 0);
    };
    const paint = (at, still) => {
      const reached = still ? steps.total : Math.min(steps.total, Math.floor(at / steps.msPer));
      const cut = split(reached);
      if (said.textContent.length === cut) return;
      said.textContent = text.slice(0,cut);
      unsaid.textContent = text.slice(cut);
    };
    said.textContent = ''; unsaid.textContent = text;
    paint(0,false);
    return paint;
  }
  async function ready(image) {
    // Missing art must not strand a new run. Keep readable text and controls.
    // The plate is still detached here, so the document's missing-high-res
    // listener cannot see a failure. Every failure is re-resolved: a failed
    // high-res file falls back to the built-in art (builtInFor), and a URL the
    // art source has moved away from mid-decode retries at the tier in use now
    // (currentArtUrl) — and so does a failure of THAT retry, until nothing new
    // is left to try. Only then is the image hidden.
    let timeout;
    const decoded = () => Promise.race([image.decode(), new Promise(resolve=>{timeout=setTimeout(resolve,8000);})]);
    const tried = new Set();
    for (;;) {
      try { await decoded(); return; }
      catch {
        clearTimeout(timeout);
        const was = image.getAttribute('src');
        tried.add(was);
        const now = currentArtUrl(was);
        const next = builtInFor(was) || (now !== was ? now : null);
        if (!next || tried.has(next) || tried.size > 4) { image.hidden = true; return; }
        image.setAttribute('src', next);
      }
      finally { clearTimeout(timeout); }
    }
  }
  async function showScene(at,{resumeAt = 0,notify = true} = {}) {
    const token = ++serial; loading = true; next.disabled = true;
    position = Math.max(0,Math.min(order.length-1,at)); sceneIndex = order[position]; elapsed = resumeAt; last = 0;
    const scene = config.scenes[sceneIndex], layout = forceLayout || (portrait.matches ? 'mobile' : 'desktop');
    const copy = prologueCopy(scene,config,{classId,name:run.customization?.name,location:destination.name});
    if (notify) onScene(sceneIndex);
    const stage_ = prologueStaging(config,scene);
    const plate = el('div',{class:'prologue-plate'});
    applyPlate(plate,stage_);
    // The painting is the scene's CHOICE, not its name (prologueSceneArt), so
    // a resequenced opening can keep a scene's words over another's artwork —
    // and `null` is a scene with no painting at all, which is what an added
    // scene is until the owner points it at one.
    const art = prologueSceneArt(scene);
    const images = [];
    if (art) {
      const background = el('img',{class:'prologue-background',alt:'',src:prologueArtwork(art,layout,{classId,destinationArt:scene.id === 'step' ? destination.art : 'crownfall'})});
      images.push(background); plate.append(background);
    } else {
      plate.classList.add('prologue-plate-bare');
    }
    if (scene.character && scene.actor?.[layout]) {
      const actor = el('canvas',{class:'prologue-actor'});
      // Art quality may change while the first decode is in flight (every
      // change bumps `repaints`, even before an actor is mounted): load again
      // until one finishes with no change behind it.
      let source, request;
      do { request = repaints; source = await characterSource(); }
      while (request !== repaints && !stopped && token === serial);
      if (stopped || token !== serial) return;
      if (source.naturalWidth) {
        paintPrologueCharacter(actor,source,p.shadowStrength);
        mountedActor = { actor, token };
        placePrologueCharacter(actor,scene.actor[layout]);
        plate.append(actor);
      }
    }
    const wash = el('div',{class:'prologue-wash'});
    wash.style.background = prologueTint(config,settings,run.customization);
    // THE WASH IS A SETTING, NOT AN EXCEPTION IN CODE. `night`'s dark plate used
    // to be clamped by a branch that named the scene — which washed that plate
    // at full strength the moment another scene borrowed it, and clamped a
    // bright plate drawn under `night`'s name. The scene's own staging says it
    // now, and `night` ships with its own staging and a 0.06 wash.
    wash.style.opacity = String(stage_.wash);
    plate.append(wash);
    if (scene.banner) plate.append(el('div',{class:`prologue-banner banner-${p.bannerPosition === 'bottom' ? 'bottom' : 'top'}`},el('span',{class:'prologue-banner-text',text:copy.title})));
    await Promise.all(images.map(ready));
    if (stopped || token !== serial) return;
    animations.forEach(a=>a.cancel()); animations=[];
    for (const child of [...stage.children]) if (child !== previous) child.remove();
    if (previous) previous.style.opacity = '1';
    applyStaging(stage_);
    title.textContent = copy.title; speaker.textContent = copy.speaker;
    location.textContent = copy.location; location.hidden = !copy.location || stage_.locationVisible === false;
    // THE WHOLE LINE IS ALWAYS IN THE DOM, and the reveal only hides part of it:
    // a screen reader, a text search and `prefers-reduced-motion` all get the
    // finished narration, and nothing has to be re-typed when the scene is
    // resumed after a pause, a rotation or a tab switch.
    // The words may WAIT: the artwork holds alone for a beat before they arrive.
    delayMs = Math.max(0,Number(stage_.textDelaySeconds) || 0) * 1000;
    reveal = startReveal(copy.text,stage_);
    paintDelay(elapsed);
    // A scene may take the music with it, and may open on a sound — but only
    // when the scene is actually being ENTERED. `notify` is false when the same
    // scene is re-drawn in place (a rotation, a breakpoint change), and a
    // stinger that fired again on every rotation was the scene announcing
    // itself twice. Silence is the `quiet` context, never stopMusic(): the
    // engine remembers where it is, and stopping without moving left the map
    // silent after the opening.
    if (notify && audio && scene.music && scene.music !== 'keep') audio.music?.(scene.music);
    if (notify && audio && scene.stinger && scene.stinger !== 'none') audio.sfx?.(scene.stinger);
    next.textContent = position === order.length-1 ? config.labels.setForth : config.labels.continue;
    // The counter is numbers, dots, or nothing. Dots are decorative — the same
    // fact is in the label, which is what a screen reader is given.
    if (stage_.progressStyle === 'dots') {
      // A NAME ON A PARAGRAPH IS NOT READ — `aria-label` is prohibited on the
      // paragraph role, so dots alone left an empty, unnamed element. The fact
      // is carried as text nobody sees rather than as an attribute nobody gets.
      progress.replaceChildren(
        el('span',{class:'sr-only',text:`Scene ${position+1} of ${order.length}`}),
        ...order.map((_,at)=>el('span',{class:`prologue-dot${at === position ? ' on' : ''}`,'aria-hidden':'true'})),
      );
    } else {
      progress.textContent = `${position+1} / ${order.length}`;
    }
    stage.append(plate);
    // The background decoded while the plate was detached, where no source
    // change could reach it: point it at whatever assetUrl() names now.
    refreshMountedArt(plate);
    const duration = transitionMs(scene,stage_);
    if (duration) {
      const frames = scene.effect === 'ash' ? [{opacity:0,clipPath:'inset(0 0 100% 0)'},{opacity:1,clipPath:'inset(0)'}]
        : scene.effect === 'dip' ? [{opacity:0,offset:0},{opacity:0,offset:.5},{opacity:1,offset:1}] : [{opacity:0},{opacity:1}];
      animations.push(plate.animate(frames,{duration,fill:'both',easing:stage_.transitionEase || 'ease-in-out'}));
      if (previous && scene.effect === 'dip') animations.push(previous.animate([{opacity:1},{opacity:0}],{duration:duration/2,fill:'both'}));
    }
    const camera = cameraFrames(stage_,scene);
    if (!reduced() && camera) animations.push(plate.animate(camera,{duration:prologueSceneMs(scene),fill:'both',easing:stage_.cameraEase || 'linear'}));
    // A SCENE NOBODY IS WATCHING STILL HAS TO BE DRAWN. The entrance is paused at
    // `elapsed` — 0 for a new scene, which is a fully transparent plate — and
    // `tick` only advances it while the page is visible, unveiled and unpaused.
    // So a tab opened in the background, a screen behind a modal, a capture
    // tool, or Continue pressed while paused held the artwork at opacity 0 and
    // showed the caption over black.
    //
    // THE CLOCK IS WHAT MOVES, not the animations. Finishing them instead left
    // `elapsed` at 0 — the next tick rewound the fade it had just finished, and
    // it finished the CAMERA too, which then popped backwards when the page
    // came back. Advancing the clock past the entrance leaves every animation
    // where that moment in the scene actually puts it.
    if (paused || blocked()) elapsed = Math.max(elapsed,duration);
    animations.forEach(a=>{a.pause(); a.currentTime=elapsed;});
    previous = plate; loading = false; next.disabled = false; last = 0;
    if (!skipOpenAt) skipOpenAt = performance.now() + SKIP_AFTER_MS;
  }
  function tick(now) {
    if (stopped || !root.isConnected) { cleanup(); return; }
    if (!paused && !loading && !blocked()) {
      elapsed += last ? Math.min(now-last,250)*p.speed : 0;
      if (reduced()) animations.forEach(a=>a.finish());
      else animations.forEach(a=>{a.currentTime=elapsed;});
      const scene = config.scenes[sceneIndex];
      paintDelay(elapsed);
      if (reveal) reveal(Math.max(0,elapsed-delayMs),reduced());
      // A scene may HOLD: the owner marks it, and it waits for Continue however
      // the opening is otherwise paced.
      if (!editorPreview && p.autoAdvance && !scene.waitForInput && elapsed >= prologueSceneMs(scene) && position < order.length-1) showScene(position+1);
    }
    last = now; raf = requestAnimationFrame(tick);
  }
  // The whole picture can be the Continue button, for a reader who would rather
  // not aim at one.
  if (!editorPreview && p.advanceOnClick === true) {
    stage.style.cursor = 'pointer';
    stage.addEventListener('click',()=>{ if (!loading && !paused) next.click(); });
  }
  pause.onclick = togglePause;
  next.onclick = () => { if (!loading) position === order.length-1 ? finish('completed') : showScene(position+1); };
  skip.onclick = () => finish(preview ? 'preview' : 'skipped');
  if (preview) {
    const replay = button({label:config.labels.replay});
    replay.onclick = () => { paused = false; pause.textContent = config.labels.pause; showScene(0); };
    controls.insertBefore(replay,skip);
  }
  if (onSettings) {
    const settingsButton = button({label:config.labels.settings});
    // Only pause if there is a way back: with Pause hidden, nothing else clears
    // it, and the opening would sit paused for the rest of the run.
    settingsButton.onclick = () => { if (!paused && !pause.hidden) togglePause(); onSettings(); };
    aux.insertBefore(settingsButton,skip);
  }
  if (!forceLayout) portrait.addEventListener('change',rotate);
  document.addEventListener('visibilitychange',visibility);
  document.addEventListener(ART_SOURCE_EVENT,repaintActor);
  document.addEventListener('keydown',anyKeySkips,true);
  root.addEventListener('click',anyClickSkips,true);
  // THE FRAME IS UP BEFORE THE ARTWORK IS. `showScene` applies the staging when
  // it appends the plate, which waits on the painting decoding (up to eight
  // seconds when the file is missing) — so the opening used to draw its first
  // scene in the shipped caption layout and jump into the chosen one later.
  applyStaging(prologueStaging(config,config.scenes[sceneIndex]));
  showScene(position); raf = requestAnimationFrame(tick); if (!editorPreview) next.focus({preventScroll:true});
  return cleanup;
}

export function previewPrologue(settings) {
  let cleanup;
  const door = openModal({size:'xl',title:t('prologue.preview.title'),bodyClassName:'prologue-preview-body',onClose:()=>cleanup?.()});
  const config = prologueConfig(settings);
  cleanup = mountPrologue(door.body,{settings,preview:true,
    startScene:config.scenes.findIndex(s=>s.id===config.presentation.previewScene),
    onFinish:()=>door.close()});
  return door;
}
