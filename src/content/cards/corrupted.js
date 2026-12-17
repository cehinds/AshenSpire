// src/content/cards/corrupted.js — the corrupted cards, authored in games/ashenspire/content/cards/corruptedCards.json
// (tools/content-build.mjs compiles it to src/content/generated/cards/corruptedCards.js). This
// re-export keeps the module path the rest of the tree imports; the old design
// comments live in games/ashenspire/content/CONTENT-NOTES.md under "## Cards".
import { corruptedCards } from '../generated/cards/corruptedCards.js';
export { corruptedCards };
