import { LAYERED_SCENES, INTRO_LAYERED_SCENES, LAYERED_TIME_FILTERS, LAYERED_WEATHER_FILTERS } from '../content/layeredEnvironments.js';
import { locationPresentation } from '../content/generated/locationPresentation.js';
import { combatEnvironment, mapTerrainSetting } from './environmentArt.js';
import { hasProfile } from './locationPresentation.js';
import {
  ApplySceneBackdropOverride,
  MatchBackdropRule,
} from './combatBackdropOverrides.js';

const nodeProfiles = new Map(locationPresentation.nodeProfiles.map(row => [row.nodeId, row.profileId]));
// One table names the layered scene (its backdrop and ground travel together)
// per region and setting, so the two cannot be picked apart.
export const REGION_SETTINGS = {
  'ashen-crown': { road: 'open-road', city: 'city-street', town: 'city-street', castle: 'castle-grounds', dungeon: 'dungeon-corridor' },
  'hollow-weald': { road: 'forest-path', forest: 'forest-path', city: 'village-lane', town: 'village-lane' },
  'pale-marches': { city: 'snowy-street', town: 'snowy-street', street: 'snowy-street' },
  'cinder-reach': { castle: 'volcanic-castle-exterior', tower: 'cinder-tower' },
};

// Art selection reads presentation inputs only. It neither consumes gameplay
// randomness nor stores scene IDs in the run's existing atlas selection.
export function layeredCombatScene(run = {}, environment) {
  const nodeId = run.mapNodeId || run.cursorId;
  const node = run.mapGraph?.nodes?.[nodeId]
    || (Array.isArray(run.map?.nodes) ? run.map.nodes.find(candidate => candidate.id === nodeId) : undefined);
  // Co-op projects its graph as an array and names the current point cursorId.
  // Adapt that read-only view for the same seat/final-causeway rules as solo.
  if (!run.mapNodeId && run.cursorId && node) {
    environment = combatEnvironment({ ...run, mapNodeId: nodeId, mapGraph: { nodes: { [nodeId]: node } } });
  }
  const binding = INTRO_LAYERED_SCENES[nodeId];
  let sceneId = typeof binding === 'string' ? binding : binding?.sceneId;
  let ruleExtraLayers = [];
  if (!sceneId && node?.layeredSceneId) sceneId = node.layeredSceneId;
  if (!sceneId) {
    const profile = nodeProfiles.get(nodeId);
    const [authoredRegion, authoredSetting] = profile?.split('/') || [];
    const regionId = authoredRegion || run.environmentRegionId || environment?.region?.id;
    const terrain = mapTerrainSetting(run, nodeId, node);
    const ruleHit = MatchBackdropRule({
      seatId: run.seatId || environment?.seatId || '',
      regionId: regionId || '',
      nodeType: node?.type || '',
      nodeTags: Array.isArray(node?.tags) ? node.tags : [],
      terrain: terrain || '',
      timeId: run.presentationTimeId || '',
      weatherId: run.presentationWeatherId || '',
      seedString: run.seedString || '',
      nodeId: nodeId || '',
    });
    if (ruleHit && LAYERED_SCENES[ruleHit.sceneId]) {
      sceneId = ruleHit.sceneId;
      ruleExtraLayers = ruleHit.extraLayers || [];
    }
  }
  if (!sceneId) {
    const profile = nodeProfiles.get(nodeId);
    const [authoredRegion, authoredSetting] = profile?.split('/') || [];
    const regionId = authoredRegion || run.environmentRegionId || environment?.region?.id;
    const taggedSetting = Array.isArray(node?.tags) ? node.tags.find(tag => REGION_SETTINGS[regionId]?.[tag]) : null;
    const typeSetting = node?.type === 'boss' ? 'dungeon' : node?.type === 'merchant' ? 'city'
      : ['fight', 'elite', 'monster'].includes(node?.type) ? 'road' : null;
    let terrain = mapTerrainSetting(run, nodeId, node);
    if (terrain && !REGION_SETTINGS[regionId]?.[terrain]) terrain = hasProfile(regionId, terrain) ? 'atlas' : null;
    if (terrain === 'atlas') return null;
    const setting = authoredSetting || node?.settingId || taggedSetting || terrain || typeSetting;
    sceneId = REGION_SETTINGS[regionId]?.[setting];
  }
  return ApplySceneBackdropOverride(dressLayeredScene(run, LAYERED_SCENES[sceneId], binding), ruleExtraLayers);
}

