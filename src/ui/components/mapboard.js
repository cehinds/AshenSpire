import { authoredMapTerrainHtml } from './authoredMapArt.js';
import { mapPoint } from '../../model/map/mapview.js';
import { actRegionId } from '../../model/environmentArt.js';
import { paintingFrame, paintingGround, paintingFrameKey, terrainSettingAt } from '../../model/mapPaintingFrame.js';
import { MAP_ART } from '../../content/mapArt.generated.js';
import { MAP_PRESENTATION } from '../../content/mapPresentation.js';
import { mountMapDetail } from './mapDetail.js';
import { builtInFor } from '../highResArt.js';
// src/ui/components/mapboard.js — THE ACT MAP. One renderer, mounted twice.
//
// WHY THIS FILE EXISTS, and it is a collapse and not a repair.
//
// There were two act-map renderers in this tree: `ui/screens/map.js` and a
// second one (a retired screen's) with its own `ROW_H = 46`, its own
// `y(floor)` and its own `r = boss ? 20 : 15` — the literals every other map
// number was derived away from on 2026-08-08. It imported neither map module, so
// none of that work reached it. Measured at dev `cd3da94`, 390x844, `?shot=`:
//
//                                        solo          retired
//   node diameter, device px             44.09         27
//   at 320x640                           36.25         22.2
//   the tap-size setting 44 -> 24        (honest note) nothing moves
//   zoom controls                        3             0
//   camera                               fit + centre  scrollLeft 0
//   nodes off the side of the viewport   0 of 44       13 of 44
//   says what it drew (`data-framing`)   yes           no
//
// EVERY ROW OF THAT TABLE IS ONE FACT WRITTEN TWICE. Not a bug each: one bug,
// counted eight times, and the fix is not eight repairs — it is that the second
// copy stops existing.
//
// THE RULING THIS FILE IS SHAPED BY — ask what the predicate's subject is.
// "Is a party's map a different map, or the same map with a second player on
// it?" It is the SAME MAP. The graph, the geometry, the radii solved from the
// tap floor, the zoom ladder, the camera, the fog rule and the act title are
// properties of THE ACT. They are not properties of who is looking at it.
//
// So the arguments are two, and the split is the ruling:
//
//   act     WHAT THE MAP IS.    Two clients that disagree about this are broken.
//   viewer  WHO IS LOOKING.     Two clients MUST disagree about this.
//
// WHAT MUST NEVER AGREE, said out loud because a collapse that does not name its
// exceptions is how a distinction gets lost:
//
//   1. `me`. Which vote is mine, which seat is mine, which node wears `my-vote`.
//      Two clients rendering the SAME snapshot must draw DIFFERENT pixels, or
//      the marking is a lie about whose choice it shows.
//   2. The camera. My zoom and my scroll position are mine. Nothing syncs them
//      and nothing should — a partner panning my map is not a feature.
//   3. WHO DECIDES WHAT I KNOW. In solo the client derives its own fog, because
//      the client IS the authority. Under a server-authoritative board the server is, and a client may
//      never widen what it was sent — which is why the snapshot ships `unknown`
//      instead of `event` and why this file never tries to lift that rung.
//      Same ladder, different hand on it, deliberately.
//
// Everything else is one home. Turn `ROW_H`, the tap default or the zoom ladder
// and both screens move together, which is the whole point: the act map is being
// re-laid for a phone next, and a re-layout that has to be done twice is a
// re-layout that will be done once.
//
// WHAT THIS FILE DOES NOT OWN. The chrome around the board — headers, party
// bars, hint bars, relic strips, the leave button — stays with its screen. This
// is the board, not the screen.

import { attachTooltip, esc } from './tooltip.js';
import { html, iconButton } from '../kit/index.js';
import { worldMapForRun } from '../../model/environmentArt.js';
import { mapTerrainHtml } from './environmentArt.js';
import { mapNodeInk } from './mapNodeInk.js';
import { parchmentClass } from '../uiContent.js';
import { ActTitle } from '../worldView.js';
import { trackGesture } from '../gesture.js';
import {
  mapKnowledge, nodeReading, resolveMapMode, resolveShrineGlow, shrineLane,
  HIDDEN, KNOWN, MAP_MODE_DEFAULT,
} from '../../model/map/mapknowledge.js';
import {
  ZOOM_STEPS, ZOOM_MIN, MAP_ZOOM_DEFAULT,
  clampZoom, framingBox, fitZoom, nodeRadius, svgWidth, svgHeight,
  NODE_R, TAP_TARGET_DEFAULT, deliveredNodePx, resolveMapFreePan,
} from '../../model/map/mapview.js';

const HALO_PAD = 6;

/**
 * The player's zoom as a NUMBER, or null when they asked the map to compute one.
 *
 * A PERCENTAGE IS THE DEFAULT AND `Fit` IS THE OPT-IN — Sunna's ruling on #107.
 * Given a viewport the machinery below finds the zoom at which the current node
 * and everything it connects to are on screen, which is what Constantine asked
 * for; her hold is about what that zoom LOOKS like arriving alone, without the
 * fog and parchment that make a close frame read as intended.
 *
 * IT LIVES HERE BECAUSE THE ZOOM IS THE VIEWER'S, NOT THE MAP'S. Two players
 * looking at one act have two zooms and that is correct. Moved out of
 * `ui/screens/map.js` unchanged so any other board honours the same preference
 * from the same key rather than opening at a literal.
 *
 * `Fit` stays a REAL VALUE of the setting rather than an absence, so choosing it
 * is a row and not a cleared preference, and `⊙` returns to it once chosen.
 */
export function savedZoom(meta) {
  const stored = ((meta && meta.settings) || {}).mapZoom;
  // Unset, OR A VALUE THIS LADDER CANNOT READ, is the SHIPPING DEFAULT and never
  // the computed frame. MAP_ZOOM_DEFAULT is the one home for which that is — the
  // settings row reads the same const for its `def`, so the two cannot disagree.
  //
  // THE SECOND CLAUSE USED TO BE A LIE — Vira, #107. The comment said unreadable
  // input lands on the shipping default; the code returned `ZOOM_MIN`, which is
  // 100% and not the 115% that ships. Both roads led somewhere legal, so nothing
  // would ever have failed. Fixed by making the CODE match the sentence.
  const raw = stored == null ? MAP_ZOOM_DEFAULT : stored;
  if (raw === 'Fit') return null;
  const z = Number(raw) / 100;
  if (!Number.isFinite(z) || z <= 0) {
    if (MAP_ZOOM_DEFAULT === 'Fit') return null;
    const d = Number(MAP_ZOOM_DEFAULT) / 100;
    return Number.isFinite(d) && d > 0 ? snapToLadder(d) : ZOOM_MIN;
  }
  // Snap to the nearest step so +/- stays on the ladder.
  return snapToLadder(z);
}

function snapToLadder(z) {
  return ZOOM_STEPS.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a), ZOOM_MIN);
}

/**
 * The run carries `mapGraph.nodes` as an OBJECT keyed by id; the board reads
 * that one shape (`litNodes`, the fog light, indexes `graph.nodes[id]`).
 */
function indexNodes(nodes) {
  return nodes || {};
}

// Journey pairs, not visited nodes: revisiting a junction must retain every
// actually traversed edge without exposing its untraveled branches.
export function mapTravelEdgesHtml({ nodes, path = [], isDrawn = () => true, authoredMap = null, laneEdge = new Set(), allRoutes = false, px, py }) {
  const byId = Object.fromEntries(nodes.map(node => [node.id, node]));
  const pairs = new Set();
  const key = (a, b) => JSON.stringify([a, b]);
  for (let i = 1; i < path.length; i++) pairs.add(key(path[i - 1], path[i]));
  let html = '';
  for (const node of nodes) {
    if (!isDrawn(node.id)) continue;
    for (const toId of node.next || []) {
      const to = byId[toId];
      if (!to || !isDrawn(toId)) continue;
      const travelled = pairs.has(key(node.id, toId)) || !!(authoredMap && pairs.has(key(toId, node.id)));
      if (!travelled && !allRoutes) continue;
      const route = authoredMap?.routes.find(row => row.a === node.id && row.b === toId || row.b === node.id && row.a === toId);
      if (route && route.a !== node.id) continue;
      const isLane = laneEdge.has(`${node.id}>${toId}`) || (authoredMap && laneEdge.has(`${toId}>${node.id}`));
      const tag = route ? 'polyline' : 'line';
      const coords = route ? `points="${route.points.map(point => point.join(',')).join(' ')}"` : `x1="${px(node)}" y1="${py(node)}" x2="${px(to)}" y2="${py(to)}"`;
      if (!travelled) {
        // A plain untraveled road (all routes drawn) is a light stroke over painted terrain, which measured
        // 1.2:1 against snow (tools/contrast-audit.mjs, #45 floor 3.0). It takes the traveled road's dark
        // outline so it reads on any ground. A shrine lane keeps its own glow treatment.
        if (!isLane) html += `<${tag} class="map-route-outline" vector-effect="non-scaling-stroke" ${coords}/>`;
        html += `<${tag} vector-effect="non-scaling-stroke" class="map-edge${isLane ? ' shrine-lane' : ''}" ${coords}/>`;
        continue;
      }
      html += `<${tag} class="map-route-outline" vector-effect="non-scaling-stroke" ${coords}/>`;
      html += `<${tag} vector-effect="non-scaling-stroke" class="map-edge traveled${isLane ? ' shrine-lane' : ''}" ${coords}/>`;
    }
  }
  return html;
}

/**
 * watchViewport(el, { read, onChange, delayMs, RO, setTimer, clearTimer })
 * — the camera's STANDING re-fit (#1142). The first-settle observer in
 * `recenter` is one-shot by design: it waits for the first non-zero size and
 * disconnects. Everything after that — root scaling settling a frame late, a
 * tray or banner changing the scrollport's box, a font swap — reached the
 * camera only if it happened to arrive with a window `resize` (map.js). A box
 * change with no window event left `data-camera-viewport` naming a shape the
 * screen no longer had: measured 390x405 against a 433x643 scrollport.
 *
 * THE BASELINE IS THE SIZE WHEN THE WATCH STARTS, not the size the camera was
 * solved for. A manual or saved camera is restored exactly whatever viewport
 * it was saved under (the restore door, above), and comparing against its
 * saved shape would re-centre a player's deliberate view on the very first
 * observation. So only a later CHANGE re-fits. Within 1 px is not a change —
 * the restore door's own tolerance.
 *
 * An optional initial baseline precedes a mount's layout-changing report.
 * Other callers keep the current-box baseline by default.
 * Debounced (a settling layout fires several times in a row; the camera moves
 * once, on the last). The re-fit is a jump, never a glide, so reduced motion
 * needs no branch here. Returns `stop()`; no ResizeObserver means no watch,
 * and says so by returning a no-op rather than throwing.
 */
