// Semantic head/body and authored floor landmarks in source raster pixels.
// The data lives in games/ashenspire/content/enemyBodyLandmarks.json (notes in
// games/ashenspire/content/CONTENT-NOTES.md) and is compiled by tools/content-build.mjs
// into generated/enemyBodyLandmarks.js; this file keeps the old export name.
import { enemyBodyLandmarks } from './generated/enemyBodyLandmarks.js';

export const ENEMY_BODY_LANDMARKS = enemyBodyLandmarks;
