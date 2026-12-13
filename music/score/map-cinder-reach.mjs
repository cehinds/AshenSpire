// The Cinder Reach — the Crown Flame's region, where the Ember came from.
//
// Lore it carries (docs/LORE.md):
//   §1  the Crown Flame kept "The dead. Names written and kept, and the
//       Sovereign Ember itself, fed in the crown until the night it left."
//   §2  "at death your name was *written* into the Crown Flame, and the writing
//       was the fuel."
//   §6  "the Ember was mined here before it was worshipped"; the Furnace Saint
//       "is still feeding a hearth with nothing in it."
//
// Floor (music/score/_STYLE.md, "Direction now"): the current build's map bed,
// VARIANT 1 — Eb, 'calm' scale, one note per 2.5 s (24 BPM), rendered by
// inGameBeat exactly as the game plays it, plus its strong cello bass every
// fourth step. The floor's steady tread is the mine, or the heartbeat, so no
// taiko is added. On top: the chapel ledger in the choir (the one extra layer),
// then EMBER low in the cello, slow, where the organ pedal used to be.
//
// Motifs (music/score/_motifs.mjs):
//   GOLDBOUGH — cello, beat 2, Gb major (the walk's relative major; only the
//               cut note leaves the scale): Gb4–Bb4–Db5–Eb5–Db5, pinched out on
//               F5 at ≈ beat 7.9. Then seven beats (≈ 18 s) of floor, no lead.
//   NAMES     — choir hum, "mm", beat 15: Bb3–Ab3–Gb3–F3, unfinished — the
//               ledger read aloud and never closed.
//   EMBER     — low cello, beat 22: Eb3–E3–Bb2–Eb3, the fire the names fed;
//               its E is the semitone that climbs and cannot hold (the one note
//               outside the floor's scale). It settles into the loop point.
// Layers: the game's floor + cello bass, cello (lead, then EMBER), choir.
// Original material.
import track from './map-cinder-reach.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