export function watchViewport(el, {
  read, onChange, initial = null, delayMs = 100,
  RO = typeof ResizeObserver !== 'undefined' ? ResizeObserver : null,
  setTimer = setTimeout, clearTimer = clearTimeout,
} = {}) {
  if (!RO || !el) return () => {};
  const usable = (v) => !!v && v.width > 0 && v.height > 0;
  const same = (a, b) => Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1;
  let last = initial || read();
  let timer = null;
  let stopped = false;
  const fire = () => {
    timer = null;
    if (stopped) return;
    const now = read();
    if (!usable(now)) return; // hidden or detached: not a viewport, keep the baseline
    if (usable(last) && same(now, last)) return;
    last = now;
    onChange(now);
  };
  const ro = new RO(() => {
    if (stopped) return;
    if (timer !== null) clearTimer(timer);
    timer = setTimer(fire, delayMs);
  });
  ro.observe(el);
  return () => {
    stopped = true;
    if (timer !== null) { clearTimer(timer); timer = null; }
    ro.disconnect();
  };
}

/**
 * refitCamera({ look, centerOnCurrent, centerOnNode }) — what a re-fit DOES,
 * kept apart from when one happens. The frame is always solved first (zoom and
 * `data-camera-viewport` are functions of the viewport); then, while a host's
 * tray has the camera looking at one node (`look`, left by `centerOnNode` and
 * cleared by `resetFraming`), that same look is taken again at the same inset.
 * Without the second step a scrollport change under an open destination tray
 * re-centred on the current node and the selected one slid out of the band the
 * tray leaves visible.
 */
export function refitCamera({ look, centerOnCurrent, centerOnNode }) {
  centerOnCurrent();
  if (look) centerOnNode(look.id, { inset: look.inset });
}

/**
 * mountMapBoard(host, { act, viewer, chromeHtml, showLegendControl }) → board
 *
 * `act` — WHAT THE MAP IS. `{ nodes, columns, actNumber, startIds, bossId }`.
 *   `nodes` is the run's object keyed by id.
 *   `columns` absent falls back to the widest column in use AND SAYS SO — a
 *   silent fallback here re-opens the class of defect it was added to close.
 *
 * `viewer` — WHO IS LOOKING. Every field is legitimately different per client:
 *   `meta`      the viewer's own settings (map zoom, map reveal). May be absent.
 *   `reachable` Set of ids this viewer may act on.
 *   `current`   the id being stood on, or null.
 *   `path`      the ids already travelled, in order. Feeds the fog light.
 *   `mode`      'fog' | 'path'; omitted, it is read from `meta`.
 *   `reveal`    the Sealstone Key.
 *   `shrineGlow` OPTIONAL override for the shrine-lane setting. Omitted, it is
 *              read from `meta` — the setting is the player's, and this exists
 *              so a harness can pose both answers without writing a profile.
 *   `mark`      (node) → extra SVG inside the node's <g>. Vote pips live here.
 *   `classes`   (node) → extra classes. `my-vote` lives here.
 *   `tooltip`   (node, reading) → html.
 *   `onPick`    (id, { shownType, revealed }) → void, fired only for reachable
 *               nodes; the reading is what this board drew for the node.
 *
 * `chromeHtml` is emitted BETWEEN the scrollport and the tap note, and the
 * position is a fix rather than a preference: `.hint-bar` is fixed to the bottom
 * of the viewport, so once the zoom bar stopped floating the two claimed one
 * band and the hint pill sat on top of the − and the ⊙ (map.css:47).
 * `showLegendControl` adds the solo map's help control to the bottom row. A board
 * without a matching legend popover omits it.
 *
 * Returns `{ scroll, svg, counts, recenter, stepZoom, resetFraming, teardown }`.
 * KEYS ARE NOT OWNED HERE. Each screen wires its own — the solo map's handler
 * carries a veil guard and a re-mount singleton that are the screen's business,
 * and a second listener living in here would be the third thing stepping the
 * zoom twice.
 */
