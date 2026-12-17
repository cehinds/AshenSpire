import { rogueTrail as road } from '../../content/generated/rogueTrail.js';
import { MarchRun } from '../../model/marches.js';
import { actTitle as parchmentTitle } from '../uiContent.js';
import { gameModule } from '../../model/gameProfile.js';
import mapBellRoad from './map.json' with { type: 'json' };
// src/ui/screens/map.js — the act map SCREEN (SPEC §7.1, mockup: map-screen.svg)
//
// THE BOARD IS NOT HERE ANY MORE. Geometry, edges, nodes, fog, the camera, the
// zoom ladder and the delivered-tap-size note live in ONE renderer,
// `ui/components/mapboard.js`, because there were two of them: this file and a
// second, independent one with its own `ROW_H = 46` and its own
// `r = boss ? 20 : 15`. Read that file's header for the ruling.
//
// WHAT IS STILL THIS FILE'S: the chrome a solo run needs — the hero header, the relic strip, the legend, the quick-nav, the map
// tray (hint bar, Potions, the selected node and Back / Enter), and this
// screen's own keyboard handler.
//
// TWO MODES, and the toggle is Settings → Display · Map reveal:
//
//   path  the game as it shipped — the whole act drawn, only edge-connected
//         nodes from the current position clickable, traveled path in gold.
//   fog   the doors, the boss, the trail behind you and the split in front of
//         you. Everything else is unlit parchment.
//
// WHAT IS DRAWN IS NOT WHAT IS CLICKABLE. `reachable` governs CLICKS; fog governs
// DRAWING, and it asks a different question of a different set — the ladder in
// model/map/mapknowledge.js. The Sealstone Key is not a case this screen checks for:
// it is the operator that lifts a node from `placed` to `known`.

import { passiveFlag } from '../../model/registries.js';
import { wireframeUi } from '../../content/wireframeUi.js';
import { attachTooltip, esc, hideTooltip } from '../components/tooltip.js';
import { veilIsOpen } from '../components/veil.js';
import { matchAction, actionDestinationForEvent, isEngaged, focusFirst, focusElement } from '../input.js';
import { hintBarHtml } from '../components/hints.js';
import { MENU } from '../uiContent.js';
import { NodeBlurb, ActTitle, LegendEntries } from '../worldView.js';
import { mountMapBoard } from '../components/mapboard.js';
import { resolveMapMode } from '../../model/map/mapknowledge.js';
import { actRouteStripHtml } from '../components/actRouteStrip.js';
import { seatNameOf } from '../components/runHud.js';
import { runHudHtml, wireRunHud, RefreshRunHud } from '../components/runHud.js';
import { mountRunPotions } from '../components/runPotions.js';
import { button, el, popover, row } from '../kit/index.js';
import { t } from '../strings.js';
import { pickMapNode, projectMapContext } from '../models/MapSelectionModel.js';
import { reducedMotionRequested } from '../motion.js';

/**
 * THE MAP'S KEY HANDLER, AND ONLY ONE OF IT — #22's lifecycle, applied to the
 * one listener that was left out of it.
 *
 * The handler below removes itself when `.mapscreen` is gone. That is correct
 * for map → combat → map and WRONG for map → map: the second mount puts a
 * `.mapscreen` back, so the first handler's guard passes forever and both run.
 * `+` steps the zoom twice, and the stale one drives a detached `<svg>`.
 *
 * It was latent before tonight (nothing re-mounted the map in place) and it is a
 * live path now: flipping Map reveal in Settings redraws the map underneath the
 * still-open overlay, which is the entire point of putting the toggle there. So
 * the mount owns the teardown rather than the handler guessing at it.
 */
let liveMapKeys = null;
// AND THE BOARD IT DROVE. The board holds a ResizeObserver and a timeout that
// re-centre a scrollport this mount is about to replace; leaving them running is
// the same leak the handler above was written for, one object over.
let liveMapBoard = null;
let liveMapViewportRelease = null;
// The mounted map's own HUD redraw (RefreshMapHud below): the band rebuilt with this mount's wiring.
let liveMapHudRefresh = null;

