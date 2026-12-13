// Elite — a champion of one of the orders (Wardens, Knights, Saints): the heat
// held longer, by someone who served the fire on purpose.
//
// Lore (docs/LORE.md §2–§3): "the Saints began writing the living"; the Burning
// was "the fire calling in the promise"; the Blight is "ember without a hearth,
// burning inside things that were promised to it". An elite is that heat in a
// body the order built.
//
// Built on the in-game beat (music/score/_STYLE.md, "Direction now"): the
// elite bed, VARIANT 0 — A, 'tense' scale (A Bb D Eb E G), 1150 ms cadence
// ≈ 52.2 BPM, lift 3. inGameBeat() writes the game's walk on a strong low
// cello, one note per beat, over the drone on A0, with the taiko heartbeat on
// every half beat, for the whole loop.
//
// Over that, the lore:
//   LOW STRINGS — EMBER on A as the bass (A1–Bb1–E1–A1, stretch 2, 24 beats)
//     at beats 0 and 32, harmonised a tritone above in a thinner string voice
//     (Eb2–E2–Bb1–Eb2): the order's fire, sour at every step. Between the two
//     statements the strings hold A1 + Eb2, the tritone itself.
//   BELL — the order's bell every two bars; it tolls the tritone (Eb3) where
//     EMBER falls (beats 8 and 40), A2 otherwise.
//   CHOIR — NAMES in one strained high voice, never finished:
//       beat 18  NAMES on A: E5–D5–C5–B4, and stops short of the A.
//       beat 48  NAMES on D, higher and more strained: A5–G5–F5–E5, and stops.
//
// 16 bars × 4 beats at ≈52.2 BPM = 73.6 s. All material original.
import track from './elite.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
