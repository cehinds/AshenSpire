// The Pale Marches — the Court Flame's region, frozen under its last law.
//
// Lore it carries (docs/LORE.md):
//   §1  the Citadel: "bridges over water that froze the night the flame died"
//   §6  "every oath in the kingdom came due at once ... Order, kept by force,
//       past the point of meaning anything."
//   §3  "The Stitched King is what a throne looks like when it refuses to be empty."
//
// Floor (music/score/_STYLE.md, "Direction now"): the current build's map bed,
// VARIANT 0 — E, 'calm' scale, one note per 2.2 s (≈27.3 BPM), rendered by
// inGameBeat exactly as the game plays it, plus its strong cello bass every
// fourth step. It shares the variant with the fallback map track (four
// variants, six map tracks) and differs in length, placement and lore layer.
// The floor's drone on E never moves and the game sets its own bare fifth over
// the walk: that is the pedal, the law that outlived itself, the King who will
// not leave. Nothing is added under it.
//
// Motifs (music/score/_motifs.mjs):
//   GOLDBOUGH — cello, beat 2, G major (the walk's relative major; only the cut
//               note leaves the scale), slower than the map's: G4–B4–D5–E5–D5,
//               pinched out on F#5 at ≈ beat 9.2 — the night the flame died and
//               the river froze. Then eleven beats (≈ 24 s) of floor, no lead.
//   NAMES     — the one extra layer: a single far choir voice, beat 20:
//               B4–A4 and then G4, held ten beats and going no further — the
//               name frozen mid-line, like the river. Air from beat 34.
// Layers: the game's floor + cello bass, cello lead, choir.
// Original material.
import track from './map-pale-marches.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
