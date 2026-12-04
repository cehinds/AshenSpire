// The feature entries the tests resolve, read from the features manifest.
import { readFileSync } from 'node:fs';

const MANIFEST = '../../tools/score-studio/studio/features/features.json';

export const FEATURE_ENTRIES = JSON.parse(
  readFileSync(new URL(MANIFEST, import.meta.url), 'utf8'),
).features;