// THE COMMIT SAVE, OFF THE TAP (W5a). A settled-board commit used to run the
// whole run save synchronously inside the camera's own callback, so a tap paid
// for a JSON write of the run. Now a commit is queued for idle time: one save
// pending at a time, and it reads the live run when it fires, so a commit that
// arrives while one is queued is simply covered by it. A save is never dropped:
// every path that hands control away (a pick to enter, a remount, the HUD's
// menu, load, save and quit) flushes it first, and a page that is hidden or
// closed flushes it too. A save is dropped only when its map is no longer on
// screen, which is what the camera's own commit already did.
let pendingSave = null; // { save, root, cancel }
function whenIdle(fn) {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(fn, { timeout: 500 });
    return () => { if (typeof cancelIdleCallback === 'function') cancelIdleCallback(id); };
  }
  const id = setTimeout(fn, 0);
  return () => clearTimeout(id);
}
const mapIsOnScreen = (root) => !!root?.querySelector('.mapscreen');
function scheduleSave(save, root) {
  if (pendingSave) return;
  const entry = { save, root, cancel: () => {} };
  pendingSave = entry;
  entry.cancel = whenIdle(() => {
    if (pendingSave !== entry) return;
    pendingSave = null;
    if (mapIsOnScreen(root)) save();
  });
}
export function flushPendingSave() {
  const entry = pendingSave;
  if (!entry) return;
  pendingSave = null;
  entry.cancel();
  if (mapIsOnScreen(entry.root)) entry.save();
}
// Before a page goes away, a queued save must not die with it.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingSave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPendingSave(); });
}
// A callback that hands control away: flush the queued save first, then run it.
function leaving(callback)
{
    if (typeof callback !== 'function')
    {
        return callback;
    }
    return (...args) =>
    {
        hideTooltip();
        flushPendingSave();
        return callback(...args);
    };
}
// The explicit Save writes the same run the queued commit would: drop the
// queued one instead of flushing it, so one Save is one write (PR #1830 review).
function dropPendingSave() {
  const entry = pendingSave;
  if (!entry) return;
  pendingSave = null;
  entry.cancel();
}
const saving = (fn) => (typeof fn === 'function' ? (...args) => { dropPendingSave(); return fn(...args); } : fn);

export function releaseMapScreen() {
  flushPendingSave();
  if (liveMapKeys) removeEventListener('keydown', liveMapKeys);
  liveMapKeys = null;
  liveMapBoard?.teardown();
  liveMapBoard = null;
  liveMapViewportRelease?.();
  liveMapViewportRelease = null;
  liveMapHudRefresh = null;
}

/**
 * RefreshMapHud(meta) — redraw the mounted map's run HUD in place, wired exactly as mountMap wires it (the queued
 * camera save flushed or dropped by its doors, and a remount that keeps the selected route). An overlay that closes
 * back onto the map calls it instead of remounting the board. Returns false when no map is mounted.
 */
export function RefreshMapHud(meta) {
  if (!liveMapHudRefresh) return false;
  return liveMapHudRefresh(meta);
}

