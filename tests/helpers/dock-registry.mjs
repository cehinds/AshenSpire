// The dock registry the tests use: the pane families of dockPanes.json plus the panes of the
// features that are on, built the way the dock builds it.
import { readFileSync } from 'node:fs';
import { BuildDockRegistry } from '../../tools/score-studio/studio/dock/dockRegistry.js';
import { ResolveFeatures } from '../../tools/score-studio/studio/features/features.js';

const STUDIO = '../../tools/score-studio/studio/';
const read = (path) => JSON.parse(readFileSync(new URL(`${STUDIO}${path}`, import.meta.url), 'utf8'));

export const FEATURE_ENTRIES = read('features/features.json').features;
export const REGISTRY = BuildDockRegistry(
  read('dock/dockPanes.json').families,
  ResolveFeatures({ features: FEATURE_ENTRIES }),
);
