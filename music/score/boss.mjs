// Boss — the climber's own marked person, half-read and still standing, making
// the offer before the fight.
//
// Lore (docs/LORE.md §4): "Every climber has one marked person somewhere on the
// ring … They are the bosses." "Every one of them will make the offer before
// the fight: my hearth-key for the Keeper's name. Let the fire have one that
// was never promised, and you can leave me standing." (LORE-CAST: "Refusing is
// the fight.")
//
// Built on the in-game beat (music/score/_STYLE.md, "Direction now"): the boss
// bed, VARIANT 0 — G, 'dread' scale (G A Bb D Eb F), 1000 ms cadence = 60 BPM,
// lift 2. inGameBeat() writes the game's walk on a strong low cello, one note
// per beat, over the drone on G0, with the taiko heartbeat on every half beat,
// for the whole loop. Low strings double the bass (G1 + G2) throughout.
//
// Over that, the offer as a dialogue, in two layers:
//   ORGAN — the fire and the boss making the case: EMBER, whose Ab grinds on
//     the walk's A.
//   CELLO LEAD — the Forsaken, above the walk: FORSAKEN, the open fifth of a
//     blank medallion, answering and refusing.
//       beats  0–18  ORGAN: EMBER on G (G2–Ab2–D2–G2, stretch 1.5), in octaves.
//       beats 20–38  CELLO: FORSAKEN on G (G3–D4–F4–D4, stretch 1.5).
//       beats 40–58  ORGAN: EMBER on C (C3–Db3–G2–C3), the offer pressed higher.
//       beats 60–80  CELLO: FORSAKEN on D (D4–A4–C5–A4), the refusal; the organ
//                    returns under its last note on a held G — they meet —
//                    and the loop turns over into the offer again.
//   No choir here: the boss's name is the reading the fight will do (the lore
//   table's unfinished NAMES is left to combat/elite to keep this at two layers).
//
// 20 bars × 4 beats at 60 BPM = 80 s. All material original.
import track from './boss.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