export function mountMap(app, { registries, run, meta, onPick, onSave, onQuit, onLoad, onQuitWithoutSave, onSettings, onSettingsChange, onMenu, onArmoury, quickControls = {}, mapAdapter = null, revisitId = null, selectedId = null, selectedPointerType = 'mouse' }) {
  // Before anything is drawn: the previous mount's keyboard handler, if this is
  // a re-mount. See `liveMapKeys` above.
  releaseMapScreen();
  // A redraw keeps the destination the player selected (#1474 review).
  const remount = () => mountMap(app, { registries, run, meta, onPick, onSave, onQuit, onLoad, onQuitWithoutSave, onSettings, onSettingsChange, onMenu, onArmoury, quickControls, mapAdapter, revisitId, selectedId: selection.selectedId, selectedPointerType: lastPickPointerType });
  const map = mapAdapter?.graph || run.mapGraph;
  const parchment = !mapAdapter && MarchRun(run);
  const describe = (type, fallback) => {
    const odds = parchment && road.tiers[type === mapBellRoad.monsterType ? mapBellRoad.normalTier : type];
    return odds ? [road.campaign.encounterLabel, odds.gear + mapBellRoad.percentSuffix + road.campaign.dropsLabel,
      odds.card + mapBellRoad.percentSuffix + road.text.drop].join(mapBellRoad.oddsSeparator) : fallback;
  };
  const title = mapAdapter?.title || (parchment ? parchmentTitle : ActTitle)(run.actNumber, seatNameOf(registries, run));
  const current = mapAdapter ? mapAdapter.current : run.mapNodeId;
  // WHAT THIS RUN KNOWS AND MAY DO — the viewer's half, and the only half this
  // screen still computes. Geometry, drawing and the camera are the board's
  // (ui/components/mapboard.js).
  const reachable = new Set(mapAdapter?.reachable || (current ? map.nodes[current].next : map.startIds));
  // A left classic rest site stays enterable until a new node is chosen (owner, 2026-10-12).
  if (!mapAdapter && revisitId && map.nodes[revisitId]) reachable.add(revisitId);
  const configuredRoutes = gameModule(run, 'routes')?.mode === 'configured';
  const reveal = configuredRoutes ? false : passiveFlag(registries, run.relics, 'revealUnknown');
  const mode = configuredRoutes ? resolveMapMode(meta, run) : mapAdapter?.mode || resolveMapMode(meta, run);
  const fog = mode === 'fog';

  const atEntrance = !current;
  // THE LEGEND IS THE KIT'S POPOVER: one Row per node kind, its icon the Row's
  // Glyph in the kind's own tint. It hangs off the ? in the zoom bar and is
  // read, never chosen — so the Rows are static.
  const legendPopover = () => popover({
    caption: 'Map legend',
    className: 'map-legend-pop',
    attrs: { hidden: '' },
    groups: [LegendEntries().map((e) => {
      const legendRow = row({ glyph: e.icon, label: e.name, tag: 'div', className: 'static' });
      const g = legendRow.querySelector('.as-glyph');
      g.classList.add('ic');
      if (e.tint) g.style.color = e.tint;
      return legendRow;
    })],
  });

  app.innerHTML = `
    <div data-theme="${mapAdapter?.theme || (parchment ? mapBellRoad.bellRoadTheme : '')}" class="mapscreen${fog ? ' map-fog' : ''}${atEntrance ? ' map-entrance' : ''}">
      <!-- ONE HUD SHELL: the same band combat, the merchant, the Shrine and an event mount (components/runHud.js). -->
      ${runHudHtml({
        registries, run, meta, place: 'map', headerClass: 'map-header',
      })}
      ${actRouteStripHtml({ title, graph: map, path: mapAdapter?.path || run.path || [], current })}
    </div>`;
  // ---- THE HUD, AND IT IS THE COMBAT HUD ---------------------------------
  // Bars, relics, Armoury and Menu: components/runHud.js fills the band for
  // every room, so the map cannot drift from the merchant or the Shrine any
  // more than it could from combat (E9 / #254).
  const hudWiring = {
    onArmoury: leaving(onArmoury), onMenu: leaving(onMenu), onLoad: leaving(onLoad), onSave: saving(onSave), onQuit: leaving(onQuit), onQuitWithoutSave: leaving(onQuitWithoutSave), quickControls, onSettingsChange,
  };
  wireRunHud(app, { ...hudWiring, registries, run, meta, remount });
  const mapRoot = app.querySelector('.mapscreen');
  liveMapHudRefresh = (nextMeta = meta) => {
    if (!mapRoot?.isConnected) return false;
    RefreshRunHud(app, { registries, run, meta: nextMeta, place: 'map', headerClass: 'map-header', hud: hudWiring, remount });
    return true;
  };
  // ---- THE BOARD -------------------------------------------------------
  //
  // ONE RENDERER, and this is the whole of the map on this screen. Everything
  // it draws — the SVG, the edges, the fog ground, every node, the camera, the
  // zoom bar and the delivered-tap-size note — is the same code the co-op
  // client mounts. Read ui/components/mapboard.js's header for why.
  //
  // ---- THE MAP TRAY (owner, 2026-09-14) -------------------------------------
  //
  // One row at the foot of the map holds only the centred action buttons. The
  // unboxed Potions control belongs to the map frame's far-right corner. The row is the only
  // part of the tray that takes layout height, so the scene's height, and the
  // camera framed against it, never change while the tray works.
  //
  // Picking a lit node OPENS the tray: after a beat it slides up over the foot
  // of the map, never higher than today's bottom band reached, and shows the
  // node's context with Back and Enter centred clear of Potions. The camera
  // recentres the picked node in the map still visible above it. Back, or a
  // tap anywhere on the map but a lit node, closes it and the camera recentres
  // on the whole map. The footer's Recenter went with the old footer: it did
  // exactly what the zoom bar's ⊙ does.
  //
  // AND IT IS NOT THE FOLDING TRAY (components/trayComponents.js), which is a
  // docked LIST region: a header Row of caret + name + count the player taps to
  // fold, with sorting, a resize handle and a remembered size. This tray has no
  // name, no count and no fold control — it is opened by a pick and closed by
  // Back or a tap away, and its closed state is a row of controls rather than a
  // header. Reusing that component would mean inventing a name and a count and
  // then disabling the three affordances that make it what it is.
  //
  // AND IT IS NOT THE FOLDING TRAY (components/trayComponents.js), which is a
  // docked LIST region: a header Row of caret + name + count the player taps to
  // fold, with sorting, a resize handle and a remembered size. This tray has no
  // name, no count and no fold control — it is opened by a pick and closed by
  // Back or a tap away, and its closed state is a row of controls rather than a
  // header. Reusing that component would mean inventing a name and a count and
  // then disabling the three affordances that make it what it is.
  //
  // The tray and the hint bar are built BEFORE the board mounts: the board
  // checks a saved fit camera against the scene's height, so everything that
  // takes height must already have it, or every remount would discard the
  // player's pan. The zoom bar and Potions stay inside opposite corners of the
  // map frame as separate, unboxed controls and therefore add no footer height.
  const screen = app.querySelector('.mapscreen');
  let selection = { selectedId: null };
  let lastPickPointerType = selectedPointerType;
  const readings = new Map();
  const context = el('section', { class: 'map-context', 'aria-label': t('map.context.aria') });
  const backButton = button({ label: t('map.back'), id: 'map-back', className: 'map-back', attrs: { 'data-back': '' } });
  const enterButton = button({ label: t('map.enter'), weight: 'primary', id: 'map-enter', className: 'map-enter', disabled: true });
  // Enter shows no reason line (D43): the tray opens only on a reachable node,
  // where Enter is live, and with nothing chosen the tray is closed and inert,
  // so a disabled Enter is never on screen to explain.
  const trayReveal = el('div', { class: 'map-tray-reveal' }, [context, el('div', { class: 'map-tray-pair' }, [backButton, enterButton])]);
  trayReveal.inert = true;
  const potionsHost = el('div', { class: 'map-potions' });
  const trayRow = el('div', { class: 'map-tray-row' });
  trayRow.insertAdjacentHTML('beforeend', hintBarHtml('map'));
  const tray = el('div', { class: 'map-tray', dataset: { open: 'false', shown: 'false' } }, [trayReveal, trayRow]);
  mountRunPotions(potionsHost, { registries, run, meta, onChange: () => { dropPendingSave(); onSave?.(); remount(); } });
  screen.append(tray);
  renderSelection();
  const board = mountMapBoard(screen, {
    act: { seedString: run.seedString, nodes: map.nodes, columns: map.columns, actNumber: run.actNumber, seatOrder: run.seatOrder, seatName: seatNameOf(registries, run), startIds: map.startIds, bossId: map.bossId, bossIds: map.bossIds, authoredMap: mapAdapter?.art },
    showLegendControl: true,
    viewer: {
      meta, reachable, mode, reveal,
      allRoutes: configuredRoutes && mode === 'path',
      gameProfile: run.gameProfile, // the fog rules (routes.fogRevealRests) are read from the run's pinned profile
      current: current || null,
      path: mapAdapter?.path || run.path || [],
      viewState: mapAdapter ? mapAdapter.viewState : run.mapView,
      onViewStateChange: (viewState, { commit } = {}) => {
        if (mapAdapter) mapAdapter.onViewStateChange(viewState); else run.mapView = viewState;
        if (commit && onSave) scheduleSave(onSave, app);
      },
      // W4b: a pick selects; Enter, or picking the selected node again, travels.
      onPick: (id, reading, { pointerType } = {}) => selectNode(id, reading, pointerType),
      tooltip: (n, { shownType, revealed }) => mapAdapter ? `<div class="tt-title">${esc(n.name)}</div>${esc(n.lore)}` : nodeTooltip(shownType, n, revealed, describe),
    },
  });
  const mapFrame = screen.querySelector('.map-frame');
  const zoomBar = app.querySelector('.map-zoom');
  if (zoomBar) mapFrame?.appendChild(zoomBar);
  mapFrame?.appendChild(potionsHost);
  const boardTitle = screen.querySelector(mapBellRoad.actTitleSelector);
  if (boardTitle && (parchment || mapAdapter?.title)) boardTitle.textContent = title;
  // Below the board and its notes; moving it changes no height.
  screen.append(tray);
  // Live only after the resting text is in place: a mount announces nothing.
  context.setAttribute('aria-live', 'polite');

  // ---- W4b: SELECT, THEN ENTER — in the tray ------------------------------
  const trayTiming = wireframeUi.map.tray;
  let trayTimer = 0;
  const reduced = () => reducedMotionRequested();
  // Touch destinations and their controls are visible on the selecting tap.
  // The desktop presentation keeps its authored sequence.
  const instantTray = () => reduced() || matchMedia('(pointer: coarse)').matches;
  tray.dataset.instant = String(instantTray());
  const wait = (ms, fn) => {
    clearTimeout(trayTimer);
    if (instantTray()) { fn(); return; }
    trayTimer = setTimeout(fn, ms);
  };
  const glideMs = () => (instantTray() ? 0 : trayTiming.cameraMs);
  // W9: the camera is moved only when the tray would cover the selected node.
  // A node whose whole rect sits inside the map's visible part, with a 24 px
  // margin on every side, stays where the finger put it, so a second tap on it
  // lands on the node and travels. The visible part's bottom is the top of the
  // reveal panel (the tray's top less the reveal's height: the reveal grows
  // upward from the tray's top edge, and the tray element is only its row).
  // `trayCentred` remembers whether the camera was moved, so closing the tray
  // resets the framing only when the tray moved it.
  const COMFORT_MARGIN_PX = 24;
  let trayCentred = false;
  // The reveal is anchored to the tray, not necessarily the scrollport: flow
  // notes can sit between their bottom edges. Rects are physical CSS pixels;
  // the board's inset and client geometry remain local pixels under UI zoom.
  function trayViewport(revealHeight) {
    const port = board.scroll, portBox = port.getBoundingClientRect();
    const measuredScale = port.offsetHeight > 0 ? portBox.height / port.offsetHeight : 1;
    const scaleY = Number.isFinite(measuredScale) && measuredScale > 0 ? measuredScale : 1;
    const height = Number.isFinite(revealHeight) ? Math.max(0, revealHeight) : 0;
    const trayTop = tray.getBoundingClientRect().top;
    const gap = Math.max(0, trayTop - portBox.bottom);
    const inset = Math.max(0, height - gap / scaleY);
    const visibleBottom = Math.max(portBox.top, Math.min(portBox.top + port.clientHeight * scaleY, trayTop - height * scaleY));
    return { portBox, inset, visibleBottom };
  }
  const trayInset = () => trayViewport(trayReveal.scrollHeight).inset;
  // A preselected start node opens the tray at mount. When the player's own
  // saved camera was just restored (Armaments closing, Continue), that open
  // must not centre on the node and throw their pan away.
  let keepRestoredCamera = false;
  function nodeComfortablyVisible(revealHeight) {
    if (keepRestoredCamera) return true;
    // Touch only: a finger that just tapped the node is about to tap it again.
    // Use that activation's pointer, not the device's primary-pointer media
    // query: hybrids can be touched while their primary pointer is a mouse,
    // and tablets can be clicked with a connected mouse.
    if (lastPickPointerType !== 'touch') return false;
    const nodeEl = app.querySelector(`.map-node[data-node="${selection.selectedId}"]`);
    if (!nodeEl) return false;
    const nodeBox = nodeEl.getBoundingClientRect();
    const { portBox, visibleBottom } = trayViewport(revealHeight);
    const margin = COMFORT_MARGIN_PX;
    return nodeBox.left >= portBox.left + margin && nodeBox.right <= portBox.right - margin
      && nodeBox.top >= portBox.top + margin && nodeBox.bottom <= visibleBottom - margin;
  }
  function openTray() {
    if (tray.dataset.open === 'true') {
      // Already open (or closing): stay open, and recentre on the new pick
      // unless the pick is already comfortably visible above the tray.
      clearTimeout(trayTimer);
      tray.dataset.shown = 'true';
      trayReveal.inert = false;
      trayReveal.style.height = mapBellRoad.autoHeight;
      if (!nodeComfortablyVisible(trayReveal.scrollHeight)) {
        trayCentred = true;
        board.centerOnNode(selection.selectedId, { inset: trayInset, glideMs: glideMs() });
      } else board.holdLook(selection.selectedId, { inset: trayInset });
      return;
    }
    wait(trayTiming.openDelayMs, () => {
      const height = trayReveal.scrollHeight;
      tray.dataset.open = 'true';
      trayReveal.inert = false;
      trayReveal.style.height = `${height}px`;
      if (!nodeComfortablyVisible(height)) {
        trayCentred = true;
        board.centerOnNode(selection.selectedId, { inset: trayInset, glideMs: glideMs() });
      } else board.holdLook(selection.selectedId, { inset: trayInset, keepRestored: keepRestoredCamera });
      keepRestoredCamera = false; // the restored camera is kept for the opening only
      wait(trayTiming.slideMs, () => {
        // After the slide, follow wrapping and orientation changes naturally.
        trayReveal.style.height = mapBellRoad.autoHeight;
        tray.dataset.shown = 'true';
        if (isEngaged() && !enterButton.disabled) focusElement(enterButton);
      });
    });
  }
  function closeTray() {
    clearTimeout(trayTimer);
    keepRestoredCamera = false; // a cancelled opening must not leave the restore hold armed for the next tap
    if (tray.dataset.open !== 'true') return;
    trayReveal.style.height = String(trayReveal.scrollHeight) + mapBellRoad.pxUnit;
    tray.dataset.shown = 'false';
    trayReveal.inert = true;
    wait(trayTiming.fadeMs, () => {
      tray.dataset.open = 'false';
      trayReveal.style.height = '0px';
      // Only a camera the tray moved is put back; a tray that left it alone
      // must not jump the player's view.
      if (trayCentred) {
        trayCentred = false;
        board.resetFraming({ glideMs: glideMs() });
      } else board.releaseLook();
    });
  }
  backButton.addEventListener('click', () => clearSelection());
  enterButton.addEventListener('click', () => {
    if (selection.selectedId && reachable.has(selection.selectedId)) travelTo(selection.selectedId);
  });
  // A tap on the map away from the lit nodes closes the tray; a mouse drag
  // that pans the board is not a tap.
  let pressAt = null;
  board.scroll.addEventListener('pointerdown', (ev) => { pressAt = { x: ev.clientX, y: ev.clientY }; });
  board.scroll.addEventListener('click', (ev) => {
    const moved = pressAt ? Math.hypot(ev.clientX - pressAt.x, ev.clientY - pressAt.y) : 0;
    pressAt = null;
    if (moved > 6 || ev.target.closest('.map-node.reachable')) return;
    clearSelection();
  });
  // Remember the ground under the node for the fight that follows: the combat
  // backdrop matches it (city, bridge, forest...). Decorative; the adapter maps
  // (legacy dungeon, co-op) have no painting and record nothing.
  function travelTo(id) {
    showEntering();
    if (!mapAdapter) {
      const settingId = board.terrainAt?.(id);
      if (settingId) run.mapTerrain = { nodeId: id, settingId };
      else delete run.mapTerrain;
    }
    leaving(onPick)(id);
  }
  // The press is taken at once: Enter turns to a visible "Entering…" with a
  // spinner, painted before the long task that builds the next screen.
  function showEntering() {
    enterButton.dataset.busy = 'true';
    enterButton.setAttribute('aria-busy', 'true');
    enterButton.textContent = t('map.entering');
  }
  function selectNode(id, reading, pointerType = 'mouse') {
    lastPickPointerType = pointerType;
    if (reading) readings.set(id, reading);
    const next = pickMapNode(selection, id, reachable, { now: performance.now(), repeatDelayMs: wireframeUi.map.repeatPickDelayMs });
    if (next.enter) { travelTo(id); return; }
    selection = next;
    renderSelection();
    if (selection.selectedId) openTray();
  }
  function clearSelection() {
    if (!selection.selectedId) return;
    selection = { selectedId: null };
    renderSelection();
    closeTray();
  }
  function renderSelection() {
    for (const node of app.querySelectorAll('.map-node.selected')) node.classList.remove('selected');
    const id = selection.selectedId;
    if (id) app.querySelector(`.map-node[data-node="${id}"]`)?.classList.add('selected');
    const view = projectMapContext({ node: id ? map.nodes[id] : null, reading: readings.get(id), reachable: !!id && reachable.has(id) });
    context.replaceChildren(...(view.empty
      ? [el('p', { class: 'map-context-line', text: t('map.context.empty') })]
      : [
        el('p', { class: 'as-eyebrow', text: t('map.context.floor', { floor: view.floor }) }),
        el('h2', { class: 'map-context-title', text: mapAdapter ? map.nodes[id].name : view.kindName }),
        ...[mapAdapter ? map.nodes[id].lore : describe(view.shownType || map.nodes[id].type, view.blurb), view.destination, view.revealed ? t('map.context.revealed') : '']
          .filter(Boolean).map((text) => el('p', { class: 'map-context-line', text })),
      ]));
    enterButton.disabled = !view.canEnter;
    enterButton.textContent = view.canEnter ? (mapAdapter?.enterLabel?.(id) || t('map.enterNamed', { name: mapAdapter ? map.nodes[id].name : view.kindName })) : t('map.enter');
  }
  // A redraw of this same map (a Potions action, a flask-setting change) hands
  // back the node the player had selected: it stays selected and its tray
  // opens again, rather than the redraw silently dropping the destination.
  // The reading (what the node shows, and whether it is revealed) comes back
  // from the board just drawn, so the tray names the same destination it did.
  if (selectedId && reachable.has(selectedId)) {
    const reading = board.readingOf(selectedId);
    if (reading) readings.set(selectedId, reading);
    selection = { selectedId };
    renderSelection();
    openTray();
  } else if (!selectedId && !mapAdapter && !current && reachable.size === 1) {
    // A new run's one start node is preselected, so the first press is Enter
    // (never when more than one node can be entered). Picking it again within
    // the repeat delay does not travel.
    const [startId] = reachable;
    const reading = board.readingOf(startId);
    if (reading) readings.set(startId, reading);
    selection = { selectedId: startId, selectedAt: performance.now() };
    renderSelection();
    keepRestoredCamera = board.scroll.dataset.cameraRestore === 'restored';
    openTray();
  }

  // The legend hangs off the ? IN THE ZOOM BAR, so it is mounted inside that
  // Band — the Band is its containing block, which is how `bottom: 100%` means
  // "above the bar" at every shape (Law 2: a positioned thing names its box).
  app.querySelector('.map-zoom').appendChild(legendPopover());

  // Legend "?" popover: opens on click; a one-shot outside-click listener closes
  // it (added only while open, so it never leaks across screens). Lifted out of
  // the listener so the quick-nav's "Map legend" row opens the SAME popover
  // rather than growing a second copy of it.
  const legendBtn = app.querySelector('#map-legend');
  const legendPop = app.querySelector('.map-legend-pop');
  let legendOff = null;
  function closeLegend() {
    legendPop.hidden = true;
    if (legendOff) document.removeEventListener('click', legendOff, true);
    legendOff = null;
  }
  function toggleLegend() {
    if (!legendPop.hidden) { closeLegend(); return; }
    legendPop.hidden = false;
    legendOff = (ev) => {
      if (ev.target !== legendBtn && !legendPop.contains(ev.target)) closeLegend();
    };
    document.addEventListener('click', legendOff, true);
  }
  legendBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleLegend();
  });

  // Law 3 clause 4 — a real tooltip, hover AND focus cursor, with its text from
  // the same MENU table the rows read. `title=` alone (what these carried) is
  // invisible to touch and to a pad.
  {
    const legendRow = (MENU.map || []).find((r) => r.act === 'legend');
    if (legendRow) attachTooltip(legendBtn, () => `<div class="tt-title">${esc(legendRow.label)}</div>${esc(legendRow.tip)}`);
  }

  // Keyboard: M opens the menu overlay; + / − / 0 zoom; a standing veil owns
  // the keys while it is up. Removed when the screen is torn down (app.innerHTML
  // replaced). This guard read `overlayIsOpen()` — one veil of six — so zoom and
  // the menu keys stayed live under the settings modal and the quick-nav list.
  // Not the hand-losing one, and the same defect: components/veil.js.
  const mapKeys = (ev) => {
    // Still a backstop for map → anywhere-else, where nothing calls mountMap
    // again to do the tidying. The re-mount case is owned at the top of this
    // function; this branch can no longer be reached by a second map.
    if (!app.querySelector('.mapscreen')) {
      removeEventListener('keydown', mapKeys);
      if (liveMapKeys === mapKeys) liveMapKeys = null;
      return;
    }
    if (veilIsOpen()) return;
    const tag = (ev.target && ev.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    // An open legend is the top layer: Escape (and pad B, which arrives as
    // Escape) closes it and nothing else — the press is taken, so input.js's
    // Back rule does not close the node tray under it as well (review of
    // #1463, Codex; tests/escape-back.test.mjs, tools/escape-back.mjs).
    if (ev.key === 'Escape' && !legendPop.hidden) {
      closeLegend();
      ev.preventDefault();
      return;
    }
    const armouryAction = actionDestinationForEvent(ev);
    if (matchAction(ev, 'menu')) {
      if (onMenu) leaving(onMenu)('settings');
    } else if (armouryAction) {
      if (onArmoury) leaving(onArmoury)(armouryAction);
    } else if (ev.key === '+' || ev.key === '=') {
      board.stepZoom(1);
    } else if (ev.key === '-' || ev.key === '_') {
      board.stepZoom(-1);
    } else if (ev.key === '0') {
      board.resetFraming();
    }
  };
  addEventListener('keydown', mapKeys);
  liveMapKeys = mapKeys;

  // The camera settles on the board's own ResizeObserver + backstop; the focus
  // cursor lands once it has (only when the player is using keyboard/gamepad, so
  // mouse players get no stray ring).
  // The first cursor stop is a node the player can travel to: the node they
  // stand on (a rest revisit keeps it reachable) is skipped when another exists.
  board.recenter(() => {
    if (!isEngaged()) return;
    const fresh = '.map-node.reachable:not(.current)';
    focusFirst(document.querySelector(fresh) ? fresh : '.map-node.reachable');
  });
  let frameA = 0;
  let frameB = 0;
  const recenterAfterSettle = () => {
    cancelAnimationFrame(frameA);
    cancelAnimationFrame(frameB);
    frameA = requestAnimationFrame(() => {
      frameB = requestAnimationFrame(() => {
        if (app.querySelector('.mapscreen')) board.recenter();
      });
    });
  };
  const viewport = window.visualViewport;
  window.addEventListener('resize', recenterAfterSettle);
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, recenterAfterSettle);
  viewport?.addEventListener('resize', recenterAfterSettle);
  liveMapViewportRelease = () => {
    cancelAnimationFrame(frameA); cancelAnimationFrame(frameB);
    clearTimeout(trayTimer);
    window.removeEventListener('resize', recenterAfterSettle);
    for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.removeEventListener(type, recenterAfterSettle);
    viewport?.removeEventListener('resize', recenterAfterSettle);
  };
  liveMapBoard = board;
}

function nodeTooltip(type, node, revealed, describe) {
  let t = `<div class="tt-title">Floor ${node.floor}</div>${esc(describe(type, NodeBlurb(type)))}`;
  if (type === 'boss' && node.destinationLabel) t += `<br><strong>${esc(node.destinationLabel)}</strong>`;
  if (revealed) t += '<br><i>Revealed by the Sealstone Key.</i>';
  return t;
}
