// Fallback map — the ring road between the towers, and the cold after.
//
// Lore it carries (docs/LORE.md):
//   §1  "The old viaducts still join the three in a ring ... There is no first
//       seat ... the ring decides the rest."
//   §4  "The Forsaken survived the Burning because the fire could not read them.
//       They are not surviving the winter that came after."
//   §4  the Forsaken Medallion, "a slug of cold iron, blank on both faces."
//
// Floor (music/score/_STYLE.md, "Direction now"): the current build's map bed,
// VARIANT 0 — E, 'calm' scale, one note per 2.2 s (≈27.3 BPM), rendered by
// inGameBeat exactly as the game plays it (note, fifth, drone), plus its strong
// cello bass every fourth step. On top, in E calm, as bare as it can be:
// wind-like bowed metal over the viaducts (the one extra layer) and the cello.
//
// Motifs (music/score/_motifs.mjs):
//   GOLDBOUGH — cello, beat 4, G major (the walk's relative major; only the cut
//               note leaves the scale): G4–B4–D5–E5–D5, pinched out on F#5 at
//               ≈ beat 9.9. Then twelve beats (≈ 26 s) of floor, no lead.
//   FORSAKEN  — cello, beat 22: E4–B4–D5–B4, the one voice left on the road;
//               air from beat 31 to the loop.
// Layers: the game's floor + cello bass, cello lead, metal.
// Original material.
import track from './map.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
