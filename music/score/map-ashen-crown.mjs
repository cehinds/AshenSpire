// The Ashen Crown — the causeway to the Spire's summit, laid by the Ember.
//
// Lore it carries (docs/LORE.md):
//   §1  "the causeway to the Spire opens from whichever tower you relight last,
//       its light laid across the water by the Ember fleeing ahead of you"
//   §4  "herd the fire ... out along the open spur, toward the Spire, with the
//       climber behind it."
//   §6  the Blighted Valkyrie, "the last name written into the Chapel's memory",
//       "waits on the causeway to the Spire".
//
// Floor (music/score/_STYLE.md, "Direction now"): the current build's map bed,
// VARIANT 3 — D, 'veiled' scale, one note per 2.35 s (≈25.5 BPM), rendered by
// inGameBeat exactly as the game plays it, plus its strong cello bass every
// fourth step. It shares the variant with the Hollow Weald (four variants, five
// regions): the last road begins in the first region's key. The floor's tread
// is the procession's pace, so no taiko is added. The choir is silent until one
// late NAMES phrase.
//
// Motifs (music/score/_motifs.mjs):
//   GOLDBOUGH — cello, beat 2, Bb major, an octave above the Weald's (the
//               veiled scale holds no major triad; the Bb and the cut A are the
//               notes outside it): Bb4–D5–F5–G5–F5, pinched out on A5 at
//               ≈ beat 7.9. Then eight beats (≈ 19 s) of floor, no lead.
//   EMBER     — the procession, on the cello (strings) from beat 16, slow:
//               D4–Eb4–A3–D4, ahead of you, drawing you on (to beat 31).
//   NAMES     — the one extra layer, and the choir's only entry: beat 31,
//               A4–G4–F4–E4, unfinished — the last name written, waiting at
//               the Spire's foot.
// Layers: the game's floor + cello bass, cello (lead, then EMBER), choir.
// Original material.
import track from './map-ashen-crown.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