export function mountMapBoard(host, { act, viewer = {}, chromeHtml = '', showLegendControl = false }) {
  const byId = indexNodes(act.nodes);
  const nodes = Object.values(byId);
  const maxFloor = Math.max(...nodes.map((n) => n.floor));

  // COLUMNS COME FROM THE GRAPH, not from a literal. This was `7 * COL_X + 60`
  // in two renderers, so an act tuned to 6 or 9 columns drew its SVG at 7
  // regardless — a tunable map whose view ignores the tuning is not tunable.
  let columns = act.columns;
  if (typeof columns !== 'number') {
    columns = Math.max(...nodes.map((n) => n.col)) + 1;
    console.warn(`[mapboard] no \`columns\` on this graph; drawing ${columns} derived from the nodes in use.`);
  }

  const width = act.authoredMap?.width || svgWidth(columns);
  const height = act.authoredMap?.height || svgHeight(maxFloor);
  const px = n => mapPoint(n, height).x;
  const py = n => mapPoint(n, height).y;

  const reachable = viewer.reachable instanceof Set ? viewer.reachable : new Set(viewer.reachable || []);
  const traveled = viewer.traveled instanceof Set ? viewer.traveled : new Set(viewer.path || []);
  const current = viewer.current || null;
  const map = { nodes: byId, startIds: act.startIds || [], bossId: act.bossId, bossIds: act.bossIds };
  const run = { mapNodeId: current, path: viewer.path || [] };
  const app = host;
  const reveal = !!viewer.reveal;
  const freePan = resolveMapFreePan(viewer.meta);

  // WHAT THE VIEWER KNOWS, derived once and read by everything below — the node
  // loop, the edges, and the camera's look-ahead. Deriving it twice is how a
  // camera comes to frame a node nobody painted.
  const mode = viewer.mode || (viewer.meta ? resolveMapMode(viewer.meta) : MAP_MODE_DEFAULT);
  const fog = mode === 'fog';
  const know = mapKnowledge({
    graph: map,
    run: { path: viewer.path || [], mapNodeId: current, gameProfile: viewer.gameProfile },
    mode,
    reveal,
  });
  const isDrawn = (id) => know.drawn.has(id);

  // ---- the shrine lane ---------------------------------------------------
  //
  // "as new paths open, the path to the nearest shrine should have a glowing
  // effect. (make this toggleable in the settings)" — Constantine, 2026-08-16.
  //
  // THE LANE IS THE VIEWER'S, NOT THE ACT'S, which is why it is computed here
  // beside the knowledge and not handed in by the screen: it is aimed from
  // where THIS viewer is standing, and two players on one act have two lanes.
  //
  // CLIPPED TO WHAT IS DRAWN, and the clip is the whole safety of the feature.
  // Under fog the walk to the nearest shrine runs through nodes the player has
  // not earned; painting the lane over them would leak the act's shape through
  // a highlight, and it would be the one thing here a player could not un-see.
  // So a node glows only if it is drawn, and an edge only if BOTH its ends are
  // — the same rule the edge loop below already applies, for the same reason.
  const glowOn = viewer.shrineGlow !== undefined
    ? !!viewer.shrineGlow
    : resolveShrineGlow(viewer.meta);
  const lane = glowOn
    ? shrineLane({ graph: map, run })
    : [];
  const laneNodes = new Set(lane.filter(isDrawn));
  const laneEdge = new Set();
  for (let i = 0; i + 1 < lane.length; i++) {
    if (isDrawn(lane[i]) && isDrawn(lane[i + 1])) laneEdge.add(`${lane[i]}>${lane[i + 1]}`);
  }

  // ---- edges (a traveled edge = consecutive pair in the path) ----
  //
  // AN EDGE NEEDS BOTH ITS ENDS. Under fog the nodes one step past the split are
  // hidden, so their edges are not drawn either — the line stops where the light
  // does. In `path` mode nothing is hidden and this filter is the identity.
  const edgeSvg = mapTravelEdgesHtml({ nodes, path: viewer.path || [], isDrawn, authoredMap: act.authoredMap, laneEdge, allRoutes: !!viewer.allRoutes && !act.authoredMap, px, py });

  // Terrain uses the same discovered nodes as the navigation layer. The saved
  // path makes the reveal persistent, including previously visible branches.
  const world = act.authoredMap || worldMapForRun(act);
  // The painting is framed so the act's start sits on its region's biome (mapPaintingFrame.js).
  const paintingAnchor = act.authoredMap ? null : world.biomes?.[actRegionId(act)] || null;
  const paintingArt = MAP_ART[world.map]?.levels.at(-1);
  let paintingFrameNow = null; // the frame last applied; terrainAt reads the painting under a node through it
  const startNodes = (act.startIds || []).map(id => byId[id]).filter(Boolean);
  const paintingStart = startNodes.length
    ? { x: startNodes.reduce((t, n) => t + px(n), 0) / startNodes.length, y: startNodes.reduce((t, n) => t + py(n), 0) / startNodes.length }
    : null;
  const groundSvg = act.authoredMap ? authoredMapTerrainHtml({ art: act.authoredMap, fog, visited: nodes.filter(n => traveled.has(n.id) || n.id === current).map(n => mapPoint(n, height)) }) : mapTerrainHtml({
    world, width, height, fog,
    points: nodes.filter(n => isDrawn(n.id)).map(n => ({ id: n.id, x: px(n), y: py(n) })),
  });

  // The per-act parchment tone rides the SCROLLPORT, not the <g> inside the SVG:
  // a custom property inherits DOWN, and both the ground rect and the
  // scrollport's own background need to read it.
  host.insertAdjacentHTML('beforeend', `
    <div class="map-frame">
    <!-- data-pan-axis reports the Advanced preference applied by the board.
         It is written after mount beside the other camera evidence fields. -->
    <div class="map-scroll${fog ? ` ${parchmentClass(act.actNumber)}` : ''}" data-map-mode="${mode}"${act.authoredMap ? '' : ' data-terrain="generated"'}${freePan ? ' data-scroll-axis="x" data-scroll-axis-why="Two-axis map dragging is enabled by the player in Advanced settings."' : ''}>
      <div class="map-canvas">
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
          ${groundSvg}
          <text class="map-act-title" x="${width / 2}" y="24" text-anchor="middle" fill="var(--gold)" font-size="17" letter-spacing="4" font-family="Georgia,serif">${esc(ActTitle(act.actNumber, act.seatName))}</text>
          ${edgeSvg}
          <!-- BOTH AN ID AND A CLASS, and the id is not decoration: two
               instruments key on the ids map-nodes, zoom-in, zoom-out and
               zoom-reset (tools/mapreach.mjs, tools/seedrefuses.mjs). They are
               this board's public handles. The class is what the board queries
               itself by, scoped to its own host, so nothing here depends on
               there being exactly one map in the document: the id is the
               contract, the class is the mechanism.
               NO BACKTICKS IN THIS BLOCK. It sits inside a template literal and
               I put four in on the first draft; the string closed, the screen
               stopped mounting, node --check said the file was fine, and every
               instrument reported did-not-mount rather than a syntax error.
               map.js warned about exactly this, three comments running, and I
               read the warning and did it anyway. -->
          <g id="map-nodes" class="map-nodes"></g>
        </svg>
      </div>
    </div>
      ${fog ? '<div class="map-vignette" aria-hidden="true"></div>' : ''}
    </div>
    ${chromeHtml}
    <!-- THE DELIVERED TAP SIZE, SAID WHERE THE PLAYER IS — and SILENT whenever
         the promise is kept. Sunna's rule, in her own words about her own
         proposal: "a line that says the same thing every time you open the
         screen is not a warning, it is decoration with a worried face."
         Every number in it is READ, never typed. -->
    <p class="as-status map-tapnote" hidden></p>
    <!-- THE OFF-SCREEN CHOICE, SAID WHERE THE PLAYER IS — the tap note's
         sibling, same discipline: SILENT whenever the promise is kept. It
         exists because the camera owns the horizontal axis now (sizeSvg): a
         choice clipped sideways at a player-chosen zoom cannot be dragged to —
         the trained gesture died with the travel — and the only recovery is
         the ladder (−) or ⊙. Measured before this note existed (Sunna,
         2026-08-14, 40 seeds x both phone shapes): at manual 200% every
         floor-11 edge column ships its ONLY next step wholly off screen with
         nothing but a line of edge ink to say so. report() drives it from
         the same overflow the confession reads, so the note and data-framing
         cannot disagree. Still no backticks. -->
    <p class="as-status map-clipnote" hidden></p>
    <!-- OUTSIDE the scrollport, and that is the whole fix (EldenSpire#28).
         The zoom controls used to be the last child of .map-scroll,
         absolutely positioned over it, so they covered a piece of the pannable
         canvas. WHICH piece is a coincidence of shape x map zoom x pan offset x
         seed, and at 412x915 the coincidence was two map nodes a player could
         see and could not tap. A sibling is laid out in the flow beside the
         scrollport, so the scrollport is smaller by exactly the bar and there is
         no offset left for a node to be trapped at. Still no backticks. -->
    <div class="map-zoom as-band foot as-band-row end">
      ${html(iconButton({ glyph: '−', label: 'Zoom out', id: 'zoom-out', className: 'zbtn zoom-out' }))}
      ${html(iconButton({ glyph: '⊙', label: 'Reset / center', id: 'zoom-reset', className: 'zbtn zoom-reset' }))}
      ${html(iconButton({ glyph: '+', label: 'Zoom in', id: 'zoom-in', className: 'zbtn zoom-in' }))}
      ${showLegendControl ? html(iconButton({ glyph: '?', label: 'Map legend', id: 'map-legend', className: 'zbtn map-legend-btn' })) : ''}
    </div>`);

  const scroll = host.querySelector('.map-scroll');
  const svgEl = scroll.querySelector('svg');
  const g = scroll.querySelector('.map-nodes');
  const tapNote = host.querySelector('.map-tapnote');
  const clipNote = host.querySelector('.map-clipnote');

  let drawnCount = 0;
  // What each drawn node shows, as onPick hands it: a redraw that restores a
  // selection reads the destination's reading back from here (readingOf).
  const drawnReadings = new Map();
  for (const n of nodes) {
    // HIDDEN IS NOT `display:none` — the element is never created. A node the
    // player is not meant to know exists must not be in the DOM for a curious
    // one to read, and an absent element cannot be un-hidden by a stylesheet.
    const rung = know.rung.get(n.id);
    if (rung === HIDDEN) continue;
    drawnCount++;
    const isReachable = reachable.has(n.id);
    // PRESENTATION KEYS ON THE RUNG, NEVER ON THE TYPE. A `placed` node draws the
    // unknown mark whatever it actually is, so the day the ladder gains a reason
    // to place a node that is not an `event`, its true kind cannot leak through.
    const rd = nodeReading(n, { reveal });
    const shownType = rung === KNOWN ? rd.shownType : 'event';
    const revealed = rung === KNOWN && rd.revealed;
    drawnReadings.set(n.id, { shownType, revealed });
    const extra = viewer.classes ? viewer.classes(n) : '';
    const cls = [
      'map-node',
      shownType,
      `k-${rung}`,
      traveled.has(n.id) || n.id === current ? 'visited' : '',
      n.id === current ? 'current' : '',
      laneNodes.has(n.id) ? 'shrine-lane' : '',
      isReachable ? 'reachable' : '',
      revealed ? 'revealed' : '',
      extra,
    ].filter(Boolean).join(' ');
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    el.setAttribute('class', cls);
    // The node's id on the element — so an instrument can compare the SET the
    // page drew against the set the ladder says it should have. It leaks nothing
    // a fogged player must not have: only DRAWN nodes get an element, and the id
    // is a floor and a column, never a type.
    el.dataset.node = n.id;
    if (shownType === 'boss' && n.destinationLabel) {
      el.setAttribute('aria-label', `Boss: ${n.destinationLabel}`);
      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = n.destinationLabel;
      el.appendChild(title);
    }
    // THE RADIUS IS SOLVED FROM THE TAP FLOOR (model/map/mapview.js), and it is the
    // node's own in every mode and on every screen: fog changes WHICH nodes are
    // drawn and never HOW BIG one is, and neither does having a partner.
    const r = nodeRadius(n.type);
    // The per-viewer mark rides LAST so it draws over the node, and it is given
    // the geometry rather than left to re-derive it — a second copy of `y()` is
    // how this whole file came to be needed.
    const mark = viewer.mark ? viewer.mark(n, { x: px(n), y: py(n), r }) : '';
    el.insertAdjacentHTML('beforeend', `${mapNodeInk({ type: shownType, x: px(n), y: py(n), radius: r, reachable: isReachable })}${mark || ''}`);
    if (isReachable && viewer.onPick) {
      // `(pointer: coarse)` describes only the primary device and is wrong on
      // hybrids. Keep the pointer that made this activation beside the node;
      // PointerEvent-backed clicks carry it themselves, while pointerdown is
      // the fallback for browsers that still deliver a plain click event.
      let pickPointerType = 'mouse';
      el.addEventListener('pointerdown', (ev) => { pickPointerType = ev.pointerType || 'mouse'; });
      el.addEventListener('click', (ev) => {
        const pointerType = ev.pointerType || pickPointerType;
        pickPointerType = 'mouse';
        viewer.onPick(n.id, { shownType, revealed }, { pointerType });
      });
    }
    // A reachable node's tap is a SELECTION (the tray answers it), not an
    // explanation. Unreachable nodes have no selection handler, so keep their
    // second-tap explanation available to touch users without hover or focus.
    if (viewer.tooltip) attachTooltip(el, () => viewer.tooltip(n, { shownType, revealed, reachable: isReachable }), { secondTap: !isReachable });
    g.appendChild(el);
  }

  // THE SCREEN SAYS WHAT IT DREW — a fog that cannot report its own census
  // cannot be caught covering the wrong thing. The count is the DOM's, counted
  // while appending, never re-derived from the ladder it is meant to check.
  scroll.dataset.world = world.id;
  scroll.dataset.mapPlate = 'loading';
  mountMapDetail(scroll, scroll.querySelector('.map-detail-surface'), world.map);
  const terrain = scroll.querySelector('.terrain-detail');
  terrain.addEventListener('load', () => { scroll.dataset.mapPlate = 'ok'; });
  terrain.addEventListener('error', () => { scroll.dataset.mapPlate = 'missing'; });
  scroll.dataset.nodesDrawn = String(drawnCount);
  scroll.dataset.nodesTotal = String(nodes.length);
  scroll.dataset.nodesHidden = String(know.counts.hidden);
  scroll.dataset.nodesPlaced = String(know.counts.placed);
  // WHAT THE BOARD SAYS IT GLOWED — the same discipline as the fog census one
  // line up, and for the same reason: a lane that cannot report itself cannot
  // be caught painting through the fog. This is the CLIPPED lane, i.e. exactly
  // the set that should carry `.shrine-lane` in the DOM, so an instrument can
  // compare two sets rather than trust one count. The full walk is deliberately
  // NOT published: it names nodes the player has not earned.
  scroll.dataset.shrineLane = [...laneNodes].join(',');
  scroll.dataset.panAxis = freePan ? 'both' : 'vertical';

  // Settings owns the DEFAULT. The run owns what the player subsequently did
  // with the on-map ladder and camera. A changed Settings value invalidates the
  // old live view explicitly, so the Settings control never looks dead.
  const setting = String((((viewer.meta || {}).settings || {}).mapZoom) ?? MAP_ZOOM_DEFAULT);
  const candidate = viewer.viewState;
  // Fit is a viewport promise, not a portable camera coordinate. A fit solved
  // on desktop must be recomputed when that run opens on a phone; manual and
  // saved views remain exact because they are deliberate player choices.
  const fitViewportMatches = candidate && candidate.framing === 'fit'
    ? Number.isFinite(candidate.viewportWidth)
      && Number.isFinite(candidate.viewportHeight)
      && Math.abs(candidate.viewportWidth - scroll.clientWidth) <= 1
      && Math.abs(candidate.viewportHeight - scroll.clientHeight) <= 1
    : true;
  const restored = candidate && candidate.actNumber === act.actNumber
    && candidate.nodeId === (run.mapNodeId || null)
    && candidate.setting === setting
    && candidate.panAxis === (freePan ? 'both' : 'vertical')
    && Number.isFinite(candidate.zoom) && candidate.zoom > 0
    && ['fit', 'saved', 'manual'].includes(candidate.framing)
    && Number.isFinite(candidate.scrollLeft) && candidate.scrollLeft >= 0
    && Number.isFinite(candidate.scrollTop) && candidate.scrollTop >= 0
    && Number.isFinite(candidate.aimX)
    && fitViewportMatches
    ? candidate : null;
  const saved = restored ? clampZoom(restored.zoom) : savedZoom(viewer.meta);
  let framing = restored ? restored.framing : (saved == null ? 'fit' : 'saved');
  let zoom = saved == null ? ZOOM_MIN : saved;
  // What a host's tray covers at the foot of the scene while it is open, in
  // local px (screens/map.js). The content box grows by it at the bottom so a
  // node near the foot can still be centred in the part left visible.
  let insetBottom = 0;
  let glideFrame = 0;

  // ---- zoom + centering (SPEC §7.1 map UX) ----
  // `scroll` and `svgEl` were scoped to this board above.

  // WHAT THE PLAYER CAN SCROLL TO IS DERIVED FROM WHAT IS PAINTED — the ink,
  // never the column grid. Two of Constantine's instructions land on this one
  // expression, and they had the same cause from opposite sides.
  //
  //   "the current node should be centered on the screen both vertically and
  //    horizontally"
  //   "for mobile, I should only be scrolling up and down, rarely left and
  //    right … rearrange things to keep everything visible in the vertical
  //    dimension"
  //
  // MEASURED AT dev (cd3da94), 390x844, the shipped default zoom: the scrollport
  // is 433x756 local px and the canvas was 834x775 — 401 px of scroll ACROSS,
  // the axis he has just banned, and 19 px DOWN, the axis he wants centred. The
  // vertical camera was not merely inaccurate, it was arithmetically impossible:
  // the entrance sits 293 px below the viewport centre and there were 19 px of
  // travel to close it with. Clamping (#…, my own last commit) made that
  // failure REPORTABLE. It could not make it succeed.
  //
  // BOTH NUMBERS COME FROM ONE MISTAKE: the scrollable area was `columns * COL_X
  // + 60` tall and wide — the shape of the ACT — while the shape of what is
  // DRAWN is 259 px wide under fog and the full 623 px of the climb tall. So the
  // player was given a canvas whose empty half was pannable and whose full half
  // was not.
  //
  // Both axes derive their extent from painted ink rather than the column grid.
  // Vertical always grows by half a viewport so every painted point can be
  // centred. With Two-axis map dragging on, horizontal does the same; with it
  // off, the horizontal content box is exactly the viewport and the viewBox is
  // centred on aimX, preserving the former vertical-only camera. This is viewBox
  // geometry rather than CSS padding, so the scrollport and SVG agree at every
  // offset and node coordinates remain untouched.
  const titleEl = svgEl.querySelector('.map-act-title');
  const inkBox = framingBox(nodes.filter((n) => isDrawn(n.id)), height) || { x0: 0, y0: 0, x1: width, y1: height };
  // The whole act's bounds, discovered or not: the painting is framed against
  // these so a fog reveal that widens inkBox never re-frames (rescales) art and
  // terrain zones under nodes already on screen. The camera keeps inkBox.
  const actBox = framingBox(nodes, height) || inkBox;
  // The content box last APPLIED to the element, in SVG units. Read by the
  // camera and by `report`, so the three cannot disagree about where zero is.
  let content = { x0: 0, y0: 0, w: width, h: height };
  // WHERE THE CAMERA POINTS ON THE HORIZONTAL AXIS, in SVG units. Written by
  // `centerOnCurrent` (the current node's column, or the
  // entrance aim's centre, nudged so a fitting decision box is never cut);
  // read by `apply`, which centres the viewBox on it. Before the first
  // centring it is the ink's own centre, the honest place to stand when
  // nothing has been aimed at yet.
  let aimX = restored ? restored.aimX : (inkBox.x0 + inkBox.x1) / 2;
  let restorePending = !!restored;
  let restoreWrite = null; // where the restore put the camera; null once a refit moved it
  let viewCommitTimer = null;
  let pendingViewCommit = null;
  // THE VIEWPORT THE CAMERA WAS LAST SOLVED AGAINST — the promise a `fit`
  // makes, and the only thing `fitViewportMatches` above has to check it with.
  // It is written where the camera is COMPUTED from viewport geometry
  // (centerOnCurrent), inherited from a restored view, and never re-read at
  // emit time. Reading it live was the bug: a viewport change fires a `scroll`
  // event — the browser clamps scrollTop to the new extent — and the debounce
  // below snapshots the camera, so the snapshot stamped the NEW measurements
  // onto a fit solved for the OLD ones. The map screen does re-fit a live board
  // on `resize` (map.js), but that is two animation frames away and lands on
  // whatever layout stage it catches; the clamp's scroll event does not wait
  // for it. So a desktop fit could reach the next mount wearing the phone's
  // measurements, match, and be restored as though it had been solved there.
  // Measured at 1200x730 -> 390x844 before this: the phone resumed that camera
  // at scrollTop 1756.7, where the phone's own fit stands at 1953.3.
  //
  // AND THE BOARD SAYS WHICH SHAPE IT SOLVED FOR, the same discipline as the
  // fog census and the shrine lane one field over: a promise that cannot report
  // itself cannot be caught being broken. `data-camera-restore` says which
  // DOOR the camera came through, which on a live resize is a race — that
  // two-frame re-fit can leave the run holding a phone-solved fit, and
  // `restored` is then the right answer. `data-camera-viewport` says the one
  // thing the door cannot: the shape the camera in force was measured against.
  let solvedViewport = null;
  let viewportBeforeReport = null;
  function solveViewport(width, height) {
    if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) return;
    solvedViewport = { width, height };
    scroll.dataset.cameraViewport = `${Math.round(width)}x${Math.round(height)}`;
  }
  if (restored) solveViewport(restored.viewportWidth, restored.viewportHeight);

  scroll.dataset.cameraRestore = restored ? 'restored' : (candidate ? 'recomputed' : 'new');

  function viewSnapshot() {
    return {
      actNumber: act.actNumber,
      nodeId: run.mapNodeId || null,
      setting,
      panAxis: freePan ? 'both' : 'vertical',
      zoom,
      framing,
      scrollLeft: scroll.scrollLeft,
      scrollTop: scroll.scrollTop,
      aimX,
      viewportWidth: solvedViewport ? solvedViewport.width : scroll.clientWidth,
      viewportHeight: solvedViewport ? solvedViewport.height : scroll.clientHeight,
    };
  }

  function emitViewState(commit = false, snapshot = viewSnapshot()) {
    if (!scroll.isConnected) return; // the player left the map while a commit was pending
    if (viewer.onViewStateChange) viewer.onViewStateChange(snapshot, { commit });
  }
  // TWICE WHEN THE FIRST PASS MOVED THE VIEWPORT, and this is the one
  // non-obvious line in the change. Applying a content box can add or remove a
  // CLASSIC scrollbar (this scrollport asks for `scrollbar-width: thin`, not
  // overlay), and a scrollbar takes layout width — which is the very number the
  // pads were computed from. One pass would centre against a viewport that no
  // longer exists by the time it lands, off by the scrollbar, on desktop only,
  // silently. So the viewport is read before and after the first pass, and only
  // a changed viewport earns the second. Without a change the second pass would
  // write exactly what the first wrote: the inputs are the same, and the writes
  // do not move the scroller. (W5a: the unconditional second pass cost a forced
  // layout per tap, four per map tap across centring and the glide's land.)
  //
  // `sizedThisFrame` / `sizedAim` let a glide's landing skip a second solve that
  // centerOnNode has just made in the same tick; see `land` in glideTo.
  let sizedThisFrame = false;
  let sizedAim = NaN;
  function sizeSvg() {
    const cw = scroll.clientWidth;
    const ch = scroll.clientHeight;
    apply();
    if (scroll.clientWidth !== cw || scroll.clientHeight !== ch) apply();
    sizedAim = aimX;
    if (!sizedThisFrame && typeof requestAnimationFrame === 'function') {
      sizedThisFrame = true;
      requestAnimationFrame(() => { sizedThisFrame = false; });
    }
  }
  let frameCache = { key: '', frame: null };
  function apply() {
    // Before the first layout the viewport is 0 and there is no half-viewport to
    // grow by; the plain canvas is the honest fallback and the ResizeObserver
    // below re-runs this the moment a real size exists.
    const padY = scroll.clientHeight > 0 ? scroll.clientHeight / (2 * zoom) : 0;
    const viewportW = scroll.clientWidth > 0 ? scroll.clientWidth / zoom : (inkBox.x1 - inkBox.x0);
    // In two-axis mode the ink grows by half a viewport on each side, matching
    // the vertical camera: every painted point can be brought to the centre.
    // Turning the setting off retains the former viewport-wide, aim-centred box.
    const padX = freePan && scroll.clientWidth > 0 ? viewportW / 2 : 0;
    const w = freePan ? (inkBox.x1 - inkBox.x0) + 2 * padX : viewportW;
    const x0 = freePan ? inkBox.x0 - padX : aimX - w / 2;
    const y0 = inkBox.y0 - padY;
    // PLUS WHAT A TRAY COVERS at the foot (insetBottom): the box grows at the
    // bottom only, so y0 and everything above it are untouched and nothing
    // shifts when a host opens or closes one.
    const h = (inkBox.y1 - inkBox.y0) + 2 * padY + insetBottom / zoom;
    content = { x0, y0, w, h };
    svgEl.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`);
    svgEl.style.width = `${w * zoom}px`;
    svgEl.style.height = `${h * zoom}px`;
    // THE GROUND IS THE VIEWBOX, not the act's canvas. The wash and the act
    // plate were sized `0 0 width height`; grown content would have ended the
    // parchment in the middle of the screen with the scrollport's background
    // carrying on in the same tone — invisible today, and a seam the day Freja's
    // plates land. The terrain shares this viewport-wide ground too: fitting
    // the painting to a one-column route graph leaves a narrow strip of art.
    // Its SVG image uses a uniform cover fit, so architecture never stretches.
    // Framed against the ground the camera can ever show (free pan: the ink or
    // the viewport centred on it; otherwise every aimX +- w/2 from the ink's
    // columns, so an end-column node never shows bare paper), not this frame's viewBox: a pan moves
    // x0 and must only translate the painting. Re-solved when the act, board
    // size or zoom changes (the key), never per glide frame. The ground is the
    // whole act (actBox), not what fog has revealed, and leaves out a tray's
    // inset (temporary camera padding under the tray): either would rescale
    // the painting, and move terrain zones, under nodes already on screen.
    const actPadX = freePan && scroll.clientWidth > 0 ? viewportW / 2 : 0;
    const frameBox = paintingGround({
      ink: actBox,
      w: freePan ? (actBox.x1 - actBox.x0) + 2 * actPadX : viewportW,
      y0: actBox.y0 - padY,
      h: (actBox.y1 - actBox.y0) + 2 * padY,
      aim: freePan ? null : { min: actBox.x0, max: actBox.x1 },
    });
    const frameKey = paintingFrameKey(frameBox);
    if (!paintingAnchor || !paintingArt || !paintingStart) frameCache = { key: '', frame: null };
    else if (frameCache.key !== frameKey) {
      frameCache = { key: frameKey, frame: paintingFrame({ anchor: paintingAnchor, aspect: paintingArt.width / paintingArt.height, box: frameBox, start: paintingStart }) };
    }
    const frame = frameCache.frame;
    paintingFrameNow = frame;
    const painting = svgEl.querySelector('.map-painting');
    if (painting) {
      if (frame) painting.setAttribute('transform', frame.transform); else painting.removeAttribute('transform');
      painting.dataset.flipX = frame?.flipX ? '1' : '0';
      painting.dataset.flipY = frame?.flipY ? '1' : '0';
      painting.dataset.framed = frame ? 'biome' : 'cover';
    }
    for (const el of svgEl.querySelectorAll('.map-fog-ground > rect, .map-fog-ground > image, .map-terrain .terrain-detail')) {
      if (frame && el.classList.contains('terrain-detail')) {
        el.setAttribute('x', '0'); el.setAttribute('y', '0');
        el.setAttribute('width', String(frame.cw)); el.setAttribute('height', String(frame.ch));
        continue;
      }
      el.setAttribute('x', String(x0));
      el.setAttribute('y', String(y0));
      el.setAttribute('width', String(w));
      el.setAttribute('height', String(h));
    }
    // The act title rides the CONTENT's centre line, not the act's — the camera
    // moves it to the column the player is standing in a moment later
    // (`centerOnCurrent`), and this is the value it holds before the first
    // centring. Under fog a door and a boss can share one column: the ink is
    // then ~57 SVG units wide, and a title pinned to `width / 2` would have
    // fallen outside the viewBox and simply not drawn.
    if (titleEl) titleEl.setAttribute('x', String(x0 + w / 2));
  }
  function applyZoom(center) {
    sizeSvg();
    if (center) centerOnCurrent();
  }

  // THE FRAMING SET — the decision on this screen, and nothing else. The node
  // the player stands on, plus every node they can move to. At run start there
  // is no current node, so it is the entrances themselves.
  function framingNodes() {
    const rs = nodes.filter((n) => reachable.has(n.id));
    const cur = run.mapNodeId && map.nodes[run.mapNodeId] ? map.nodes[run.mapNodeId] : null;
    return cur ? [cur, ...rs] : rs;
  }

  // ONE FLOOR OF LOOK-AHEAD — where each of those choices leads. Fitting the
  // decision ALONE is correct and reads like a microscope: mid-climb the framing
  // set is two or three nodes, so the fit pins the ladder at its 2x ceiling and
  // the act stops looking like a climb. This set is a PREFERENCE, never a
  // promise: the zoom fits it when it can, and the guarantee stays the framing
  // set, because the zoom that fits a superset always fits the set inside it.
  //
  // AND UNDER FOG THE LOOK-AHEAD IS EMPTY, BY CONSTRUCTION AND ON PURPOSE. The
  // nodes one step past the split are exactly the ones the fog is covering, so
  // aiming the camera at them would frame blank parchment and push the decision
  // off centre — a camera that knows more than the screen does. `isDrawn` is the
  // same predicate the node loop and the edges use, so there is one answer to
  // "is this on screen" rather than three. In `path` mode nothing is hidden and
  // the filter is the identity: the shipped framing is unchanged, which is what
  // keeps `tools/mapfit.mjs`'s numbers comparable across this commit.
  function contextNodes() {
    const fs = framingNodes();
    const seen = new Set(fs.map((n) => n.id));
    const out = [...fs];
    for (const n of fs) {
      for (const id of n.next) {
        if (!seen.has(id) && map.nodes[id] && isDrawn(id)) { seen.add(id); out.push(map.nodes[id]); }
      }
    }
    return out;
  }

  // THE ENTRANCE FRAME — the ONE position where the aim is not a node the player
  // is standing on, because there isn't one yet.
  //
  //   "when the act starts it show the start node and the end node"
  //                                        — Constantine, quoted in map/mapknowledge.js
  //
  // THE FOG ALREADY OBEYED THAT SENTENCE AND THE CAMERA THEN UNDID IT. The boss
  // is lit from the first frame — `mapfog --selftest` holds that property and
  // has watched it go red — and the camera aimed at the door, which put the
  // boss 261 px above the top of a 390x844 screen on 12 of 12 seeds. Both
  // halves were doing their job. Nothing owned the sentence they add up to,
  // and `tools/actends.mjs` is the check that can now say so out loud: 0 of 24
  // cells at 89ec151, and — this is the part that is not about one branch —
  // 0 of 12 DESKTOP cells on `dev` before the camera changed at all.
  //
  // WHY THIS IS AIM AND NOT ZOOM. My own gate note said the two ends "span 692
  // local px against a 680 px port" and therefore needed ~2% of zoom-out on top
  // of the aim. THAT WAS A UNIT ERROR AND THE FIX IS SMALLER THAN I SAID: 692 is
  // LOCAL px (the map's own space, past `--ui-zoom`) and 680 is DEVICE px. In one
  // space it is 692 local against a 756-local port at 390x844 — it fits, with 64
  // px to spare, and aiming is the whole of it. Nothing here touches the zoom, so
  // the player's ladder is never overridden and no tap target shrinks.
  //
  // 1200x730 IS NOT THE SAME CAUSE AND IS DELIBERATELY NOT FIXED HERE. Same aim
  // defect, plus a second one underneath it: that port is 549 local px and the
  // ends span 692, so no aim can show both. Nor can any legal zoom — the ladder
  // floors at 100%, which still spans 603 px, and the zoom that WOULD fit (0.79)
  // delivers a 34 px map node against a 44 px tap floor. Showing both ends on a
  // 730-tall window is a LAYOUT question (that screen spends 165 px on chrome),
  // not a camera one, and it wants its own card rather than a camera that
  // quietly breaks the tap floor. So when the pair does not fit, this returns to
  // the shipped behaviour — the door centred — and SAYS SO in `data-entrance-*`
  // rather than failing the way it used to, which was silently.
  //
  // It is not in tension with "the current node should be centered on the screen
  // both vertically and horizontally": at the entrance there IS no current node.
  // The doors stand in for it, and the moment the player takes one step `cur`
  // exists and this function is never called again for that act.
  // AND THE ACT'S NAME IS PART OF THE ESTABLISHING SHOT, not a decoration on top
  // of it. My first draft framed the two ends and left `ACT I — THE FALLOW
  // MARCHES` HALF CUT BY THE TOP EDGE — photographed, 390x844, every seed: the
  // title's own band is y 99..119 device and the scrollport starts at 110. A
  // clipped word is worse than an absent one, and it is the same complaint that
  // put this whole task on the board. So the frame is chosen from a PREFERENCE
  // LADDER, widest first, and each rung is taken only if it fits at this zoom:
  //
  //   1. the title, the doors and the far end     the act, named, both ends
  //   2. the doors and the far end                his sentence, no caption
  //   3. the doors                                the shipped behaviour
  //
  // Rung 3 is what 1200x730 lands on and it is not a failure mode bolted on — it
  // is today's frame, unchanged, plus a camera that now says it missed.
  function entranceFrame(fs, box) {
    const starts = fs.filter((n) => (map.startIds || []).includes(n.id));
    const doorNodes = starts.length ? starts : fs;
    const doors = framingBox(doorNodes, height) || box;
    // The far end of the climb, and only if it is PAINTED — `isDrawn` is the same
    // predicate the node loop, the edges and the look-ahead use, so the camera
    // can never frame a node nobody drew.
    const terminals = nodes.filter((n) => n.type === 'boss' && isDrawn(n.id));
    if (!terminals.length) return { aim: doors, end: null };
    const endBox = framingBox(terminals, height);
    const ends = framingBox([...doorNodes, ...terminals], height);
    const fits = (b) => b.w * zoom <= scroll.clientWidth && b.h * zoom <= scroll.clientHeight;
    // THE MARGIN IS WHAT THE HALO PAINTS, NOT WHAT IT MEASURES, and my first
    // draft got that wrong in a way only a machine caught: I padded by HALO_PAD
    // and tools/mapreach.mjs went red at 3 cells that were green at 89ec151.
    // The ring pulses to `--halo-peak` (styles/map.css) eight times a second, so
    // its painted reach past a node's own edge is `(r + HALO_PAD) * peak - r` —
    // 15.6 units at the door's radius, not 6. The peak is READ from the
    // stylesheet that animates it rather than retyped here.
    // ONLY THE HALO-WEARERS ARE ASKED. `.reachable` is what puts a ring on a
    // node (see the node loop), and at the entrance that is the doors and never
    // the boss — so padding by the boss's radius would buy margin for a ring
    // nothing paints. It is not free: it costs 2.5 units, and at 390x844 the
    // title rung fits by THREE, so the generous version silently dropped the act
    // title on every seed. Measured, not reasoned about.
    const reach = (n) => {
      const r = nodeRadius(n.type);
      return Math.max(0, (r + HALO_PAD) * haloPeak() - r);
    };
    const pad = Math.max(0, ...doorNodes.map(reach));
    const grow = (b, top) => {
      const g = { x0: b.x0 - pad, y0: b.y0 - top, x1: b.x1 + pad, y1: b.y1 + pad };
      g.w = g.x1 - g.x0;
      g.h = g.y1 - g.y0;
      return g;
    };
    // MEASURED, NOT ASSUMED. The title is `<text>` at a fixed SVG font-size, so
    // its band is whatever the font actually renders — asking the element is one
    // call and a literal here would be a second copy of a metric nothing syncs.
    let band = null;
    try {
      const b = titleEl && titleEl.getBBox();
      if (b && b.height > 0) band = { y0: b.y, y1: b.y + b.height };
    } catch { /* not laid out yet — rung 1 simply isn't offered */ }
    if (band) {
      // The title's own band caps the top: text carries its own margin, and the
      // halo pad above it would only push a rung that already fits by 3 px off
      // the ladder.
      const titled = grow(ends, pad);
      titled.y0 = Math.min(titled.y0, band.y0);
      titled.h = titled.y1 - titled.y0;
      if (fits(titled)) { showTitle(true); return { aim: titled, end: endBox }; }
    }
    // AND WHEN THE TITLE DOES NOT FIT IT IS HIDDEN, NOT LEFT HALF IN. This is
    // the whole reason the rung exists. The frame is centred, so a box smaller
    // than the port leaves margin on both sides, and the title sits in exactly
    // that margin — which is how it came to be sliced at y 99..119 against a
    // port starting at 110. A word cut in half is worse than a word that is not
    // there, and "sometimes sliced, depending on the shape" is worse than
    // either. Mid-climb is untouched: `cur` exists, this function is not called,
    // and the title's visibility is restored the moment it is.
    showTitle(false);
    const both = grow(ends, pad);
    return { aim: fits(both) ? both : doors, end: endBox };
  }
  // One home for "is the act's name on the board", so the two callers cannot
  // disagree about whose turn it is to put it back.
  function showTitle(on) {
    if (titleEl) titleEl.style.visibility = on ? '' : 'hidden';
  }
  // The widest the reachable halo ever paints, read from the stylesheet that
  // animates it (`--halo-peak`, styles/map.css). A number retyped here would be
  // a second copy of a keyframe — and it would be the copy that goes stale,
  // because nothing on screen changes when the camera's idea of the halo is
  // wrong; only mapreach notices.
  function haloPeak() {
    const v = parseFloat(getComputedStyle(scroll).getPropertyValue('--halo-peak'));
    return Number.isFinite(v) && v >= 1 ? v : 1;
  }

  // Scroll so the framing set sits in the middle of the viewport, and — when the
  // zoom is computed — pick the zoom that makes it fit first.
  //
  // WHAT CHANGED AND WHY, because the old shape was correct-looking and broken.
  // It framed a CENTROID and assigned `Math.max(0, …)`: the low end was clamped,
  // NOTHING clamped the high end, and the browser clamped that silently. Asked
  // for scrollTop 263 it got 1, on 39 of 39 nodes at both shapes (Bjorn) — and
  // the function had no way to know, because a write it cannot read back is a
  // camera that cannot miss. Two fixes, and the second is the one that matters:
  //
  //   1. FIT, THEN CENTRE. The centroid was never wrong; the canvas was 834 px
  //      against a 390 viewport and nothing fitted the framing to the content.
  //      A box centre also beats a centroid — a centroid drifts toward whichever
  //      side has more nodes and pushes the lonely one off the edge.
  //   2. CLAMP OURSELVES, THEN SAY WHETHER IT WORKED. We compute the legal range
  //      and land inside it, so the browser has nothing left to correct, and
  //      then we measure the framing box against what is actually on screen and
  //      publish the answer (see `report`).
  //
  // AND WHAT CHANGED TONIGHT — Constantine, 2026-08-08: "the current node should
  // be centered on the screen both vertically and horizontally." The aim was the
  // BOX of the decision (current + every step out of it), which is the right
  // frame and is not what he asked for: the box centre sits about half a row
  // above the node the player is standing on, and at the entrance row the box IS
  // the door, so the camera aimed at a point the player was not. THE AIM IS NOW
  // THE CURRENT NODE ITSELF, and the entrances only stand in for it before the
  // first move, when there is no current node to aim at.
  //
  // It is exact on both axes now because `sizeSvg` gives it the travel (above),
  // not because the arithmetic here got smarter. The two halves are one change
  // and neither works alone.
  function centerOnCurrent() {
    // A hand on ⊙, on the zoom ladder, or a resize: this frame is the newer
    // instruction, so an in-flight glide stops rather than landing on top of it.
    // `resetFraming`'s gliding path calls this to SOLVE its target and starts
    // its own glide immediately afterwards, so nothing is lost there.
    stopGlide();
    const fs = framingNodes();
    if (!fs.length) { report(null, null); return; }
    // THIS is where the camera becomes a function of the viewport — both axes,
    // in every framing mode — so this is where a fit's promise is dated. A zero
    // measurement is not a viewport and must not be recorded as one.
    solveViewport(scroll.clientWidth, scroll.clientHeight);
    if (framing === 'fit' && scroll.clientWidth > 0 && scroll.clientHeight > 0) {
      // The decision must fit; the look-ahead is fitted too when it costs
      // nothing, and `min` is what makes that safe — the context box contains
      // the decision box, so the zoom that fits it fits the decision as well.
      const zDecision = fitZoom(framingBox(fs, height), scroll.clientWidth, scroll.clientHeight);
      const zContext = fitZoom(framingBox(contextNodes(), height), scroll.clientWidth, scroll.clientHeight);
      const z = clampZoom(Math.min(zDecision, zContext, MAP_PRESENTATION.boardOpenZoomMax));
      if (Math.abs(z - zoom) > 0.0005) zoom = z;
    }
    const box = framingBox(fs, height);
    // THE AIM. The node under the player's feet; before the first move, the
    // centre of the doors — which `entries: 1` has made a single door, so on a
    // new game this is one node and not an average of several.
    const cur = run.mapNodeId && map.nodes[run.mapNodeId] ? map.nodes[run.mapNodeId] : null;
    // Past the first step the act's name goes back on the board unconditionally
    // — mid-climb framing is not this change's subject and must be byte-for-byte
    // what it was.
    if (cur) showTitle(true);
    const entrance = cur ? null : entranceFrame(fs, box);
    const aim = cur ? framingBox([cur], height) : entrance.aim;

    // CENTRED UNLESS CENTRING WOULD HIDE THE CHOICE — the clause survives the
    // axis moving house, verbatim in its logic: the centre is a TARGET and the
    // decision is a FLOOR. Nudge the aim by the smallest amount that keeps the
    // framing box wholly inside the viewport-wide content box, and only when it
    // fits at this zoom — when it cannot fit, nothing here can save it, the
    // node under the player's feet stays centred, and `report` says so.
    aimX = (aim.x0 + aim.x1) / 2;
    const half = (scroll.clientWidth > 0 ? scroll.clientWidth / zoom : (inkBox.x1 - inkBox.x0)) / 2;
    if (box.x1 - box.x0 <= 2 * half) {
      aimX = Math.min(box.x0 + half, Math.max(box.x1 - half, aimX));
    }

    // ALWAYS, not only when the zoom moved: the content box is a function of
    // the viewport as well as the zoom, this is the first call after a resize —
    // and the viewBox now carries the horizontal aim, so sizing must follow it.
    sizeSvg();
    // THE ACT TITLE FOLLOWS THE AIM, and this is a fix for something that was
    // already broken rather than for something I broke. `ACT I · THE FALLOW
    // MARCHES` was pinned to the middle of the act's canvas while the camera
    // looked wherever the player was, so it arrived cut off at a screen edge —
    // "ALLOW MARCHES" in the shot of `dev` I took before touching any of this.
    // The camera knows where it is pointing; the title is one attribute away
    // from being centred over it.
    if (titleEl) titleEl.setAttribute('x', String(aimX));

    // THE VERTICAL HALF IS THE SCROLLER'S, unchanged in its logic: centre the
    // aim, nudge so a fitting decision box stays on screen, clamp to the real
    // extent, and let `report` measure what landed.
    const cy = ((aim.y0 + aim.y1) / 2 - content.y0) * zoom;
    let top = cy - scroll.clientHeight / 2;
    const bt = (box.y0 - content.y0) * zoom;
    const bb = (box.y1 - content.y0) * zoom;
    if (bb - bt <= scroll.clientHeight) top = Math.min(bt, Math.max(bb - scroll.clientHeight, top));

    const maxTop = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
    const maxLeft = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
    const left = ((aimX - content.x0) * zoom) - scroll.clientWidth / 2;
    scroll.scrollLeft = freePan ? Math.min(maxLeft, Math.max(0, left)) : 0;
    scroll.scrollTop = Math.min(maxTop, Math.max(0, top));
    report(box, fs.length);
    reportEntrance(entrance);
  }

  // THE CAMERA SAYS WHETHER THE ACT'S FAR END IS ON SCREEN, and it is a SECOND
  // confession rather than a wider first one on purpose. `data-framing` answers
  // "is the DECISION on screen" and tools/mapfit.mjs cross-checks it against a
  // photograph on 120 framings; folding a different promise into that one field
  // would have moved a number three instruments read. This one is additive:
  // absent before, `n/a` past the first step, and at the entrance `fit` or
  // `clipped` with the miss in local px beside it — the same idiom, one field
  // over. Measured after the scroll has landed, from the same scrollTop the
  // browser now holds, so it is a reading and not a prediction.
  function reportEntrance(entrance) {
    const d = scroll.dataset;
    if (!entrance) { d.entranceEnds = 'n/a'; d.entranceMiss = '0'; return; }
    if (!entrance.end) { d.entranceEnds = 'none'; d.entranceMiss = '0'; return; }
    const e = entrance.end;
    const l = (e.x0 - content.x0) * zoom;
    const r = (e.x1 - content.x0) * zoom;
    const t = (e.y0 - content.y0) * zoom;
    const b = (e.y1 - content.y0) * zoom;
    const over = Math.max(
      0,
      scroll.scrollLeft - l,
      r - (scroll.scrollLeft + scroll.clientWidth),
      scroll.scrollTop - t,
      b - (scroll.scrollTop + scroll.clientHeight)
    );
    d.entranceEnds = over > 0.5 ? 'clipped' : 'fit';
    d.entranceMiss = String(Math.round(over));
  }

  // THE CAMERA SAYS WHETHER IT MISSED. This is the half that never existed: the
  // framing could fail on 9 of 12 seeds at 390x844 and every line of code
  // involved reported success. `data-framing` is `fit` or `clipped`, with the
  // overflow in local px beside it, so a player-facing warning, a screenshot and
  // tools/mapfit.mjs all read one fact instead of three re-derivations.
  let warnedClipped = false;
  function report(box, count) {
    // The current mount may restore a manual camera solved on another screen.
    // Observe only layout changes OUR report makes, not that persisted shape.
    viewportBeforeReport = { width: scroll.clientWidth, height: scroll.clientHeight };
    const d = scroll.dataset;
    if (!box) {
      d.framing = 'none'; d.framingMiss = '0';
      if (clipNote) { clipNote.hidden = true; clipNote.textContent = ''; }
      return;
    }
    // EVERY TERM IS RELATIVE TO THE CONTENT ORIGIN, which stopped being the
    // canvas origin when the scroll extent became the ink (see `sizeSvg`).
    // Leaving these as `box.x0 * zoom` would have made the confession wrong by
    // exactly the pad — a camera lying in a new direction — and
    // `tools/mapfit.mjs`'s cross-check is what would have caught it.
    const l = (box.x0 - content.x0) * zoom;
    const r = (box.x1 - content.x0) * zoom;
    const t = (box.y0 - content.y0) * zoom;
    const b = (box.y1 - content.y0) * zoom;
    // THE TWO AXES ARE TWO DIFFERENT FAILURES NOW, and they are kept apart on
    // purpose: a vertical miss can still be scrolled to (the thumb's axis), a
    // horizontal miss cannot — the camera owns X (sizeSvg) and the pan
    // handler's horizontal write is inert. So the horizontal overflow feeds the
    // player-facing note below, while `over` keeps its one job: the confession
    // (`data-framing`) that three instruments already read, unchanged in
    // meaning.
    const hOverL = Math.max(0, scroll.scrollLeft - l);
    const hOverR = Math.max(0, r - (scroll.scrollLeft + scroll.clientWidth));
    const over = Math.max(
      0,
      hOverL,
      hOverR,
      scroll.scrollTop - t,
      b - (scroll.scrollTop + scroll.clientHeight)
    );
    d.framing = over > 0.5 ? 'clipped' : 'fit';
    d.framingMiss = String(Math.round(over));
    d.framingZoom = zoom.toFixed(3);
    d.framingCount = String(count);
    // THE MERCY LINE — the tap note's rule, in the same words: a line that says
    // the same thing every time is decoration, so this one exists ONLY when a
    // choice is off screen SIDEWAYS, the one direction no gesture reaches. It
    // names the recovery the screen actually offers (− and ⊙ are two buttons
    // away, in the flow below), because the player's trained answer — drag
    // toward it — moves nothing on this axis and reads as a stuck screen.
    // Driven from the same numbers as the confession, so the two cannot drift.
    if (clipNote) {
      const hClipped = Math.max(hOverL, hOverR) > 0.5;
      clipNote.hidden = !hClipped;
      clipNote.textContent = !hClipped ? ''
        : `A path runs off screen to the ${hOverR >= hOverL ? 'right' : 'left'}. Zoom out (−) or press ⊙ to bring it back.`;
    }
    if (over > 0.5 && !warnedClipped) {
      warnedClipped = true;
      console.warn(`[map] the framing does not fit: ${count} node(s) of choice need `
        + `${Math.round(box.w)}x${Math.round(box.h)} local px, the map viewport is `
        + `${scroll.clientWidth}x${scroll.clientHeight}, and the zoom ladder floors at ${ZOOM_MIN}x — `
        + `${Math.round(over)} px of the choice is off screen. A horizontal miss has no pan to reach it `
        + `(the camera owns that axis; zoom out or ⊙ recovers it, and the screen now says so); `
        + `a vertical miss still scrolls. This act is ${columns} columns wide.`);
    }
    reportTapSize();
  }

  // WHAT A MAP NODE ACTUALLY DELIVERS TO A THUMB, at this zoom on this screen.
  //
  // The radius is now solved from the tap floor rather than drawn and hoped for
  // (model/map/mapview.js), and it is solved at ONE reference — 44 px at the default
  // map zoom on a 390x844 phone. It cannot be a promise at every shape, and the
  // honest thing is not a comment claiming otherwise: it is the screen saying
  // the number where the player is, and saying NOTHING when the floor is met.
  //
  // Both values are READ rather than recomputed. `--ui-zoom` and `--tap-target`
  // are what the app actually applied (main.js applyUiScale / applyTapSize), so
  // if either ever stops being written, this line reports the truth about the
  // broken state instead of a re-derivation that agrees with itself.
  function reportTapSize() {
    const cs = getComputedStyle(document.documentElement);
    const uiZoom = Number(cs.getPropertyValue('--ui-zoom')) || 1;
    const target = parseFloat(cs.getPropertyValue('--tap-target')) || TAP_TARGET_DEFAULT;
    const px = deliveredNodePx(NODE_R, zoom, uiZoom);
    scroll.dataset.nodePx = px.toFixed(1);
    scroll.dataset.tapTarget = String(target);
    if (!tapNote) return;
    const meets = px + 0.5 >= target;
    tapNote.hidden = meets;
    tapNote.textContent = meets ? ''
      : `Map nodes are ${Math.round(px)} px here, under your ${target} px minimum tap size. Zoom in (+) to grow them.`;
  }

  function setZoom(next, keepCenter = true) {
    // A hand on the ladder is an override, and it OUTLIVES the next re-centre —
    // otherwise the computed frame would quietly undo the player's own choice
    // the first time anything called centerOnCurrent() again.
    framing = 'manual';
    zoom = clampZoom(next);
    applyZoom(keepCenter);
    emitViewState(true);
  }
  // THE CAMERA GLIDES RATHER THAN JUMPS when a host asks for a new frame — the
  // map tray opening and closing (screens/map.js). ONE tween drives both halves:
  // the aim is an SVG coordinate the viewBox carries (sizeSvg) and the top is the
  // scroller's, and moving them apart would read as two cameras. A glide of 0 ms
  // lands immediately, which is what reduced motion asks for.
  //
  // AND THE HORIZONTAL HALF IS TWO DIFFERENT THINGS depending on who owns the
  // axis, which is the whole of #1168's tail. Vertical-only: the viewBox carries
  // the aim (`apply` solves `x0` from `aimX`) and the scroller has no horizontal
  // extent at all, so `scrollLeft` is 0 and saying so is honest. Two-axis — the
  // DEFAULT since MAP_FREE_PAN_DEFAULT — the viewBox is the whole ink plus half a
  // viewport of pad on each side and `scrollLeft` IS the horizontal camera. A
  // hardcoded 0 there is not "no pan", it is a pan to the far left of the padded
  // canvas: selecting a node threw the map into the right half of the screen
  // instead of centring on it. So the target carries `left` and it is tweened
  // like the other two; omit it and the old meaning (0) stands.
  //
  // AND A GLIDE IN FLIGHT OUTRANKED EVERY OTHER HAND ON THE CAMERA. Only
  // `glideTo` itself and `teardown` ever cancelled the frame, so anything that
  // wrote the camera DIRECTLY during the 300 ms after a pick was overwritten by
  // the next tween frame and the glide still landed on the picked node: ⊙ (or
  // `0`) read as doing nothing at all, `+` / `−` / ctrl-wheel re-centred and
  // were dragged back to a target solved at the OLD zoom, and a drag fought the
  // tween for every pixel. That is older than this change — and this change
  // sharpens it, because the tween now owns the horizontal axis for the whole
  // glide instead of only slamming it to 0 at the end. So the cancel gets a
  // name and the two doors that write the camera by hand use it: the computed
  // frame (`centerOnCurrent`, which is ⊙, the ladder, and a resize) and the
  // start of a drag. The player's hand is the newer instruction; it wins.
  function stopGlide() { cancelAnimationFrame(glideFrame); glideFrame = 0; }
  function glideTo(target, ms = 0, onDone = null) {
    stopGlide();
    const toLeft = Number.isFinite(target.left) ? target.left : 0;
    const land = () => {
      aimX = target.aimX;
      // centerOnNode has just solved the viewBox in this same tick. The solve
      // reads the aim only when the horizontal axis is not free (in two-axis
      // mode the viewBox is the ink plus pad, whatever the aim), so only a moved
      // aim on the fixed axis needs solving again.
      if (!sizedThisFrame || (!freePan && sizedAim !== aimX)) sizeSvg();
      if (titleEl) titleEl.setAttribute('x', String(aimX));
      scroll.scrollLeft = toLeft;
      scroll.scrollTop = target.top;
      if (onDone) onDone();
    };
    if (!(ms > 0) || typeof requestAnimationFrame === 'undefined') { land(); return; }
    const from = { aimX, top: scroll.scrollTop, left: scroll.scrollLeft };
    const started = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - started) / ms);
      if (k >= 1) { land(); return; }
      const eased = 1 - Math.pow(1 - k, 3);
      aimX = from.aimX + (target.aimX - from.aimX) * eased;
      sizeSvg();
      if (titleEl) titleEl.setAttribute('x', String(aimX));
      scroll.scrollTop = from.top + (target.top - from.top) * eased;
      scroll.scrollLeft = from.left + (toLeft - from.left) * eased;
      glideFrame = requestAnimationFrame(step);
    };
    glideFrame = requestAnimationFrame(step);
  }

  // CENTRE ONE NODE IN WHAT IS LEFT VISIBLE — the map tray's open half. `inset`
  // is what the host's tray covers at the foot of the scene, so the content box
  // grows by it (apply) and a node on the bottom row still reaches the middle of
  // the part the player can see. THE FRAMING IS NOT TOUCHED: this is a look, not
  // a hand on the ladder, so ⊙, the zoom ladder and the saved camera still mean
  // exactly what they meant before the tray opened.
  // The tray's look, remembered so a re-fit can take it again (refitCamera).
  let look = null;
  const refit = () => refitCamera({ look, centerOnCurrent, centerOnNode });
  // A host may provide a live inset when flow below the scrollport changes.
  // Retain that provider for re-fits; never retain a stale footer measurement.
  function centerOnNode(id, { inset = 0, glideMs = 0 } = {}) {
    const n = byId[id];
    if (!n) return;
    insetBottom = Math.max(0, typeof inset === 'function' ? inset() : inset);
    look = { id, inset };
    sizeSvg();
    // WHAT THE TRAY COVERS OF THE MAP, not of the frame. The reveal panel is
    // absolutely positioned against the foot of the map frame (styles/map.css:
    // `bottom: 100%` off `.map-tray`), so it eats the horizontal scrollbar's
    // gutter FIRST and the map only after it. Subtracting the whole inset from
    // `clientHeight` — which already excludes that gutter — counted it twice,
    // and the pick landed half a gutter high: measured at 1440x900, 5.2 px above
    // the middle of the band the player can see, and 0 on a phone, where the
    // scrollbar is an overlay and takes no layout at all.
    const gutter = Math.max(0, scroll.offsetHeight - scroll.clientHeight);
    const visible = Math.max(0, scroll.clientHeight - Math.max(0, insetBottom - gutter));
    const maxTop = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
    const top = Math.min(maxTop, Math.max(0, (py(n) - content.y0) * zoom - visible / 2));
    // BOTH AXES, and it is the SAME arithmetic as `centerOnCurrent`'s last four
    // lines — whoever owns the horizontal axis is answered in their own units.
    // In vertical-only mode `aimX` is the whole of it and `left` stays 0; in
    // two-axis mode `content.x0` does not move with `aimX`, so the scroll
    // offset solved here is still the right one when the glide lands.
    const maxLeft = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
    const left = freePan
      ? Math.min(maxLeft, Math.max(0, (px(n) - content.x0) * zoom - scroll.clientWidth / 2))
      : 0;
    glideTo({ aimX: px(n), top, left }, glideMs, () => emitViewState(false));
  }

  // ⊙ — "Reset / center", and now it means it: back to the computed frame from
  // wherever the ladder, the wheel, the saved setting or an open tray left us.
  // THE TRAY'S LOOK WITHOUT A MOVE. A pick the player can already see is left
  // where the finger put it (map.js), but a later re-fit (#1142) must still
  // keep that node in the band the tray leaves visible, so the look is
  // recorded exactly as centerOnNode records it, and the camera stays put.
  //
  // `keepRestored` is the tray that opens AT MOUNT over a camera that was just
  // restored (the preselected start node, after Armaments closes or on Continue).
  // The restore was clamped to a box without the tray's room at the foot, so the
  // box grows by it and the saved pan is written again, and the write is
  // recorded as the restore's own so the viewport watch finishes it at the
  // saved shape rather than re-fitting over the player's pan.
  function holdLook(id, { inset = 0, keepRestored = false } = {}) {
    if (!byId[id]) return;
    insetBottom = Math.max(0, typeof inset === 'function' ? inset() : inset);
    look = { id, inset };
    if (keepRestored && restored && !restorePending) {
      sizeSvg();
      scroll.scrollLeft = Math.min(Math.max(0, scroll.scrollWidth - scroll.clientWidth), restored.scrollLeft);
      scroll.scrollTop = Math.min(Math.max(0, scroll.scrollHeight - scroll.clientHeight), restored.scrollTop);
      restoreWrite = { left: scroll.scrollLeft, top: scroll.scrollTop };
    }
  }
  // Closing a tray that never moved the camera forgets its look without
  // re-framing, so the view the player is looking at does not jump.
  function releaseLook() {
    insetBottom = 0;
    look = null;
    // A re-fit taken while the tray was open sized the board with the tray's
    // inset; drop that padding so no empty strip stays below the map.
    sizeSvg();
  }
  function resetFraming({ glideMs = 0 } = {}) {
    insetBottom = 0;
    look = null;
    framing = 'fit';
    if (!(glideMs > 0)) { centerOnCurrent(); emitViewState(true); return; }
    // SOLVE THE FRAME FIRST, then glide to it from where we stand: the target is
    // whatever centerOnCurrent lands on, so the glide cannot drift from the frame
    // the instruments read.
    const from = { aimX, top: scroll.scrollTop, left: scroll.scrollLeft, zoom };
    centerOnCurrent();
    const target = { aimX, top: scroll.scrollTop, left: scroll.scrollLeft };
    // A zoom change is not a pan, and there is nothing honest to tween: land it.
    if (Math.abs(zoom - from.zoom) > 0.0005) { emitViewState(true); return; }
    aimX = from.aimX;
    sizeSvg();
    scroll.scrollTop = from.top;
    scroll.scrollLeft = from.left;
    glideTo(target, glideMs, () => emitViewState(true));
  }
  const stepZoom = (dir) => {
    const i = ZOOM_STEPS.findIndex((z) => Math.abs(z - zoom) < 0.001);
    const ni = Math.min(ZOOM_STEPS.length - 1, Math.max(0, (i < 0 ? 1 : i) + dir));
    setZoom(ZOOM_STEPS[ni]);
  };
  app.querySelector('#zoom-in').addEventListener('click', () => stepZoom(1));
  app.querySelector('#zoom-out').addEventListener('click', () => stepZoom(-1));
  app.querySelector('#zoom-reset').addEventListener('click', () => resetFraming());

  // Ctrl/⌘ + wheel zooms toward the pointer-ish center; plain wheel scrolls.
  scroll.addEventListener(
    'wheel',
    (ev) => {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      ev.preventDefault();
      stepZoom(ev.deltaY < 0 ? 1 : -1);
    },
    { passive: false }
  );

  // Drag-to-pan (in addition to scrollbars).
  let panning = false;
  let sx = 0;
  let sy = 0;
  let sl = 0;
  let st = 0;
  let activePointerId = null;
  scroll.addEventListener('pointerdown', (ev) => {
    // In vertical-only mode touch and pen stay on the browser's native path.
    // Two-axis mode owns them here because CSS touch-action:none prevents a
    // second native scroll from racing these writes. No second pointer may
    // replace the origin of the gesture already in flight.
    const supported = ev.pointerType === 'mouse' || (freePan && (ev.pointerType === 'touch' || ev.pointerType === 'pen'));
    if (!supported || (ev.pointerType === 'mouse' && ev.button !== 0) || activePointerId !== null) return;
    // The `.map-zoom` half of this guard went with the overlay (EldenSpire#28).
    // This listener is on .map-scroll and the buttons are no longer inside it,
    // so a press on one cannot reach here to be excluded. Left in, it would be
    // a line that reads like protection and can never run — and the next reader
    // would take it as evidence the buttons are still in the scrollport.
    if (ev.target.closest('.map-node.reachable')) return;
    activePointerId = ev.pointerId;
    // The hand beats the tween: without this the glide writes both axes back
    // under the drag, every frame, until it lands.
    stopGlide();
    panning = true;
    sx = ev.clientX;
    sy = ev.clientY;
    const dragScale = scroll.getBoundingClientRect().width / scroll.offsetWidth || 1;
    sl = scroll.scrollLeft;
    st = scroll.scrollTop;
    scroll.classList.add('grabbing');
    // #22's lifecycle, same helper as the cards (src/ui/gesture.js). The old
    // shape added THREE listeners to window per MOUNT and removed none — pan
    // cleanup ran only on a pointerup that reached window, so a cancelled pan
    // left `.grabbing` stuck and the stale movers stacked per visit (Vira's
    // table). Listeners now live on the scroller and die with it; cancel ends
    // the pan exactly as release does — a pan has nothing to abandon.
    trackGesture(ev, {
      onMove: (mv) => {
        if (!panning || mv.pointerId !== activePointerId) return;
        scroll.scrollLeft = sl - (mv.clientX - sx) / dragScale;
        scroll.scrollTop = st - (mv.clientY - sy) / dragScale;
      },
      onEnd: (end) => {
        if (end.pointerId !== activePointerId) return;
        activePointerId = null;
        panning = false;
        scroll.classList.remove('grabbing');
        emitViewState(true);
      },
    });
  });

  // Wheel/scrollbar panning has no pointer-end callback. Debounce the real
  // scroller's event so a gesture becomes one durable run write, not one write
  // per pixel. Programmatic centring may also emit; that simply records the
  // exact view the player is looking at.
  scroll.addEventListener('scroll', () => {
    if (viewCommitTimer) clearTimeout(viewCommitTimer);
    // Freeze both the camera and its node identity NOW. The live run may enter
    // a reachable node before this debounce fires; reading it in the callback
    // would mislabel the detached board's old camera as belonging to that node.
    pendingViewCommit = viewSnapshot();
    // Keep the in-memory run camera current synchronously. Save & Quit may
    // arrive before this debounce fires; the non-committing handoff updates
    // the run without adding a durable write. The timer remains the sole
    // settled-board commit.
    emitViewState(false, pendingViewCommit);
    viewCommitTimer = setTimeout(() => {
      viewCommitTimer = null;
      const snapshot = pendingViewCommit;
      pendingViewCommit = null;
      if (snapshot) {
        scroll.dataset.committedViewNode = snapshot.nodeId || 'entrance';
        emitViewState(true, snapshot);
      }
    }, 80);
  }, { passive: true });

  // The flex container may report height 0 until layout settles, so centre on
  // the first non-zero size via a ResizeObserver, with a timeout backstop.
  let ro = null;
  let backstop = null;
  // THE STANDING WATCH, started by the first settle and kept until teardown
  // (#1142). One per mount: map.js calls `recenter` again on every window
  // resize, and each of those must not stack another observer.
  let stopRefitWatch = null;
  function startRefitWatch() {
    if (stopRefitWatch) return;
    stopRefitWatch = watchViewport(scroll, {
      // report() can change flow notes after the current mount was measured.
      // A restored camera's persisted viewport is deliberately not the baseline.
      initial: viewportBeforeReport,
      read: () => ({ width: scroll.clientWidth, height: scroll.clientHeight }),
      onChange: (now) => {
        if (!scroll.isConnected) return;
        // A restore can land one layout step before the viewport it was saved
        // under (report() brings in a note that shrinks the scrollport; the
        // compact chrome of #2336 made that step visible on phones). When the
        // box has now become the saved shape and the player has not moved the
        // camera since the restore wrote it, finish the restore at that shape
        // rather than re-fitting over the player's pan.
        if (restoreWrite && restored
          && Math.abs(now.width - restored.viewportWidth) <= 1
          && Math.abs(now.height - restored.viewportHeight) <= 1
          && Math.abs(scroll.scrollTop - restoreWrite.top) <= 1.5
          && Math.abs(scroll.scrollLeft - restoreWrite.left) <= 1.5) {
          restoreWrite = null;
          sizeSvg();
          scroll.scrollLeft = Math.min(Math.max(0, scroll.scrollWidth - scroll.clientWidth), restored.scrollLeft);
          scroll.scrollTop = Math.min(Math.max(0, scroll.scrollHeight - scroll.clientHeight), restored.scrollTop);
          const fs = framingNodes();
          report(fs.length ? framingBox(fs, height) : null, fs.length);
          emitViewState(false);
          return;
        }
        restoreWrite = null;
        refit();
        emitViewState(false);
      },
    });
  }
  function recenter(onSettled) {
    let settled = false;
    const settle = () => {
      // A timeout is only a request to settle. A zero-height scrollport has no
      // real camera geometry yet, so it must not consume the one settled pass;
      // keep the observer alive until layout supplies a usable viewport.
      if (settled || scroll.clientHeight <= 0) return false;
      settled = true;
      if (restorePending) {
        restorePending = false;
        sizeSvg();
        scroll.scrollLeft = Math.min(Math.max(0, scroll.scrollWidth - scroll.clientWidth), restored.scrollLeft);
        scroll.scrollTop = Math.min(Math.max(0, scroll.scrollHeight - scroll.clientHeight), restored.scrollTop);
        restoreWrite = { left: scroll.scrollLeft, top: scroll.scrollTop };
        if (titleEl) titleEl.setAttribute('x', String(aimX));
        const fs = framingNodes();
        const box = fs.length ? framingBox(fs, height) : null;
        report(box, fs.length);
        const currentNode = run.mapNodeId && map.nodes[run.mapNodeId] ? map.nodes[run.mapNodeId] : null;
        reportEntrance(currentNode || !box ? null : entranceFrame(fs, box));
        reportTapSize();
      } else {
        refit();
      }
      emitViewState(false);
      startRefitWatch();
      if (onSettled) onSettled();
      return true;
    };
    applyZoom(false);
    if (scroll.clientHeight > 0) settle();
    else if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (settle()) { ro.disconnect(); ro = null; }
      });
      ro.observe(scroll);
    }
    // Backstop in case the observer never fires. Cheap and idempotent.
    backstop = setTimeout(settle, 120);
  }

  function teardown() {
    stopGlide();
    if (ro) { ro.disconnect(); ro = null; }
    if (stopRefitWatch) { stopRefitWatch(); stopRefitWatch = null; }
    if (backstop) { clearTimeout(backstop); backstop = null; }
    if (viewCommitTimer) { clearTimeout(viewCommitTimer); viewCommitTimer = null; }
    pendingViewCommit = null;
  }

  return {
    scroll, svg: svgEl, counts: know.counts, know, columns, width, height,
    recenter, resetFraming, centerOnNode, holdLook, releaseLook, stepZoom, teardown,
    readingOf: (id) => drawnReadings.get(id) || null,
    // The setting (city, bridge, forest...) of the painting under a node, or null
    // when the board has no framed painting or no zone there.
    terrainAt: (id) => {
      const n = byId[id];
      return n && paintingFrameNow && !act.authoredMap ? terrainSettingAt(world, paintingFrameNow, { x: px(n), y: py(n) }) : null;
    },
    get zoom() { return zoom; },
  };
}

