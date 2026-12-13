// Combat — the ordinary fight, against a citizen still burning.
//
// Lore (docs/LORE.md §2–§3): "A cinder in a corrupted thing's chest is a name
// the fire has not quite finished reading." "There is a cinder where his heart
// was. Some of them still know it. One in a patrol will lower his blade and
// ask you to finish reading his name."
//
// Built on the in-game beat (music/score/_STYLE.md, "Direction now"): the
// combat bed, VARIANT 0 — C, 'tense' scale (C Db F Gb G Bb), 1500 ms cadence
// = 40 BPM, lift 3. inGameBeat() writes the game's own walk on a strong low
// cello, one note per beat, over the drone on C1, with the taiko heartbeat on
// every half beat, for the whole loop.
//
// Over that, the lore, in two layers only:
//   LOW STRINGS — EMBER, the starving fire, as the bass line, doubling the
//     drone's weight: C2–Db2–G1–C2 (stretch 2, 24 beats), twice, in octaves.
//   CHOIR — the names inside the corrupted. NAMES, one voice, each time
//     broken off before its last note and cut short on the one it reaches:
//       beat  2  NAMES on C: G4–F4–Eb4–D4, and stops.
//       beat 26  NAMES a fourth up, on F: C5–Bb4–Ab4–G4, and stops.
//       beat 40  NAMES on C begun once more: G4–F4 only — the one who asks.
//     A faint "ah" chord swells under each entry and breaks off with it.
//
// 12 bars × 4 beats at 40 BPM = 72 s. All material original.
import track from './combat.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