// Decorative choices never consume the engine's RNG (same hash as environmentArt.js).
function presentationHash(text) {
  let value = 2166136261;
  for (const char of String(text ?? '')) value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0;
  return value;
}

// A region with no layered settings of its own borrows these outdoor scenes.
const DIALOGUE_FALLBACK_SCENES = ['open-road', 'mountain-road', 'cave-approach'];

/**
 * The plate behind a conversation (owner, 2026-11-20). Always a layered scene,
 * so it is fitted to the whole frame and never leaves a bare band: the node's
 * own combat scene when it has one, otherwise one of its region's layered
 * settings picked by the run seed and the node id (stable across reloads).
 */
export function LayeredDialogueScene(run = {}, environment = combatEnvironment(run)) {
  const own = layeredCombatScene(run, environment);
  if (own) return own;
  const regionId = run.environmentRegionId || environment?.region?.id;
  const settings = [...new Set(Object.values(REGION_SETTINGS[regionId] || {}))];
  const pool = (settings.length ? settings : DIALOGUE_FALLBACK_SCENES).filter(id => LAYERED_SCENES[id]);
  const nodeId = run.mapNodeId || run.cursorId || '';
  const sceneId = pool[presentationHash(`${run.seedString ?? ''}:${nodeId}:dialogue`) % pool.length];
  return dressLayeredScene(run, LAYERED_SCENES[sceneId], INTRO_LAYERED_SCENES[nodeId]);
}

function dressLayeredScene(run, scene, binding) {
  if (!scene) return null;
  const explicitTime = ['day', 'dusk', 'night'].includes(run.presentationTimeId);
  const timeId = explicitTime ? run.presentationTimeId : scene.condition === 'night' ? 'night' : 'day';
  const requestedWeather = run.presentationWeatherId;
  const weatherId = scene.interior ? 'clear'
    : ['clear', 'rain', 'snow', 'ash'].includes(requestedWeather) ? requestedWeather
      : scene.condition === 'rain' ? 'rain' : 'clear';
  // The city has a painted night backdrop. Other scenes use the authored tint.
  if (['city-street', 'city-street-night', 'city-street-rain'].includes(scene.id)) {
    const variant = timeId === 'night' ? 'city-street-night' : weatherId === 'rain' ? 'city-street-rain' : 'city-street';
    scene = LAYERED_SCENES[variant] || scene;
  }
  const layers = scene.layers.filter(layer =>
    (layer.purpose !== 'time-of-day' || (scene.interior && !explicitTime))
    && layer.purpose !== 'weather' && layer.role !== 'particles');
  const additional = typeof binding === 'object' ? binding.additionalProps || [] : [];
  const groundIndex = layers.findIndex(layer => layer.role === 'ground');
  layers.splice(groundIndex < 0 ? layers.length : groundIndex, 0, ...additional);
  const timeFilter = LAYERED_TIME_FILTERS[timeId === 'night' ? 'night' : 'day'];
  if (timeFilter && (!scene.interior || explicitTime)) layers.push(timeFilter);
  const weather = LAYERED_WEATHER_FILTERS[weatherId];
  if (!scene.interior && weather) layers.push(...(Array.isArray(weather) ? weather : [weather]));
  return { ...scene, timeId, weatherId, layers };
}