/**
 * attachParchment(host, path, w, h) — put the act's plate on the ground layer,
 * but ONLY once the file has actually decoded.
 *
 * The load is probed with a plain `Image`, not by inserting the `<image>` and
 * hoping: a decode failure then costs nothing, because nothing was ever added to
 * the document. Fire-and-forget by design — a plate that arrives 40 ms after the
 * map does is a background fading in; a map that waits for one is a map that
 * never opens when the file is absent.
 *
 * No `onerror` on purpose: the absent plate is the SHIPPING state today, and a
 * console warning per map mount would be noise about a thing everyone knows. The
 * moment the files exist, a missing one is a 404 in the network panel.
 */
export function attachParchment(host, path, w, h) {
  if (!host || typeof Image === 'undefined') return;
  const probe = new Image();
  const port = () => (host.closest ? host.closest('.map-scroll') : null);
  probe.onload = () => {
    const sc = port();
    if (sc) sc.dataset.mapPlate = 'ok';
    if (!host.isConnected) return; // the player left the map while it loaded
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    el.setAttribute('href', path);
    el.setAttribute('x', '0');
    el.setAttribute('y', '0');
    el.setAttribute('width', String(w));
    el.setAttribute('height', String(h));
    el.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    host.appendChild(el);
  };
  probe.onerror = () => {
    // A missing high-res plate retries once with the built-in art.
    const fallback = builtInFor(path);
    if (fallback) { path = fallback; probe.src = path; return; }
    const sc = port();
    if (sc) { sc.dataset.mapPlate = 'missing'; sc.dataset.mapPlatePath = path; }
    console.error(
      `[map] act plate missing: ${path} — the fog is drawing its placeholder wash instead. `
      + 'Run `node tools/parchment.mjs` to regenerate the plates, or drop the authored art at that exact path.'
    );
  };
  probe.src = path;
}
