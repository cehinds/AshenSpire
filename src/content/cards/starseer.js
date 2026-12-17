// src/content/cards/starseer.js — the Starseer pool, authored in games/ashenspire/content/cards/starseerCards.json
// (tools/content-build.mjs compiles it to src/content/generated/cards/starseerCards.js). This
// re-export keeps the module path the rest of the tree imports; the old design
// comments live in games/ashenspire/content/CONTENT-NOTES.md under "## Cards".
import { starseerCards } from '../generated/cards/starseerCards.js';
export { starseerCards };
