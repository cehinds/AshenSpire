// The Drowned Coast — the Ashen Spire's shore. No flame, and nobody written.
//
// Lore it carries (docs/LORE.md):
//   §1  the Ashen Spire: "Its hearth was built to burn without names. It was
//       never tried." ... "The Spire burns the unwritten."
//   §6  "The sea has the lower city to its second storeys. Nothing here burned:
//       there was nothing lit to burn, and the Blight has no one here to collect."
//   §4  the Forsaken lived "on the coast among the ship-breakers" — "a name
//       nobody promised to the fire."
//
// Floor (music/score/_STYLE.md, "Direction now"): the current build's map bed,
// VARIANT 2 — F, 'dread' scale, one note per 2 s (30 BPM), rendered by
// inGameBeat exactly as the game plays it, plus its strong cello bass every
// fourth step, which swells in and out like tide. NO CHOIR at all: the choir is
// the written dead, and nobody here was written. Bell-buoys (the one extra
// layer) toll out of step. Emptiness is the point.
//
// Motifs (music/score/_motifs.mjs):
//   GOLDBOUGH — cello, beat 5, Ab major (every note, the cut one too, is in the
//               floor's scale): Ab4–C5–Eb5–F5–Eb5, pinched out on G5 at ≈ beat
//               10.9. Then eleven beats (≈ 22 s) of sea and floor, no lead.
//   FORSAKEN  — cello, beat 22: F4–C5–Eb5–C5, broadened, the only voice on
//               the unwritten's shore; answered by nobody. Air from beat 34.
// Layers: the game's floor + cello bass, cello lead, bell-buoys.
// Original material.
import track from './map-drowned-coast.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
