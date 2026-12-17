// src/content/cards/reaver.js — the Reaver pool, authored in games/ashenspire/content/cards/reaverCards.json
// (tools/content-build.mjs compiles it to src/content/generated/cards/reaverCards.js). This
// re-export keeps the module path the rest of the tree imports; the old design
// comments live in games/ashenspire/content/CONTENT-NOTES.md under "## Cards".
import { reaverCards } from '../generated/cards/reaverCards.js';
export { reaverCards };
